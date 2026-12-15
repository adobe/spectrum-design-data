// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Record-level diff between two dataset revisions.
//!
//! Extends the token diff in [`crate::diff`] (UUID identity, renames, deprecations; see
//! `spec/diff.md`) to the other record layers of a dataset: relationships (matched by uuid),
//! component options, option values, anatomy parts, states, document blocks, implementations,
//! lifecycle, and visual recipes. Formatting and key order never produce a change.
//!
//! The dataset directory is read as-is; callers that diff git revisions export each one into
//! a temporary directory first (`git archive`), so this module never touches a repository.

use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::path::Path;

use serde::Serialize;
use serde_json::{json, Value};

use crate::diff::{self, diff_properties, ChangeType, PropertyChange};
use crate::graph::TokenGraph;
use crate::CoreError;

/// Dataset layer a record lives in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Layer {
    Token,
    Relationship,
    Component,
    Visual,
    /// A mode set (`mode-set`), identified by uuid.
    ModeSet,
}

/// What happened to a record.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Change {
    Added,
    Removed,
    Updated,
    Renamed,
    Deprecated,
    Reverted,
}

/// One record-level change.
#[derive(Debug, Clone, Serialize)]
pub struct RecordChange {
    pub layer: Layer,
    /// Finer record type: `token`, `relationship`, `option`, `option-value`, `anatomy-part`,
    /// `state`, `slot`, `document-block`, `implementation`, `lifecycle`, `component`,
    /// `visual-recipe`, `visual-part`, `visual`.
    pub kind: &'static str,
    pub change: Change,
    /// Stable identity: the record uuid, or a component-relative path for component records.
    pub id: String,
    /// Owning component when the record names one (not set for global tokens).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub component: Option<String>,
    /// Human-readable label.
    pub name: String,
    /// Relationship context (spec-sheet block title).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<String>,
    /// Scope of a relationship or inline token: `{property, options}`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scope: Option<Value>,
    pub fields: Vec<PropertyChange>,
    /// The record as it was (removed, renamed) and as it is (added).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub before: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub after: Option<Value>,
    /// Manifest entries that caused this change; filled by [`crate::platform_diff`] only.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub provenance: Vec<Provenance>,
    /// Rows that changed only because this record was renamed (a component rename rewrites
    /// the name in relationships, tokens, visuals and other components). They are not in
    /// [`DatasetDiff::changes`]; the rename row is their one cause.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub cascade: Vec<Cascaded>,
}

/// A row rolled up under the rename that caused it.
#[derive(Debug, Clone, Serialize)]
pub struct Cascaded {
    pub layer: Layer,
    pub kind: &'static str,
    pub change: Change,
    pub id: String,
    pub name: String,
}

/// Which side of a platform diff a manifest entry belongs to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Side {
    Base,
    Head,
}

/// A manifest entry that caused a change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Provenance {
    pub side: Side,
    /// JSON pointer into the manifest, for example `/overrides/2`.
    pub entry: String,
    /// The entry's `target` (overrides), uuid, name or component, when it has one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
}

/// A token whose own record is unchanged but whose alias-resolved value moved.
#[derive(Debug, Clone, Serialize)]
pub struct ResolvedChange {
    pub uuid: String,
    pub before: Value,
    pub after: Value,
    /// Tokens on the alias chain whose own record changed.
    pub via: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct DatasetDiff {
    pub changes: Vec<RecordChange>,
    pub resolved: Vec<ResolvedChange>,
}

/// A dataset revision read from a directory.
#[derive(Debug, Default)]
pub struct DatasetSnapshot<'g> {
    /// Owned when read from disk; borrowed by [`DatasetSnapshot::from_graph`], so diffing two
    /// in-memory graphs does not copy either.
    pub graph: Cow<'g, TokenGraph>,
    /// Every record in `relationships/*.json`: relationships and inline component tokens.
    pub relationships: Vec<Value>,
    pub components: BTreeMap<String, Value>,
    pub visuals: BTreeMap<String, Value>,
    /// Mode sets as `{name, uuid?, default, modes: [{name, uuid?}]}`; see [`mode_set_view`].
    pub mode_sets: Vec<Value>,
}

/// Canonical form of one mode set for diffing, the same from disk and from a graph.
pub fn mode_set_view(
    name: &str,
    uuid: Option<&str>,
    default: &str,
    modes: Vec<(String, Option<String>)>,
) -> Value {
    let modes: Vec<Value> = modes
        .into_iter()
        .map(|(n, u)| match u {
            Some(u) => json!({"name": n, "uuid": u}),
            None => json!({"name": n}),
        })
        .collect();
    let mut v = json!({"name": name, "default": default, "modes": modes});
    if let Some(u) = uuid {
        v["uuid"] = json!(u);
    }
    v
}

fn json_files(dir: &Path) -> Vec<std::path::PathBuf> {
    let mut v: Vec<_> = walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(Result::ok)
        .map(|e| e.into_path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .collect();
    v.sort();
    v
}

fn read(path: &Path) -> Result<Value, CoreError> {
    Ok(serde_json::from_str(&std::fs::read_to_string(path)?)?)
}

impl DatasetSnapshot<'_> {
    /// Load a dataset root (`tokens/`, `relationships/`, `components/`, `visuals/`); missing
    /// directories are empty, so early revisions without a layer still load.
    pub fn load(root: &Path) -> Result<Self, CoreError> {
        let tokens = root.join("tokens");
        let graph = if tokens.is_dir() {
            TokenGraph::from_json_dir(&tokens)?
        } else {
            TokenGraph::default()
        };
        let mut relationships = Vec::new();
        for p in json_files(&root.join("relationships")) {
            if let Value::Array(a) = read(&p)? {
                relationships.extend(a);
            }
        }
        let keyed = |dir: &str, key: &str| -> Result<BTreeMap<String, Value>, CoreError> {
            let mut m = BTreeMap::new();
            for p in json_files(&root.join(dir)) {
                let v = read(&p)?;
                let name = v.get(key).and_then(Value::as_str).map(str::to_string);
                if let Some(n) =
                    name.or_else(|| p.file_stem().and_then(|s| s.to_str()).map(str::to_string))
                {
                    m.insert(n, v);
                }
            }
            Ok(m)
        };
        let mut mode_sets = Vec::new();
        for p in json_files(&root.join("mode-sets")) {
            let v = read(&p)?;
            let docs = match v {
                Value::Array(a) => a,
                v => vec![v],
            };
            for d in docs {
                let Some(name) = d.get("name").and_then(Value::as_str) else {
                    continue;
                };
                let modes = arr(d.get("modes"))
                    .iter()
                    .filter_map(|m| {
                        crate::identity::mode_item_name(m).map(|n| {
                            (
                                n.to_string(),
                                crate::identity::mode_item_uuid(m).map(str::to_string),
                            )
                        })
                    })
                    .collect();
                mode_sets.push(mode_set_view(
                    name,
                    d.get("uuid").and_then(Value::as_str),
                    d.get("default").and_then(Value::as_str).unwrap_or_default(),
                    modes,
                ));
            }
        }
        Ok(Self {
            mode_sets,
            graph: Cow::Owned(graph),
            relationships,
            components: keyed("components", "name")?,
            visuals: keyed("visuals", "component")?,
        })
    }

    /// Snapshot an in-memory graph (foundation or applied): tokens stay in the graph, and the
    /// relationship, component and visual records are copied out of it.
    pub fn from_graph(graph: &TokenGraph) -> DatasetSnapshot<'_> {
        let keyed = |name: Option<&str>, fallback: &str| name.unwrap_or(fallback).to_string();
        DatasetSnapshot {
            mode_sets: graph
                .mode_sets
                .iter()
                .map(|m| {
                    let id = &graph.identity;
                    mode_set_view(
                        &m.name,
                        id.mode_set_uuid(&m.name),
                        &m.default_mode,
                        m.modes
                            .iter()
                            .map(|n| (n.clone(), id.mode_uuid(&m.name, n).map(str::to_string)))
                            .collect(),
                    )
                })
                .collect(),
            graph: Cow::Borrowed(graph),
            relationships: graph.relationships.iter().map(|r| r.raw.clone()).collect(),
            components: graph
                .components
                .iter()
                .map(|c| {
                    let n = keyed(c.raw.get("name").and_then(Value::as_str), &c.name);
                    (n, c.raw.clone())
                })
                .collect(),
            visuals: graph
                .visuals
                .iter()
                .map(|v| {
                    let n = keyed(v.raw.get("component").and_then(Value::as_str), &v.component);
                    (n, v.raw.clone())
                })
                .collect(),
        }
    }

    /// uuid → record for every record that can be an alias target.
    fn by_uuid(&self) -> HashMap<&str, &Value> {
        let mut m = HashMap::new();
        for t in self.graph.tokens.values() {
            if let Some(u) = t.raw.get("uuid").and_then(Value::as_str) {
                m.insert(u, &t.raw);
            }
        }
        for r in &self.relationships {
            if let Some(u) = r.get("uuid").and_then(Value::as_str) {
                m.insert(u, r);
            }
        }
        m
    }
}

// ── Entry point ─────────────────────────────────────────────────────────────

/// Diff two dataset revisions record by record.
pub fn diff_datasets(old: &DatasetSnapshot, new: &DatasetSnapshot) -> DatasetDiff {
    let mut out = DatasetDiff::default();
    out.changes.extend(token_changes(old, new));
    out.changes
        .extend(relationship_changes(&old.relationships, &new.relationships));
    let renames = component_renames(&old.components, &new.components);
    out.changes.extend(component_changes(
        &old.components,
        &new.components,
        &renames,
    ));
    // A renamed component keeps its recipe: pair the visuals under the new name.
    let mut old_visuals = old.visuals.clone();
    for r in &renames {
        if let Some(v) = old_visuals.remove(&r.old) {
            old_visuals.insert(r.new.clone(), v);
        }
    }
    out.changes
        .extend(visual_changes(&old_visuals, &new.visuals));
    out.changes
        .extend(mode_set_changes(&old.mode_sets, &new.mode_sets));
    roll_up_renames(&mut out.changes, &renames);
    out.resolved = resolved_changes(old, new);
    out
}

// ── Tokens ──────────────────────────────────────────────────────────────────

fn token_changes(old: &DatasetSnapshot, new: &DatasetSnapshot) -> Vec<RecordChange> {
    let r = diff::semantic_diff(&old.graph, &new.graph);
    let tok = |name: &str, uuid: &Option<String>, change, fields| RecordChange {
        layer: Layer::Token,
        kind: "token",
        change,
        id: uuid.clone().unwrap_or_else(|| name.to_string()),
        component: None,
        name: name.to_string(),
        context: None,
        scope: None,
        fields,
        before: None,
        after: None,
        provenance: Vec::new(),
        cascade: Vec::new(),
    };
    let mut v: Vec<RecordChange> = Vec::new();
    let mut start = 0;
    // The graph diff returns each group in hash order; sort each by name and id.
    let mut settle = |v: &mut Vec<RecordChange>| {
        v[start..].sort_by(|a, b| (&a.name, &a.id).cmp(&(&b.name, &b.id)));
        start = v.len();
    };
    for t in &r.renamed {
        let mut c = tok(
            &t.new_name,
            &t.uuid,
            Change::Renamed,
            t.property_changes.clone(),
        );
        c.before = Some(json!(t.old_name));
        v.push(c);
    }
    settle(&mut v);
    for t in &r.deprecated {
        v.push(tok(&t.name, &t.uuid, Change::Deprecated, vec![]));
    }
    settle(&mut v);
    for t in &r.reverted {
        v.push(tok(&t.name, &t.uuid, Change::Reverted, vec![]));
    }
    settle(&mut v);
    for t in &r.added {
        v.push(tok(&t.name, &t.uuid, Change::Added, vec![]));
    }
    settle(&mut v);
    for t in &r.deleted {
        v.push(tok(&t.name, &t.uuid, Change::Removed, vec![]));
    }
    settle(&mut v);
    for t in &r.updated {
        v.push(tok(
            &t.name,
            &t.uuid,
            Change::Updated,
            t.property_changes.clone(),
        ));
    }
    settle(&mut v);
    v
}

/// Terminal value of a token, following `$ref` aliases by uuid.
fn terminal<'a>(id: &'a str, map: &HashMap<&'a str, &'a Value>) -> (Option<Value>, Vec<&'a str>) {
    let mut chain = vec![id];
    let mut cur = id;
    loop {
        let Some(rec) = map.get(cur) else {
            return (None, chain);
        };
        match rec.get("$ref").and_then(Value::as_str) {
            Some(next) if !chain.contains(&next) => {
                chain.push(next);
                cur = next;
            }
            Some(_) => return (None, chain),
            None => {
                let v = rec.get("value").or_else(|| rec.get("sets"));
                return (v.cloned(), chain);
            }
        }
    }
}

fn own_source(rec: &Value) -> (Option<&Value>, Option<&Value>, Option<&Value>) {
    (rec.get("value"), rec.get("$ref"), rec.get("sets"))
}

/// Tokens whose own `value`/`$ref` is untouched but whose resolved value changed.
fn resolved_changes(old: &DatasetSnapshot, new: &DatasetSnapshot) -> Vec<ResolvedChange> {
    let (om, nm) = (old.by_uuid(), new.by_uuid());
    let mut ids: Vec<&str> = nm.keys().copied().filter(|k| om.contains_key(k)).collect();
    ids.sort_unstable();
    let changed_own = |id: &str| match (om.get(id), nm.get(id)) {
        (Some(o), Some(n)) => own_source(o) != own_source(n),
        _ => false,
    };
    let mut out = Vec::new();
    for id in ids {
        if changed_own(id) {
            continue;
        }
        let (ov, oc) = terminal(id, &om);
        let (nv, nc) = terminal(id, &nm);
        let (Some(ov), Some(nv)) = (ov, nv) else {
            continue;
        };
        if ov == nv {
            continue;
        }
        let mut via: Vec<String> = oc
            .iter()
            .chain(nc.iter())
            .filter(|c| **c != id && changed_own(c))
            .map(|c| c.to_string())
            .collect();
        via.sort();
        via.dedup();
        out.push(ResolvedChange {
            uuid: id.to_string(),
            before: ov,
            after: nv,
            via,
        });
    }
    out
}

// ── Relationships ───────────────────────────────────────────────────────────

fn scope_label(rec: &Value) -> String {
    let scope = rec.get("scope");
    let prop = scope
        .and_then(|s| s.get("property"))
        .and_then(Value::as_str)
        .unwrap_or("?");
    let mut q: Vec<String> = scope
        .and_then(|s| s.get("options"))
        .and_then(Value::as_object)
        .map(|o| {
            o.iter()
                .map(|(k, v)| format!("{k}={}", v.as_str().unwrap_or("?")))
                .collect()
        })
        .unwrap_or_default();
    if let Some(p) = scope
        .and_then(|s| s.get("itemPosition"))
        .and_then(Value::as_str)
    {
        q.push(format!("itemPosition={p}"));
    }
    if let Some(n) = scope.and_then(|s| s.get("ordinal")).and_then(Value::as_u64) {
        q.push(format!("ordinal={n}"));
    }
    q.sort();
    if q.is_empty() {
        prop.to_string()
    } else {
        format!("{prop}[{}]", q.join(","))
    }
}

fn is_inline_token(rec: &Value) -> bool {
    rec.get("$schema").is_some() || rec.get("value").is_some()
}

pub(crate) fn relationship_id(rec: &Value) -> String {
    rec.get("uuid")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| {
            format!(
                "{}#{}",
                scope_label(rec),
                rec.get("context").and_then(Value::as_str).unwrap_or("")
            )
        })
}

fn rel_change(rec: &Value, change: Change, fields: Vec<PropertyChange>) -> RecordChange {
    let token = is_inline_token(rec);
    RecordChange {
        layer: if token {
            Layer::Token
        } else {
            Layer::Relationship
        },
        kind: if token { "token" } else { "relationship" },
        change,
        id: relationship_id(rec),
        component: rec
            .get("scope")
            .and_then(|s| s.get("component"))
            .and_then(Value::as_str)
            .map(str::to_string),
        name: scope_label(rec),
        context: rec
            .get("context")
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string()),
        scope: rec
            .get("scope")
            .map(|s| json!({"property": s.get("property"), "options": s.get("options")})),
        fields,
        before: None,
        after: None,
        provenance: Vec::new(),
        cascade: Vec::new(),
    }
}

pub(crate) fn content_key(rec: &Value) -> String {
    format!(
        "{}#{}#{}",
        rec.get("scope").map(|s| s.to_string()).unwrap_or_default(),
        rec.get("context").and_then(Value::as_str).unwrap_or(""),
        rec.get("$ref")
            .map(|v| v.to_string())
            .or_else(|| rec.get("value").map(|v| v.to_string()))
            .unwrap_or_default()
    )
}

/// Component, property, optionally context, and target; ignores `scope.options`.
fn identity_key(rec: &Value, with_context: bool) -> String {
    let s = rec.get("scope");
    let f = |k: &str| {
        s.and_then(|s| s.get(k))
            .map(|v| v.to_string())
            .unwrap_or_default()
    };
    let ctx = rec.get("context").and_then(Value::as_str).unwrap_or("");
    format!(
        "{}#{}#{}#{}",
        f("component"),
        f("property"),
        if with_context { ctx.trim() } else { "" },
        rec.get("$ref")
            .map(|v| v.to_string())
            .or_else(|| rec.get("value").map(|v| v.to_string()))
            .unwrap_or_default()
    )
}

fn scope_context_key(rec: &Value) -> String {
    format!(
        "{}#{}",
        rec.get("scope").map(|s| s.to_string()).unwrap_or_default(),
        rec.get("context").and_then(Value::as_str).unwrap_or("")
    )
}

/// Pair records by uuid, then by scope + context + target (records written before they had a
/// uuid), then re-bound relationships: same scope and context, different target token.
fn relationship_changes(old: &[Value], new: &[Value]) -> Vec<RecordChange> {
    let mut pairs: Vec<(&Value, &Value)> = Vec::new();
    let mut rebound: Vec<(&Value, &Value)> = Vec::new();

    fn pass<'a>(
        olds: Vec<&'a Value>,
        news: Vec<&'a Value>,
        key: impl Fn(&Value) -> Option<String>,
        out: &mut Vec<(&'a Value, &'a Value)>,
    ) -> (Vec<&'a Value>, Vec<&'a Value>) {
        // Records keep their position in the file: ties pair first-with-first, and the
        // leftovers stay in file order so later passes pair the same way on every run.
        let mut idx: HashMap<String, VecDeque<usize>> = HashMap::new();
        for (i, n) in news.iter().enumerate() {
            if let Some(k) = key(n) {
                idx.entry(k).or_default().push_back(i);
            }
        }
        let mut taken = vec![false; news.len()];
        let mut rest_old = Vec::new();
        for o in olds {
            match key(o)
                .and_then(|k| idx.get_mut(&k))
                .and_then(|v| v.pop_front())
            {
                Some(i) => {
                    taken[i] = true;
                    out.push((o, news[i]));
                }
                None => rest_old.push(o),
            }
        }
        let rest_new = news
            .into_iter()
            .enumerate()
            .filter(|(i, _)| !taken[*i])
            .map(|(_, n)| n)
            .collect();
        (rest_old, rest_new)
    }

    let uuid = |r: &Value| r.get("uuid").and_then(Value::as_str).map(str::to_string);
    let (o, n) = pass(old.iter().collect(), new.iter().collect(), uuid, &mut pairs);
    let (o, n) = pass(o, n, |r| Some(content_key(r)), &mut pairs);
    // Re-scoped records (`scope.options` added or changed) are updates, not remove + add.
    let (o, n) = pass(o, n, |r| Some(identity_key(r, true)), &mut pairs);
    // A context rename on the same target is a documentation update, not remove + add.
    let (o, n) = pass(
        o.into_iter().filter(|r| !is_inline_token(r)).collect(),
        n.into_iter().filter(|r| !is_inline_token(r)).collect(),
        |r| Some(identity_key(r, false)),
        &mut pairs,
    );
    // Inline tokens never re-bind; only relationships do.
    pass(
        o.into_iter().filter(|r| !is_inline_token(r)).collect(),
        n.into_iter().filter(|r| !is_inline_token(r)).collect(),
        |r| Some(scope_context_key(r)),
        &mut rebound,
    );

    let mut out = Vec::new();
    for (o, n) in pairs.iter().chain(rebound.iter()) {
        // A uuid assigned to a record that had none establishes identity; it is not a change.
        let mut fields = diff_properties(o, n);
        fields.retain(|f| !(f.path == "uuid" && f.change_type == ChangeType::Added));
        fields.retain(|f| {
            fn t(v: &Option<Value>) -> Option<&str> {
                v.as_ref().and_then(Value::as_str).map(str::trim)
            }
            !(f.path == "context" && t(&f.original_value) == t(&f.new_value))
        });
        if !fields.is_empty() {
            out.push(rel_change(n, Change::Updated, fields));
        }
    }
    let paired_old: HashSet<*const Value> = pairs
        .iter()
        .chain(rebound.iter())
        .map(|(o, _)| *o as *const _)
        .collect();
    let paired_new: HashSet<*const Value> = pairs
        .iter()
        .chain(rebound.iter())
        .map(|(_, n)| *n as *const _)
        .collect();
    for r in old
        .iter()
        .filter(|r| !paired_old.contains(&(*r as *const _)))
    {
        let mut c = rel_change(r, Change::Removed, vec![]);
        c.before = Some(r.clone());
        out.push(c);
    }
    for r in new
        .iter()
        .filter(|r| !paired_new.contains(&(*r as *const _)))
    {
        let mut c = rel_change(r, Change::Added, vec![]);
        c.after = Some(r.clone());
        out.push(c);
    }
    out
}

// ── Components ──────────────────────────────────────────────────────────────

fn comp_change(
    comp: &str,
    kind: &'static str,
    change: Change,
    path: String,
    name: String,
    fields: Vec<PropertyChange>,
) -> RecordChange {
    RecordChange {
        layer: Layer::Component,
        kind,
        change,
        id: format!("{comp}/{path}"),
        component: Some(comp.to_string()),
        name,
        context: None,
        scope: None,
        fields,
        before: None,
        after: None,
        provenance: Vec::new(),
        cascade: Vec::new(),
    }
}

fn wrap(key: &str, v: Option<&Value>) -> Value {
    match v {
        Some(v) => json!({ key: v }),
        None => json!({}),
    }
}

fn str_of(v: &Value, k: &str) -> String {
    match v.get(k) {
        Some(Value::String(s)) => s.clone(),
        Some(other) => other.to_string(),
        None => String::new(),
    }
}

/// Diff two keyed lists (`name`, `value`, ...); a removed and an added record that are equal
/// apart from their key are one rename.
#[allow(clippy::too_many_arguments)]
fn keyed_list(
    comp: &str,
    kind: &'static str,
    prefix: &str,
    old: &[Value],
    new: &[Value],
    key: impl Fn(&Value) -> String,
    rename_field: Option<&str>,
    out: &mut Vec<RecordChange>,
) {
    let om: BTreeMap<String, &Value> = old.iter().map(|v| (key(v), v)).collect();
    let nm: BTreeMap<String, &Value> = new.iter().map(|v| (key(v), v)).collect();
    let mut removed: Vec<&String> = om.keys().filter(|k| !nm.contains_key(*k)).collect();
    let mut added: Vec<&String> = nm.keys().filter(|k| !om.contains_key(*k)).collect();
    if let Some(f) = rename_field {
        let strip = |v: &Value| {
            let mut v = v.clone();
            if let Some(o) = v.as_object_mut() {
                o.remove(f);
            }
            v
        };
        for r in removed.clone() {
            let rs = strip(om[r]);
            if let Some(pos) = added.iter().position(|a| strip(nm[*a]) == rs) {
                let a = added.remove(pos);
                removed.retain(|x| *x != r);
                let mut c = comp_change(
                    comp,
                    kind,
                    Change::Renamed,
                    format!("{prefix}/{a}"),
                    a.clone(),
                    vec![],
                );
                c.before = Some(json!(r));
                out.push(c);
            }
        }
    }
    for r in removed {
        let mut c = comp_change(
            comp,
            kind,
            Change::Removed,
            format!("{prefix}/{r}"),
            r.clone(),
            vec![],
        );
        c.before = Some(om[r].clone());
        out.push(c);
    }
    for a in added {
        let mut c = comp_change(
            comp,
            kind,
            Change::Added,
            format!("{prefix}/{a}"),
            a.clone(),
            vec![],
        );
        c.after = Some(nm[a].clone());
        out.push(c);
    }
    for (k, o) in &om {
        if let Some(n) = nm.get(k) {
            let f = diff_properties(o, n);
            if !f.is_empty() {
                out.push(comp_change(
                    comp,
                    kind,
                    Change::Updated,
                    format!("{prefix}/{k}"),
                    k.clone(),
                    f,
                ));
            }
        }
    }
}

fn arr(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

fn impl_key(v: &Value) -> String {
    format!(
        "{}:{}",
        str_of(v, "platform"),
        ["package", "importPath", "componentName"]
            .iter()
            .map(|k| str_of(v, k))
            .find(|s| !s.is_empty())
            .unwrap_or_default()
    )
}

fn document_blocks(comp: &str, old: &[Value], new: &[Value], out: &mut Vec<RecordChange>) {
    // Identical blocks cancel; the rest pair by type in order (an edit), else add/remove.
    let mut rest_new: Vec<&Value> = new.iter().collect();
    let mut rest_old = Vec::new();
    for o in old {
        match rest_new.iter().position(|n| *n == o) {
            Some(i) => {
                rest_new.remove(i);
            }
            None => rest_old.push(o),
        }
    }
    let label = |v: &Value| {
        let c = str_of(v, "content");
        format!(
            "{}: {}",
            str_of(v, "type"),
            c.chars().take(48).collect::<String>()
        )
    };
    let mut n = 0;
    for o in rest_old {
        let t = str_of(o, "type");
        match rest_new.iter().position(|b| str_of(b, "type") == t) {
            Some(i) => {
                let b = rest_new.remove(i);
                out.push(comp_change(
                    comp,
                    "document-block",
                    Change::Updated,
                    format!("documentBlocks/{n}"),
                    label(b),
                    diff_properties(o, b),
                ));
            }
            None => {
                let mut c = comp_change(
                    comp,
                    "document-block",
                    Change::Removed,
                    format!("documentBlocks/{n}"),
                    label(o),
                    vec![],
                );
                c.before = Some(o.clone());
                out.push(c);
            }
        }
        n += 1;
    }
    for b in rest_new {
        let mut c = comp_change(
            comp,
            "document-block",
            Change::Added,
            format!("documentBlocks/{n}"),
            label(b),
            vec![],
        );
        c.after = Some(b.clone());
        out.push(c);
        n += 1;
    }
}

fn options(comp: &str, old: Option<&Value>, new: Option<&Value>, out: &mut Vec<RecordChange>) {
    let om = old.and_then(Value::as_object);
    let nm = new.and_then(Value::as_object);
    let empty = serde_json::Map::new();
    let (om, nm) = (om.unwrap_or(&empty), nm.unwrap_or(&empty));
    let mut removed: Vec<&String> = om.keys().filter(|k| !nm.contains_key(*k)).collect();
    let mut added: Vec<&String> = nm.keys().filter(|k| !om.contains_key(*k)).collect();
    for r in removed.clone() {
        if let Some(pos) = added.iter().position(|a| nm[*a] == om[r]) {
            let a = added.remove(pos);
            removed.retain(|x| *x != r);
            let mut c = comp_change(
                comp,
                "option",
                Change::Renamed,
                format!("options/{a}"),
                a.clone(),
                vec![],
            );
            c.before = Some(json!(r));
            out.push(c);
        }
    }
    for r in removed {
        let mut c = comp_change(
            comp,
            "option",
            Change::Removed,
            format!("options/{r}"),
            r.clone(),
            vec![],
        );
        c.before = Some(om[r].clone());
        out.push(c);
    }
    for a in added {
        let mut c = comp_change(
            comp,
            "option",
            Change::Added,
            format!("options/{a}"),
            a.clone(),
            vec![],
        );
        c.after = Some(nm[a].clone());
        out.push(c);
    }
    for (k, o) in om {
        let Some(n) = nm.get(k) else { continue };
        let strip = |v: &Value| {
            let mut v = v.clone();
            if let Some(m) = v.as_object_mut() {
                m.remove("values");
            }
            v
        };
        let f = diff_properties(&strip(o), &strip(n));
        if !f.is_empty() {
            out.push(comp_change(
                comp,
                "option",
                Change::Updated,
                format!("options/{k}"),
                k.clone(),
                f,
            ));
        }
        keyed_list(
            comp,
            "option-value",
            &format!("options/{k}/values"),
            arr(o.get("values")),
            arr(n.get("values")),
            |v| str_of(v, "value"),
            None,
            out,
        );
    }
}

/// A component that kept its `uuid` and changed its name.
struct ComponentRename {
    uuid: String,
    old: String,
    new: String,
}

fn uuid_of(v: &Value) -> Option<&str> {
    v.get("uuid").and_then(Value::as_str)
}

/// Pair a component only in `old` with one only in `new` that holds the same `uuid`.
fn component_renames(
    old: &BTreeMap<String, Value>,
    new: &BTreeMap<String, Value>,
) -> Vec<ComponentRename> {
    let mut out: Vec<ComponentRename> = Vec::new();
    for (name, rec) in old.iter().filter(|(n, _)| !new.contains_key(*n)) {
        let Some(u) = uuid_of(rec) else { continue };
        let target = new
            .iter()
            .find(|(n, v)| !old.contains_key(*n) && uuid_of(v) == Some(u));
        if let Some((n, _)) = target {
            if !out.iter().any(|r| &r.new == n) {
                out.push(ComponentRename {
                    uuid: u.to_string(),
                    old: name.clone(),
                    new: n.clone(),
                });
            }
        }
    }
    out
}

fn without_name(v: &Value) -> Value {
    let mut v = v.clone();
    if let Some(o) = v.as_object_mut() {
        o.remove("name");
    }
    v
}

fn component_changes(
    old: &BTreeMap<String, Value>,
    new: &BTreeMap<String, Value>,
    renames: &[ComponentRename],
) -> Vec<RecordChange> {
    let mut out = Vec::new();
    for r in renames {
        let mut c = comp_change(
            &r.new,
            "component",
            Change::Renamed,
            String::new(),
            r.new.clone(),
            vec![],
        );
        c.id = r.uuid.clone();
        c.before = Some(json!(r.old));
        out.push(c);
        diff_component(
            &r.new,
            &without_name(&old[&r.old]),
            &without_name(&new[&r.new]),
            &mut out,
        );
    }
    for name in old
        .keys()
        .chain(new.keys())
        .filter(|n| !renames.iter().any(|r| &r.old == *n || &r.new == *n))
        .collect::<std::collections::BTreeSet<_>>()
    {
        match (old.get(name), new.get(name)) {
            (None, Some(n)) => {
                let mut c = comp_change(
                    name,
                    "component",
                    Change::Added,
                    String::new(),
                    name.clone(),
                    vec![],
                );
                c.after = Some(n.clone());
                out.push(c);
            }
            (Some(o), None) => {
                let mut c = comp_change(
                    name,
                    "component",
                    Change::Removed,
                    String::new(),
                    name.clone(),
                    vec![],
                );
                c.before = Some(o.clone());
                out.push(c);
            }
            (Some(o), Some(n)) => diff_component(name, o, n, &mut out),
            (None, None) => {}
        }
    }
    out
}

const STRUCTURED: [&str; 6] = [
    "options",
    "anatomy",
    "states",
    "slots",
    "documentBlocks",
    "implementations",
];

fn diff_component(c: &str, o: &Value, n: &Value, out: &mut Vec<RecordChange>) {
    options(c, o.get("options"), n.get("options"), out);
    let by_name = |v: &Value| str_of(v, "name");
    keyed_list(
        c,
        "anatomy-part",
        "anatomy",
        arr(o.get("anatomy")),
        arr(n.get("anatomy")),
        by_name,
        Some("name"),
        out,
    );
    keyed_list(
        c,
        "state",
        "states",
        arr(o.get("states")),
        arr(n.get("states")),
        by_name,
        Some("name"),
        out,
    );
    keyed_list(
        c,
        "slot",
        "slots",
        arr(o.get("slots")),
        arr(n.get("slots")),
        by_name,
        Some("name"),
        out,
    );
    keyed_list(
        c,
        "implementation",
        "implementations",
        arr(o.get("implementations")),
        arr(n.get("implementations")),
        impl_key,
        None,
        out,
    );
    document_blocks(
        c,
        arr(o.get("documentBlocks")),
        arr(n.get("documentBlocks")),
        out,
    );
    let (Some(om), Some(nm)) = (o.as_object(), n.as_object()) else {
        return;
    };
    for k in om
        .keys()
        .chain(nm.keys())
        .collect::<std::collections::BTreeSet<_>>()
    {
        if STRUCTURED.contains(&k.as_str()) {
            continue;
        }
        let f = diff_properties(&wrap(k, om.get(k)), &wrap(k, nm.get(k)));
        if f.is_empty() {
            continue;
        }
        let kind = if k == "lifecycle" {
            "lifecycle"
        } else {
            "component"
        };
        out.push(comp_change(
            c,
            kind,
            Change::Updated,
            k.clone(),
            k.clone(),
            f,
        ));
    }
}

// ── Mode sets ───────────────────────────────────────────────────────────────

fn mode_set_row(rec: &Value, change: Change, fields: Vec<PropertyChange>) -> RecordChange {
    let name = str_of(rec, "name");
    RecordChange {
        layer: Layer::ModeSet,
        kind: "mode-set",
        change,
        id: uuid_of(rec).map_or_else(|| name.clone(), str::to_string),
        component: None,
        name,
        context: None,
        scope: None,
        fields,
        before: None,
        after: None,
        provenance: Vec::new(),
        cascade: Vec::new(),
    }
}

/// Pair mode sets: first every pair that holds the same `uuid`, then by name, only where one
/// side has no `uuid` (two different uuids are two records). A pair with another name is a
/// rename. The result does not depend on record order.
fn mode_set_changes(old: &[Value], new: &[Value]) -> Vec<RecordChange> {
    let mut old_to_new: Vec<Option<usize>> = vec![None; old.len()];
    let mut paired_new = vec![false; new.len()];
    for (oi, o) in old.iter().enumerate() {
        let Some(u) = uuid_of(o) else { continue };
        if let Some(ni) = new
            .iter()
            .enumerate()
            .position(|(ni, n)| !paired_new[ni] && uuid_of(n) == Some(u))
        {
            old_to_new[oi] = Some(ni);
            paired_new[ni] = true;
        }
    }
    for (oi, o) in old.iter().enumerate() {
        if old_to_new[oi].is_some() {
            continue;
        }
        let ni = new.iter().enumerate().position(|(ni, n)| {
            !paired_new[ni]
                && str_of(n, "name") == str_of(o, "name")
                && (uuid_of(o).is_none() || uuid_of(n).is_none())
        });
        if let Some(ni) = ni {
            old_to_new[oi] = Some(ni);
            paired_new[ni] = true;
        }
    }
    let mut out = Vec::new();
    for (o, pair) in old.iter().zip(&old_to_new) {
        let Some(ni) = pair else {
            let mut c = mode_set_row(o, Change::Removed, vec![]);
            c.before = Some(o.clone());
            out.push(c);
            continue;
        };
        let n = &new[*ni];
        let mut fields = diff_properties(&without_name(o), &without_name(n));
        fields.retain(|f| !(f.path == "uuid" && f.change_type == ChangeType::Added));
        if str_of(o, "name") != str_of(n, "name") {
            let mut c = mode_set_row(n, Change::Renamed, fields);
            c.before = Some(json!(str_of(o, "name")));
            out.push(c);
        } else if !fields.is_empty() {
            out.push(mode_set_row(n, Change::Updated, fields));
        }
    }
    for n in new
        .iter()
        .enumerate()
        .filter(|(i, _)| !paired_new[*i])
        .map(|(_, n)| n)
    {
        let mut c = mode_set_row(n, Change::Added, vec![]);
        c.after = Some(n.clone());
        out.push(c);
    }
    out
}

// ── Rename roll-up ──────────────────────────────────────────────────────────

/// Fields that hold a component name: a `component` reference, a collection's `item`, and the
/// names in a slot's `accepts`.
const COMPONENT_REFS: [&str; 3] = ["component", "item", "accepts"];

/// `v` with the component references equal to `old` replaced by `new`. `key` is the field `v`
/// sits under; a string elsewhere (a `context`, a label) is never touched.
fn swap_name(v: &Value, key: &str, old: &str, new: &str) -> Value {
    match v {
        Value::String(s) if s == old && COMPONENT_REFS.contains(&key) => json!(new),
        Value::Array(a) => Value::Array(a.iter().map(|x| swap_name(x, key, old, new)).collect()),
        Value::Object(o) => Value::Object(
            o.iter()
                .map(|(k, x)| (k.clone(), swap_name(x, k, old, new)))
                .collect(),
        ),
        other => other.clone(),
    }
}

/// Last segment of a field path, without an index: `scope.component` -> `component`.
fn path_key(path: &str) -> &str {
    let last = path.rsplit('.').next().unwrap_or(path);
    last.split('[').next().unwrap_or(last)
}

/// True when every changed field only swaps the old component name for the new one in a
/// component reference: the new value is the original with those references replaced, and it
/// did contain one.
fn only_name_swap(c: &RecordChange, old: &str, new: &str) -> bool {
    matches!(c.change, Change::Updated | Change::Renamed)
        && !c.fields.is_empty()
        && c.fields.iter().all(|f| {
            f.change_type == ChangeType::Updated
                && match (&f.original_value, &f.new_value) {
                    (Some(o), Some(n)) => {
                        let swapped = swap_name(o, path_key(&f.path), old, new);
                        &swapped != o && &swapped == n
                    }
                    _ => false,
                }
        })
}

/// Move the rows a component rename caused (a relationship, token, recipe or other component
/// that only changed because it names the component) under the rename row.
fn roll_up_renames(changes: &mut Vec<RecordChange>, renames: &[ComponentRename]) {
    for r in renames {
        let Some(at) = changes
            .iter()
            .position(|c| c.layer == Layer::Component && c.id == r.uuid)
        else {
            continue;
        };
        let (mut rolled, mut kept) = (Vec::new(), Vec::new());
        for (i, c) in std::mem::take(changes).into_iter().enumerate() {
            if i != at && only_name_swap(&c, &r.old, &r.new) {
                rolled.push(c);
            } else {
                kept.push(c);
            }
        }
        *changes = kept;
        let row = changes
            .iter_mut()
            .find(|c| c.layer == Layer::Component && c.id == r.uuid)
            .expect("rename row kept");
        row.cascade = rolled
            .into_iter()
            .map(|c| Cascaded {
                layer: c.layer,
                kind: c.kind,
                change: c.change,
                id: c.id,
                name: c.name,
            })
            .collect();
    }
}

// ── Visual recipes ──────────────────────────────────────────────────────────

fn visual_changes(
    old: &BTreeMap<String, Value>,
    new: &BTreeMap<String, Value>,
) -> Vec<RecordChange> {
    let mk = |comp: &str, kind, change, path: String, name: String, fields| RecordChange {
        layer: Layer::Visual,
        ..comp_change(comp, kind, change, path, name, fields)
    };
    let mut out = Vec::new();
    for name in old
        .keys()
        .chain(new.keys())
        .collect::<std::collections::BTreeSet<_>>()
    {
        match (old.get(name), new.get(name)) {
            (None, Some(n)) => {
                let mut c = mk(
                    name,
                    "visual-recipe",
                    Change::Added,
                    "visual".into(),
                    name.clone(),
                    vec![],
                );
                c.after = Some(
                    json!({ "parts": n.get("parts").and_then(Value::as_object).map(|p| p.keys().collect::<Vec<_>>()) }),
                );
                out.push(c);
            }
            (Some(_), None) => out.push(mk(
                name,
                "visual-recipe",
                Change::Removed,
                "visual".into(),
                name.clone(),
                vec![],
            )),
            (Some(o), Some(n)) => {
                let empty = serde_json::Map::new();
                let op = o.get("parts").and_then(Value::as_object).unwrap_or(&empty);
                let np = n.get("parts").and_then(Value::as_object).unwrap_or(&empty);
                for k in op
                    .keys()
                    .chain(np.keys())
                    .collect::<std::collections::BTreeSet<_>>()
                {
                    let path = format!("visual/parts/{k}");
                    match (op.get(k), np.get(k)) {
                        (None, Some(_)) => out.push(mk(
                            name,
                            "visual-part",
                            Change::Added,
                            path,
                            k.clone(),
                            vec![],
                        )),
                        (Some(_), None) => out.push(mk(
                            name,
                            "visual-part",
                            Change::Removed,
                            path,
                            k.clone(),
                            vec![],
                        )),
                        (Some(a), Some(b)) => {
                            let f = diff_properties(a, b);
                            if !f.is_empty() {
                                out.push(mk(
                                    name,
                                    "visual-part",
                                    Change::Updated,
                                    path,
                                    k.clone(),
                                    f,
                                ));
                            }
                        }
                        _ => {}
                    }
                }
                let (Some(om), Some(nm)) = (o.as_object(), n.as_object()) else {
                    continue;
                };
                for k in om
                    .keys()
                    .chain(nm.keys())
                    .collect::<std::collections::BTreeSet<_>>()
                {
                    if k == "parts" {
                        continue;
                    }
                    let f = diff_properties(&wrap(k, om.get(k)), &wrap(k, nm.get(k)));
                    if !f.is_empty() {
                        out.push(mk(
                            name,
                            "visual",
                            Change::Updated,
                            format!("visual/{k}"),
                            k.clone(),
                            f,
                        ));
                    }
                }
            }
            (None, None) => {}
        }
    }
    out
}

impl PropertyChange {
    /// True when this change only removed an option `default`, which is not breaking.
    pub fn is_default_removal(&self) -> bool {
        self.change_type == ChangeType::Deleted && self.path.ends_with("default")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snap(
        rels: Vec<Value>,
        comps: Vec<(&str, Value)>,
        visuals: Vec<(&str, Value)>,
    ) -> DatasetSnapshot<'static> {
        DatasetSnapshot {
            graph: Cow::Owned(TokenGraph::default()),
            relationships: rels,
            components: comps.into_iter().map(|(k, v)| (k.into(), v)).collect(),
            visuals: visuals.into_iter().map(|(k, v)| (k.into(), v)).collect(),
            mode_sets: vec![],
        }
    }

    fn rel(uuid: &str, r: &str) -> Value {
        json!({"scope": {"component": "c", "property": "p"}, "context": "Height", "$ref": r, "uuid": uuid})
    }

    #[test]
    fn key_order_and_formatting_make_no_changes() {
        let a = snap(
            vec![
                json!({"uuid": "1", "scope": {"component": "c", "property": "p"}, "context": "X", "$ref": "t"}),
            ],
            vec![],
            vec![],
        );
        let b = snap(
            vec![
                json!({"$ref": "t", "context": "X", "scope": {"property": "p", "component": "c"}, "uuid": "1"}),
            ],
            vec![],
            vec![],
        );
        assert!(diff_datasets(&a, &b).changes.is_empty());
    }

    #[test]
    fn relationship_rebinding_is_an_update_not_remove_and_add() {
        let d = diff_datasets(
            &snap(vec![rel("1", "old")], vec![], vec![]),
            &snap(vec![rel("2", "new")], vec![], vec![]),
        );
        assert_eq!(d.changes.len(), 1);
        assert_eq!(d.changes[0].change, Change::Updated);
        assert_eq!(d.changes[0].fields[0].path, "$ref");
        let d = diff_datasets(
            &snap(vec![rel("1", "t")], vec![], vec![]),
            &snap(vec![], vec![], vec![]),
        );
        assert_eq!(d.changes[0].change, Change::Removed);
    }

    #[test]
    fn duplicate_records_pair_in_file_order() {
        let r = |t: &str| json!({"scope": {"component": "c", "property": "p"}, "context": "X", "$ref": t});
        let old = vec![r("a"), r("a"), r("b")];
        let new = vec![r("c"), r("d"), r("e")];
        let first = diff_datasets(
            &snap(old.clone(), vec![], vec![]),
            &snap(new.clone(), vec![], vec![]),
        );
        for _ in 0..20 {
            let again = diff_datasets(
                &snap(old.clone(), vec![], vec![]),
                &snap(new.clone(), vec![], vec![]),
            );
            assert_eq!(
                serde_json::to_string(&again.changes).unwrap(),
                serde_json::to_string(&first.changes).unwrap()
            );
        }
    }

    #[test]
    fn changing_scope_options_is_an_update_not_remove_and_add() {
        let plain =
            json!({"scope": {"component": "c", "property": "p"}, "context": "X", "$ref": "t"});
        let scoped = json!({"scope": {"component": "c", "property": "p", "options": {"size": "m"}}, "context": "X", "$ref": "t"});
        let d = diff_datasets(
            &snap(vec![plain.clone(), plain], vec![], vec![]),
            &snap(vec![scoped.clone(), scoped], vec![], vec![]),
        );
        assert_eq!(d.changes.len(), 2);
        assert!(d.changes.iter().all(|c| c.change == Change::Updated));
    }

    #[test]
    fn context_rename_or_whitespace_is_an_update() {
        let r = |ctx: &str| json!({"scope": {"component": "c", "property": "p"}, "context": ctx, "$ref": "t"});
        let d = diff_datasets(
            &snap(vec![r("S2 Control (size)")], vec![], vec![]),
            &snap(vec![r("Control (size)")], vec![], vec![]),
        );
        assert_eq!(d.changes.len(), 1);
        assert_eq!(d.changes[0].change, Change::Updated);
        let d = diff_datasets(
            &snap(vec![r("X ")], vec![], vec![]),
            &snap(vec![r("X")], vec![], vec![]),
        );
        assert_eq!(d.changes.len(), 0);
    }

    #[test]
    fn assigning_a_uuid_to_a_relationship_is_not_a_change() {
        let mut old = rel("1", "t");
        old.as_object_mut().unwrap().remove("uuid");
        let d = diff_datasets(
            &snap(vec![old], vec![], vec![]),
            &snap(vec![rel("1", "t")], vec![], vec![]),
        );
        assert!(d.changes.is_empty());
    }

    #[test]
    fn component_records() {
        let o = json!({"name": "c", "options": {"size": {"values": [{"value": "s"}, {"value": "m"}]}, "old": {"type": "boolean"}},
            "anatomy": [{"name": "icon"}], "states": [{"name": "hover"}], "documentBlocks": [{"type": "purpose", "content": "a"}]});
        let n = json!({"name": "c", "options": {"size": {"values": [{"value": "s"}]}, "renamed": {"type": "boolean"}},
            "anatomy": [{"name": "glyph"}], "states": [], "documentBlocks": [{"type": "purpose", "content": "b"}]});
        let d = diff_datasets(
            &snap(vec![], vec![("c", o)], vec![]),
            &snap(vec![], vec![("c", n)], vec![]),
        );
        let got: Vec<_> = d.changes.iter().map(|c| (c.kind, c.change)).collect();
        for want in [
            ("option-value", Change::Removed),
            ("option", Change::Renamed),
            ("anatomy-part", Change::Renamed),
            ("state", Change::Removed),
            ("document-block", Change::Updated),
        ] {
            assert!(got.contains(&want), "{want:?} in {got:?}");
        }
    }

    #[test]
    fn visual_recipe_introduced() {
        let d = diff_datasets(
            &snap(vec![], vec![], vec![]),
            &snap(vec![], vec![], vec![("c", json!({"parts": {"a": {}}}))]),
        );
        assert_eq!(
            (d.changes[0].kind, d.changes[0].change),
            ("visual-recipe", Change::Added)
        );
    }

    /// `conformance/record-diff/<case>/{old,new,expected}.json`: a record-level diff of two
    /// hand-written dataset snapshots.
    #[test]
    fn record_diff_conformance() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data-spec/conformance/record-diff");
        let mut cases = 0;
        for dir in std::fs::read_dir(&root).unwrap().flatten() {
            let load = |f: &str| -> Value {
                read(&dir.path().join(f))
                    .unwrap_or_else(|e| panic!("{}: {e}", dir.path().display()))
            };
            let snapshot = |v: &Value| DatasetSnapshot {
                graph: Cow::Owned(TokenGraph::default()),
                relationships: arr(v.get("relationships")).to_vec(),
                components: v["components"]
                    .as_object()
                    .unwrap()
                    .clone()
                    .into_iter()
                    .collect(),
                visuals: v["visuals"]
                    .as_object()
                    .unwrap()
                    .clone()
                    .into_iter()
                    .collect(),
                mode_sets: arr(v.get("modeSets")).to_vec(),
            };
            let d = diff_datasets(&snapshot(&load("old.json")), &snapshot(&load("new.json")));
            let got: Vec<Value> = d
                .changes
                .iter()
                .map(|c| {
                    let mut ids: Vec<&str> = c.cascade.iter().map(|x| x.id.as_str()).collect();
                    ids.sort_unstable();
                    json!({"layer": c.layer, "kind": c.kind, "change": c.change, "id": c.id,
                        "name": c.name, "before": c.before, "cascade": ids})
                })
                .collect();
            let mut want = load("expected.json");
            for w in want.as_array_mut().unwrap() {
                w["cascade"]
                    .as_array_mut()
                    .unwrap()
                    .sort_by_key(|x| x.as_str().unwrap().to_string());
            }
            assert_eq!(Value::Array(got), want, "{}", dir.path().display());
            cases += 1;
        }
        assert!(cases >= 2);
    }

    #[test]
    fn components_pair_by_uuid_never_by_name_or_content() {
        let c = |n: &str, u: Option<&str>| {
            let mut v = json!({"name": n, "options": {"size": {"type": "enum"}}});
            if let Some(u) = u {
                v["uuid"] = json!(u);
            }
            v
        };
        let kinds = |o: Value, n: Value| -> Vec<(Change, String)> {
            diff_datasets(
                &snap(vec![], vec![("a", o)], vec![]),
                &snap(vec![], vec![("b", n)], vec![]),
            )
            .changes
            .into_iter()
            .map(|c| (c.change, c.name))
            .collect()
        };
        let apart = [
            (Change::Added, "b".to_string()),
            (Change::Removed, "a".to_string()),
        ];
        let mut got = kinds(c("a", Some("u1")), c("b", Some("u2")));
        got.sort_by_key(|x| x.1.clone());
        assert_eq!(got.len(), 2);
        assert!(got.iter().all(|g| apart.contains(g)));
        assert_eq!(kinds(c("a", None), c("b", None)).len(), 2);
        assert_eq!(kinds(c("a", Some("u1")), c("b", None)).len(), 2);
        let same = kinds(c("a", Some("u1")), c("b", Some("u1")));
        assert_eq!(same, vec![(Change::Renamed, "b".to_string())]);
    }

    fn ms(name: &str, uuid: &str) -> Value {
        mode_set_view(name, Some(uuid), "x", vec![("x".into(), None)])
    }

    fn mode_rows(old: Vec<Value>, new: Vec<Value>) -> Vec<(Change, String)> {
        let mut a = snap(vec![], vec![], vec![]);
        a.mode_sets = old;
        let mut b = snap(vec![], vec![], vec![]);
        b.mode_sets = new;
        let mut r: Vec<_> = diff_datasets(&a, &b)
            .changes
            .into_iter()
            .map(|c| (c.change, c.name))
            .collect();
        r.sort_by_key(|x| format!("{:?}{}", x.0, x.1));
        r
    }

    #[test]
    fn mode_sets_pair_by_uuid_first_whatever_the_order() {
        let want = vec![
            (Change::Removed, "a".to_string()),
            (Change::Renamed, "a".to_string()),
        ];
        // old [a(u1), b(u2)] -> new [a(u2)]: b became a; the old a is gone.
        for old in [
            vec![ms("a", "u1"), ms("b", "u2")],
            vec![ms("b", "u2"), ms("a", "u1")],
        ] {
            let got = mode_rows(old, vec![ms("a", "u2")]);
            assert_eq!(got, want, "{got:?}");
        }
        // The same name under a different uuid is a removal plus an addition.
        let got = mode_rows(vec![ms("a", "u1")], vec![ms("a", "uX")]);
        assert_eq!(
            got,
            vec![
                (Change::Added, "a".to_string()),
                (Change::Removed, "a".to_string())
            ]
        );
        // A side without a uuid still pairs by name.
        let mut bare = ms("a", "u1");
        bare.as_object_mut().unwrap().remove("uuid");
        assert!(mode_rows(vec![bare], vec![ms("a", "u1")]).is_empty());
    }

    #[test]
    fn a_relationship_that_also_changes_its_context_is_not_rolled_up() {
        let rel = |comp: &str, ctx: &str| json!({"uuid": "r-1", "scope": {"component": comp, "property": "p"}, "context": ctx, "$ref": "t"});
        let comp = |n: &str| json!({"name": n, "uuid": "c-1"});
        let d = diff_datasets(
            &snap(
                vec![rel("button", "Height")],
                vec![("button", comp("button"))],
                vec![],
            ),
            &snap(
                vec![rel("push", "Width")],
                vec![("push", comp("push"))],
                vec![],
            ),
        );
        let r = d.changes.iter().find(|c| c.kind == "component").unwrap();
        assert!(r.cascade.is_empty(), "{:?}", r.cascade);
        assert!(d.changes.iter().any(|c| c.id == "r-1"));
        // A component reference that moved to some other name than the rename's is a change.
        let d = diff_datasets(
            &snap(
                vec![rel("button", "H")],
                vec![("button", comp("button"))],
                vec![],
            ),
            &snap(
                vec![rel("other", "H")],
                vec![("push", comp("push"))],
                vec![],
            ),
        );
        assert!(d.changes.iter().any(|c| c.id == "r-1"));
        // A context equal to the component name is not a component reference.
        let d = diff_datasets(
            &snap(
                vec![rel("button", "button")],
                vec![("button", comp("button"))],
                vec![],
            ),
            &snap(
                vec![rel("button", "push")],
                vec![("push", comp("push"))],
                vec![],
            ),
        );
        assert!(d.changes.iter().any(|c| c.id == "r-1"));
    }
}
