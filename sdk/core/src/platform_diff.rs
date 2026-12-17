// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Diff of two applied graphs, each change attributed to the manifest entry behind it.
//!
//! A side is a graph (the foundation, or the foundation after
//! [`TokenGraph::apply_platform_manifest`]) plus the manifest that produced it. The graphs are
//! diffed with [`diff_datasets`]; each change then carries the manifest entries (by JSON
//! pointer, on the base or head side) that touch its record. Attribution is derived here from
//! the manifests and the two graphs; the graph carries no extra markers.
//!
//! Identity: tokens, relationships and mode sets pair by uuid; a component pairs by uuid when
//! both sides carry one, else by name; visual recipes pair by (current) component name. A
//! rename keyed by name only (no uuid) shows as a remove plus an add.
//!
//! A component rename (`op: "rename"`) is one `renamed` change. The rows it causes (a
//! relationship, token, recipe or other component that only changed because it names the
//! component) are rolled up under it in `cascade`, so the rename entry is the one cause. A mode
//! set rename is likewise one `renamed` change of layer `mode-set`.
//!
//! Not covered: platform extensions, fields and icons are not record-diffed, so a manifest
//! entry that only touches those yields no change.

use std::collections::HashSet;

use serde_json::Value;

use crate::diff::display_name;
use crate::graph::TokenGraph;
use crate::naming::extract_legacy_key_in;
use crate::query;
use crate::record_diff::{
    diff_datasets, relationship_id, Change, DatasetDiff, DatasetSnapshot, Layer, Provenance,
    RecordChange, Side,
};

/// One side of the comparison: an applied (or foundation) graph and the manifest applied to it.
#[derive(Clone, Copy)]
pub struct PlatformSide<'a> {
    pub graph: &'a TokenGraph,
    /// The manifest that produced `graph`; `None` for the bare foundation.
    pub manifest: Option<&'a Value>,
}

/// Which changes an entry can explain.
enum Scope {
    /// Token and relationship changes whose id (or token name) is in the set.
    Ids(HashSet<String>),
    /// Like `Ids`, restricted to added and removed records (filters, `remove`).
    IdsGone(HashSet<String>),
    /// Component-layer changes of one component, optionally one kind.
    Component(String, Option<&'static str>),
    Visual(String),
    /// A component rename entry: the rename row (by uuid) and the component's other rows.
    ComponentRename(String, String),
    /// Mode-set changes whose uuid or name (new or old) is in the set.
    ModeSet(HashSet<String>),
    /// An override of a token; credited only for the field groups it sets (`value`, `name`, `lifecycle`).
    Override(HashSet<String>, Vec<(&'static str, Value)>),
}

struct Entry {
    prov: Provenance,
    scope: Scope,
}

/// Diff `base` against `head`; every change names the manifest entries that touch it.
pub fn diff_platform(base: PlatformSide, head: PlatformSide) -> DatasetDiff {
    let old = DatasetSnapshot::from_graph(base.graph);
    let new = DatasetSnapshot::from_graph(head.graph);
    let mut diff = diff_datasets(&old, &new);
    // The override markers are bookkeeping, not data: drop them from field lists, and drop an
    // update that only moved a marker (both sides set the same value).
    diff.changes.retain_mut(|c| {
        if c.layer == Layer::Token && c.kind == "token" {
            c.fields.retain(|f| {
                !(f.path.starts_with("overriddenBy") || f.path.starts_with("overriddenFrom"))
            });
            if c.change == Change::Updated && c.fields.is_empty() {
                return false;
            }
        }
        true
    });
    for c in &mut diff.changes {
        if c.layer == Layer::Token && c.kind == "token" && c.change == Change::Added {
            c.fields = added_fields(head.graph, c);
        }
    }
    // A token that gained or lost its deprecation has no field rows from the diff: show the
    // lifecycle fields that differ, the shape an override's rows have.
    for c in &mut diff.changes {
        if c.layer == Layer::Token
            && c.kind == "token"
            && matches!(c.change, Change::Deprecated | Change::Reverted)
            && c.fields.is_empty()
        {
            let lifecycle = |g: &TokenGraph| {
                find_token(g, &c.id)
                    .and_then(|t| t.raw.get("lifecycle").cloned())
                    .unwrap_or_else(|| Value::Object(Default::default()))
            };
            c.fields = crate::diff::diff_properties(&lifecycle(base.graph), &lifecycle(head.graph))
                .into_iter()
                .map(|mut f| {
                    f.path = format!("lifecycle.{}", f.path);
                    f
                })
                .collect();
        }
    }
    let mut entries = Vec::new();
    for (side, s) in [(Side::Base, base), (Side::Head, head)] {
        if let Some(m) = s.manifest {
            collect(side, m, &[base.graph, head.graph], &mut entries);
        }
    }
    for c in &mut diff.changes {
        let mut prov: Vec<Provenance> = entries
            .iter()
            .filter(|e| explains(&e.scope, c))
            .map(|e| e.prov.clone())
            .collect();
        prov.extend(override_causes(&entries, c));
        c.provenance = prov;
    }
    diff
}

fn find_token<'a>(graph: &'a TokenGraph, id: &str) -> Option<&'a crate::graph::TokenRecord> {
    graph.tokens.values().find(|t| match &t.uuid {
        Some(u) => u == id,
        None => display_name(t) == id,
    })
}

/// One row per leaf field an added token sets (before absent, after the value), the same
/// shape an override's rows have. Bookkeeping markers and the uuid are not fields.
fn added_fields(graph: &TokenGraph, c: &RecordChange) -> Vec<crate::diff::PropertyChange> {
    let Some(t) = find_token(graph, &c.id) else {
        return Vec::new();
    };
    let mut rows = crate::diff::diff_properties(&Value::Object(Default::default()), &t.raw);
    rows.retain(|f| {
        f.path != "uuid"
            && !f.path.starts_with("overriddenBy")
            && !f.path.starts_with("overriddenFrom")
    });
    rows
}

/// Field group a changed token field belongs to.
fn field_group(path: &str) -> Option<&'static str> {
    if path == "value"
        || path.starts_with("value.")
        || path.starts_with("value[")
        || path.starts_with("$ref")
    {
        Some("value")
    } else if path == "name" || path.starts_with("name.") || path.starts_with("name[") {
        Some("name")
    } else if path == "lifecycle" || path.starts_with("lifecycle.") {
        Some("lifecycle")
    } else {
        None
    }
}

/// Overrides that caused an updated or renamed token: for each changed field group, the last
/// override on a side that sets the group wins (it is the value that side resolved to). When
/// both sides have a winner, the head one is the cause. A changed field no override sets (a
/// foundation that moved between the sides) is credited to no override.
///
/// Limit: when the foundation also moved the very field an override sets, and the two sides'
/// overrides differ, the head override is credited for the whole change; the foundation's share
/// is not separated out.
fn override_causes(entries: &[Entry], c: &RecordChange) -> Vec<Provenance> {
    if c.layer != Layer::Token
        || !matches!(
            c.change,
            Change::Updated | Change::Renamed | Change::Deprecated | Change::Reverted
        )
    {
        return Vec::new();
    }
    let mut groups: Vec<&'static str> = Vec::new();
    for f in &c.fields {
        if let Some(g) = field_group(&f.path) {
            if !groups.contains(&g) {
                groups.push(g);
            }
        }
    }
    let winner = |side: Side, g: &str| {
        entries.iter().rev().find_map(|e| match &e.scope {
            Scope::Override(ids, sets) if e.prov.side == side && ids.contains(&c.id) => {
                sets.iter().find(|(k, _)| *k == g).map(|(_, v)| (e, v))
            }
            _ => None,
        })
    };
    let mut out: Vec<Provenance> = Vec::new();
    for g in groups {
        let pick = match (winner(Side::Base, g), winner(Side::Head, g)) {
            (_, Some((h, _))) => Some(h),
            (Some((b, _)), None) => Some(b),
            (None, None) => None,
        };
        if let Some(e) = pick {
            if !out.contains(&e.prov) {
                out.push(e.prov.clone());
            }
        }
    }
    out
}

fn explains(scope: &Scope, c: &RecordChange) -> bool {
    let tok_or_rel = matches!(c.layer, Layer::Token | Layer::Relationship);
    match scope {
        Scope::Override(..) => false,
        Scope::Ids(ids) => tok_or_rel && ids.contains(&c.id),
        Scope::IdsGone(ids) => {
            tok_or_rel && matches!(c.change, Change::Added | Change::Removed) && ids.contains(&c.id)
        }
        Scope::Component(name, kind) => {
            c.layer == Layer::Component
                && c.component.as_deref() == Some(name)
                && kind.is_none_or(|k| c.kind == k)
        }
        Scope::Visual(name) => c.layer == Layer::Visual && c.component.as_deref() == Some(name),
        Scope::ComponentRename(name, uuid) => {
            c.layer == Layer::Component && (c.component.as_deref() == Some(name) || &c.id == uuid)
        }
        Scope::ModeSet(ids) => {
            c.layer == Layer::ModeSet
                && (ids.contains(&c.id)
                    || ids.contains(&c.name)
                    || c.before
                        .as_ref()
                        .and_then(Value::as_str)
                        .is_some_and(|b| ids.contains(b)))
        }
    }
}

/// Identity a change carries for a token: its uuid, else its display name.
fn identity(r: &crate::graph::TokenRecord) -> String {
    r.uuid.clone().unwrap_or_else(|| display_name(r))
}

fn token_ids(
    graphs: &[&TokenGraph],
    keep: impl Fn(&TokenGraph, &crate::graph::TokenRecord) -> bool,
) -> HashSet<String> {
    let mut ids = HashSet::new();
    for g in graphs {
        for r in g.tokens.values().filter(|r| keep(g, r)) {
            ids.insert(identity(r));
        }
    }
    ids
}

fn query_ids(graphs: &[&TokenGraph], q: &str) -> HashSet<String> {
    let Ok(filter) = query::parse_manifest_query(q) else {
        return HashSet::new();
    };
    let mut ids = HashSet::new();
    for g in graphs {
        for r in query::filter(g, &filter) {
            ids.insert(identity(r));
        }
    }
    ids
}

fn strings(v: Option<&Value>) -> Vec<&str> {
    v.and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default()
}

fn collect(side: Side, m: &Value, graphs: &[&TokenGraph], out: &mut Vec<Entry>) {
    let mut push = |pointer: String, target: Option<String>, scope| {
        out.push(Entry {
            prov: Provenance {
                side,
                entry: pointer,
                target,
            },
            scope,
        })
    };
    let arr = |k: &str| {
        m.get(k)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    // include: tokens that match none of the queries are dropped.
    let include = strings(m.get("include"));
    if !include.is_empty() {
        let mut kept = HashSet::new();
        for q in &include {
            kept.extend(query_ids(graphs, q));
        }
        let gone = token_ids(graphs, |_, r| !kept.contains(&identity(r)));
        push("/include".into(), None, Scope::IdsGone(gone));
    }
    if let Some(names) = m.get("includeNames").filter(|v| v.is_object()) {
        if let Some(keep) = names.get("tokens").and_then(Value::as_array) {
            let keep: HashSet<&str> = keep.iter().filter_map(Value::as_str).collect();
            // apply_platform_manifest keeps tokens by legacy key, not by graph key.
            let gone = token_ids(graphs, |g, r| {
                !r.raw
                    .get("name")
                    .and_then(|n| extract_legacy_key_in(g.registry(), n))
                    .is_some_and(|k| keep.contains(k.as_str()))
            });
            push("/includeNames/tokens".into(), None, Scope::IdsGone(gone));
        }
        if let Some(keep) = names.get("relationships").and_then(Value::as_array) {
            let keep: HashSet<&str> = keep.iter().filter_map(Value::as_str).collect();
            let gone = graphs
                .iter()
                .flat_map(|g| g.relationships.iter())
                .filter_map(|r| r.uuid.clone())
                .filter(|u| !keep.contains(u.as_str()))
                .collect();
            push(
                "/includeNames/relationships".into(),
                None,
                Scope::IdsGone(gone),
            );
        }
    }
    for (i, q) in strings(m.get("exclude")).into_iter().enumerate() {
        push(
            format!("/exclude/{i}"),
            Some(q.to_string()),
            Scope::IdsGone(query_ids(graphs, q)),
        );
    }
    for (i, e) in arr("overrides").iter().enumerate() {
        let Some(t) = e.get("target").and_then(Value::as_str) else {
            continue;
        };
        let ids = if t.contains('=') {
            query_ids(graphs, t)
        } else {
            token_ids(graphs, |_, r| r.uuid.as_deref() == Some(t) || r.name == t)
        };
        let mut sets: Vec<(&'static str, Value)> = Vec::new();
        if e.get("value").is_some() || e.get("$ref").is_some() {
            sets.push(("value", serde_json::json!([e.get("value"), e.get("$ref")])));
        }
        if let Some(n) = e.get("name") {
            sets.push(("name", n.clone()));
        }
        let lifecycle: serde_json::Map<String, Value> = crate::graph::OVERRIDE_LIFECYCLE_FIELDS
            .iter()
            .filter_map(|f| e.get(*f).map(|v| (f.to_string(), v.clone())))
            .collect();
        if !lifecycle.is_empty() {
            sets.push(("lifecycle", Value::Object(lifecycle)));
        }
        push(
            format!("/overrides/{i}"),
            Some(t.to_string()),
            Scope::Override(ids, sets),
        );
    }
    let ext = |k: &str| {
        m.get("extensions")
            .and_then(|e| e.get(k))
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    for (i, t) in ext("tokens").iter().enumerate() {
        let key = format!("platform-ext:{i}");
        let mut ids = token_ids(graphs, |_, r| r.name == key);
        let uuid = t.get("uuid").and_then(Value::as_str).map(str::to_string);
        ids.extend(uuid.clone());
        push(format!("/extensions/tokens/{i}"), uuid, Scope::Ids(ids));
    }
    for (i, e) in ext("relationships").iter().enumerate() {
        let uuid = e.get("uuid").and_then(Value::as_str).map(str::to_string);
        match e.get("op").and_then(Value::as_str) {
            None => {
                let ids = HashSet::from([uuid.clone().unwrap_or_else(|| relationship_id(e))]);
                push(
                    format!("/extensions/relationships/{i}"),
                    uuid,
                    Scope::Ids(ids),
                );
            }
            Some("override") => {
                let mut ids: HashSet<String> = uuid.clone().into_iter().collect();
                if let Some(v) = e.get("value") {
                    ids.insert(relationship_id(v));
                }
                push(
                    format!("/extensions/relationships/{i}"),
                    uuid,
                    Scope::Ids(ids),
                );
            }
            Some(_) => {
                let ids = uuid.clone().into_iter().collect();
                push(
                    format!("/extensions/relationships/{i}"),
                    uuid,
                    Scope::IdsGone(ids),
                );
            }
        }
    }
    for (i, e) in ext("modeSets").iter().enumerate() {
        let ids: HashSet<String> = ["name", "uuid"]
            .iter()
            .filter_map(|k| e.get(*k).and_then(Value::as_str))
            .map(str::to_string)
            .collect();
        let target = e
            .get("uuid")
            .or_else(|| e.get("name"))
            .and_then(Value::as_str)
            .map(str::to_string);
        push(
            format!("/extensions/modeSets/{i}"),
            target,
            Scope::ModeSet(ids),
        );
    }
    for (i, e) in ext("components").iter().enumerate() {
        let rename = e.get("op").and_then(Value::as_str) == Some("rename");
        if let (true, Some(n), Some(u)) = (
            rename,
            e.get("name").and_then(Value::as_str),
            e.get("uuid").and_then(Value::as_str),
        ) {
            push(
                format!("/extensions/components/{i}"),
                Some(u.to_string()),
                Scope::ComponentRename(n.to_string(), u.to_string()),
            );
        } else if let Some(n) = e.get("name").and_then(Value::as_str) {
            push(
                format!("/extensions/components/{i}"),
                Some(n.to_string()),
                Scope::Component(n.to_string(), None),
            );
        }
    }
    for (i, e) in ext("implementations").iter().enumerate() {
        if let Some(n) = e.get("component").and_then(Value::as_str) {
            push(
                format!("/extensions/implementations/{i}"),
                Some(n.to_string()),
                Scope::Component(n.to_string(), Some("implementation")),
            );
        }
    }
    for (i, e) in ext("visuals").iter().enumerate() {
        if let Some(n) = e
            .get("recipe")
            .and_then(|r| r.get("component"))
            .and_then(Value::as_str)
        {
            push(
                format!("/extensions/visuals/{i}"),
                Some(n.to_string()),
                Scope::Visual(n.to_string()),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::graph::{ComponentRecord, RelationshipRecord, VisualRecord};
    use serde_json::json;
    use std::path::PathBuf;

    fn foundation() -> TokenGraph {
        let g = TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "value": "#aaa", "uuid": "u-btn-bg"}),
            ),
            (
                "btn-fg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "color", "component": "button"}, "value": "#111", "uuid": "u-btn-fg"}),
            ),
            (
                "chk-bg".into(),
                PathBuf::from("checkbox.json"),
                json!({"name": {"property": "background-color", "component": "checkbox"}, "value": "#bbb", "uuid": "u-chk-bg"}),
            ),
        ]);
        let rel = |i, u: &str, ctx: &str| RelationshipRecord {
            file: PathBuf::from("r.json"),
            index: i,
            uuid: Some(u.into()),
            raw: json!({"uuid": u, "scope": {"component": "button", "property": "height"}, "context": ctx, "$ref": "t1"}),
        };
        let comp = |n: &str, opt: &str| ComponentRecord {
            name: n.into(),
            file: PathBuf::from("c.json"),
            raw: json!({"name": n, "options": {opt: {"type": "boolean"}}}),
            layer: crate::graph::Layer::Foundation,
        };
        g.with_relationships(vec![
            rel(0, "r-1", "A"),
            rel(1, "r-2", "B"),
            rel(2, "r-3", "C"),
        ])
        .with_components(vec![
            comp("button", "isQuiet"),
            comp("checkbox", "isEmphasized"),
        ])
        .with_visuals(vec![VisualRecord {
            component: "button".into(),
            file: PathBuf::from("v.json"),
            raw: json!({"component": "button", "parts": {"a": {}}}),
            layer: crate::graph::Layer::Foundation,
        }])
    }

    fn applied(m: &Value) -> TokenGraph {
        let mut g = foundation();
        g.apply_platform_manifest(m).unwrap();
        g
    }

    fn run(base: Option<&Value>, head: &Value) -> DatasetDiff {
        let (bg, hg) = (base.map_or_else(foundation, applied), applied(head));
        diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: base,
            },
            PlatformSide {
                graph: &hg,
                manifest: Some(head),
            },
        )
    }

    fn find<'a>(d: &'a DatasetDiff, id: &str) -> &'a RecordChange {
        d.changes
            .iter()
            .find(|c| c.id == id || c.id.starts_with(&format!("{id}/")))
            .unwrap_or_else(|| {
                panic!(
                    "no change {id}: {:#?}",
                    d.changes
                        .iter()
                        .map(|c| (&c.id, c.change))
                        .collect::<Vec<_>>()
                )
            })
    }

    fn entries(c: &RecordChange) -> Vec<(Side, &str)> {
        c.provenance
            .iter()
            .map(|p| (p.side, p.entry.as_str()))
            .collect()
    }

    fn man(extra: Value) -> Value {
        let mut m =
            json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "web"});
        for (k, v) in extra.as_object().unwrap() {
            m[k] = v.clone();
        }
        m
    }

    #[test]
    fn empty_manifest_is_no_change() {
        assert!(run(None, &man(json!({}))).changes.is_empty());
    }

    #[test]
    fn token_override_of_foundation_token_is_updated_and_attributed() {
        let d = run(
            None,
            &man(json!({"overrides": [{"target": "u-btn-bg", "value": "#fff"}]})),
        );
        assert_eq!(d.changes.len(), 1, "{:#?}", d.changes);
        let c = &d.changes[0];
        assert_eq!((c.change, c.kind), (Change::Updated, "token"));
        assert_eq!(c.id, "u-btn-bg");
        assert_eq!(entries(c), vec![(Side::Head, "/overrides/0")]);
        assert!(c.fields.iter().any(|f| f.path == "value"));
        assert!(c.fields.iter().all(|f| !f.path.starts_with("overridden")));
    }

    #[test]
    fn lifecycle_override_is_a_field_row_on_the_platform_that_sets_it() {
        let deprecating = man(json!({"overrides": [{"target": "u-btn-bg",
            "deprecatedIn": "3.2.0", "deprecatedComment": "merged", "replacedBy": "u-btn-fg"}]}));
        let plain = man(json!({}));
        let d = run(Some(&plain), &deprecating);
        assert_eq!(d.changes.len(), 1, "{:#?}", d.changes);
        let c = &d.changes[0];
        assert_eq!(
            (c.change, c.kind, c.id.as_str()),
            (Change::Updated, "token", "u-btn-bg")
        );
        let mut paths: Vec<&str> = c.fields.iter().map(|f| f.path.as_str()).collect();
        paths.sort();
        assert_eq!(
            paths,
            [
                "lifecycle.deprecatedComment",
                "lifecycle.deprecatedIn",
                "lifecycle.replacedBy"
            ],
            "{:#?}",
            c.fields
        );
        let din = c
            .fields
            .iter()
            .find(|f| f.path == "lifecycle.deprecatedIn")
            .unwrap();
        assert_eq!(
            (din.original_value.clone(), din.new_value.clone()),
            (None, Some(json!("3.2.0")))
        );
        assert_eq!(entries(c), vec![(Side::Head, "/overrides/0")]);
        // the other platform does not deprecate the token: no change against the foundation
        assert!(run(None, &plain).changes.is_empty());
        // a change in the other direction shows the field going away
        let back = run(Some(&deprecating), &plain);
        let c = find(&back, "u-btn-bg");
        assert!(
            c.fields.iter().all(|f| f.new_value.is_none()),
            "{:#?}",
            c.fields
        );
        assert_eq!(entries(c), vec![(Side::Base, "/overrides/0")], "{c:#?}");
        // changing only the replacement shows one row
        let moved = man(json!({"overrides": [{"target": "u-btn-bg",
            "deprecatedIn": "3.2.0", "deprecatedComment": "merged", "replacedBy": "u-chk-bg"}]}));
        let d = run(Some(&deprecating), &moved);
        let c = find(&d, "u-btn-bg");
        assert_eq!(c.fields.len(), 1, "{:#?}", c.fields);
        assert_eq!(c.fields[0].path, "lifecycle.replacedBy");
        assert_eq!(entries(c), vec![(Side::Head, "/overrides/0")]);
    }

    #[test]
    fn query_override_one_entry_many_changes() {
        let d = run(
            None,
            &man(json!({"overrides": [{"target": "component=button", "value": "#fff"}]})),
        );
        assert_eq!(d.changes.len(), 2);
        for c in &d.changes {
            assert_eq!(entries(c), vec![(Side::Head, "/overrides/0")]);
        }
    }

    #[test]
    fn exclude_and_include_removals() {
        let d = run(None, &man(json!({"exclude": ["component=checkbox"]})));
        let c = find(&d, "u-chk-bg");
        assert_eq!(c.change, Change::Removed);
        assert_eq!(entries(c), vec![(Side::Head, "/exclude/0")]);
        let d = run(None, &man(json!({"include": ["component=button"]})));
        let c = find(&d, "u-chk-bg");
        assert_eq!(c.change, Change::Removed);
        assert_eq!(entries(c), vec![(Side::Head, "/include")]);
    }

    #[test]
    fn extension_token_is_added() {
        let t = json!({"name": {"property": "color", "component": "toast"}, "value": "#000", "uuid": "u-new"});
        let d = run(None, &man(json!({"extensions": {"tokens": [t]}})));
        let c = find(&d, "u-new");
        assert_eq!(c.change, Change::Added);
        assert_eq!(entries(c), vec![(Side::Head, "/extensions/tokens/0")]);
    }

    #[test]
    fn added_token_has_a_row_per_field_it_sets() {
        let t = json!({"name": {"property": "color", "component": "toast"}, "value": "#000", "description": "d", "uuid": "u-new"});
        let d = run(None, &man(json!({"extensions": {"tokens": [t]}})));
        let c = find(&d, "u-new");
        let rows: Vec<_> = c
            .fields
            .iter()
            .map(|f| {
                (
                    f.path.as_str(),
                    f.original_value.is_none(),
                    f.new_value.clone(),
                )
            })
            .collect();
        assert!(
            rows.contains(&("value", true, Some(json!("#000")))),
            "{rows:?}"
        );
        assert!(
            rows.contains(&("description", true, Some(json!("d")))),
            "{rows:?}"
        );
        assert!(c.fields.iter().all(|f| f.path != "uuid"));
    }

    #[test]
    fn token_rename_by_uuid() {
        let m = man(
            json!({"overrides": [{"target": "u-btn-fg", "name": {"property": "text-color", "component": "button"}}]}),
        );
        let d = run(None, &m);
        let c = find(&d, "u-btn-fg");
        assert_eq!(c.change, Change::Renamed);
        assert_eq!(entries(c), vec![(Side::Head, "/overrides/0")]);
    }

    #[test]
    fn relationship_add_override_remove() {
        let added = json!({"uuid": "r-new", "scope": {"component": "button", "property": "width"}, "context": "W", "$ref": "t2"});
        let over = json!({"uuid": "r-2", "scope": {"component": "button", "property": "height"}, "context": "B", "$ref": "t9"});
        let d = run(
            None,
            &man(json!({"extensions": {"relationships": [
                added,
                {"op": "override", "uuid": "r-2", "value": over},
                {"op": "remove", "uuid": "r-3"}
            ]}})),
        );
        let a = find(&d, "r-new");
        assert_eq!(a.change, Change::Added);
        assert_eq!(
            entries(a),
            vec![(Side::Head, "/extensions/relationships/0")]
        );
        let o = find(&d, "r-2");
        assert_eq!(o.change, Change::Updated);
        assert_eq!(
            entries(o),
            vec![(Side::Head, "/extensions/relationships/1")]
        );
        let r = find(&d, "r-3");
        assert_eq!(r.change, Change::Removed);
        assert_eq!(
            entries(r),
            vec![(Side::Head, "/extensions/relationships/2")]
        );
        assert_eq!(d.changes.len(), 3);
    }

    #[test]
    fn component_replace_one_entry_several_changes() {
        let comp = json!({"name": "button", "options": {"size": {"type": "enum"}, "isQuiet": {"type": "boolean"}}, "states": ["hover"]});
        let d = run(None, &man(json!({"extensions": {"components": [comp]}})));
        let cs: Vec<_> = d
            .changes
            .iter()
            .filter(|c| c.layer == Layer::Component)
            .collect();
        assert!(cs.len() >= 2, "{cs:#?}");
        for c in cs {
            assert_eq!(c.component.as_deref(), Some("button"));
            assert_eq!(entries(c), vec![(Side::Head, "/extensions/components/0")]);
        }
    }

    #[test]
    fn visual_replace_and_new_component() {
        let d = run(
            None,
            &man(json!({"extensions": {
                "visuals": [{"file": "v.json", "recipe": {"component": "button", "parts": {"a": {}, "b": {}}}}],
                "components": [{"name": "toast", "options": {}}]
            }})),
        );
        let v = d.changes.iter().find(|c| c.layer == Layer::Visual).unwrap();
        assert_eq!(entries(v), vec![(Side::Head, "/extensions/visuals/0")]);
        let c = find(&d, "toast");
        assert_eq!(c.change, Change::Added);
        assert_eq!(entries(c), vec![(Side::Head, "/extensions/components/0")]);
    }

    #[test]
    fn pairwise_manifest_vs_manifest() {
        let a = man(
            json!({"platform": "web", "overrides": [{"target": "u-btn-bg", "value": "#111"}, {"target": "u-btn-fg", "value": "#222"}]}),
        );
        let b = man(
            json!({"platform": "ios", "overrides": [{"target": "u-btn-bg", "value": "#333"}, {"target": "u-btn-fg", "value": "#222"}], "exclude": ["component=checkbox"]}),
        );
        let d = run(Some(&a), &b);
        // btn-fg has the same value on both sides: only a marker differs, so no change.
        assert!(
            d.changes.iter().all(|c| c.id != "u-btn-fg"),
            "{:#?}",
            d.changes
        );
        let bg = find(&d, "u-btn-bg");
        assert_eq!(bg.change, Change::Updated);
        assert_eq!(entries(bg), vec![(Side::Head, "/overrides/0")]);
        let chk = find(&d, "u-chk-bg");
        assert_eq!(chk.change, Change::Removed);
        assert_eq!(entries(chk), vec![(Side::Head, "/exclude/0")]);
    }

    #[test]
    fn dropped_base_exclude_attributes_to_base_side() {
        let a = man(json!({"exclude": ["component=checkbox"]}));
        let b = man(json!({}));
        let d = run(Some(&a), &b);
        let c = find(&d, "u-chk-bg");
        assert_eq!(c.change, Change::Added);
        assert_eq!(entries(c), vec![(Side::Base, "/exclude/0")]);
    }

    #[test]
    fn foundation_only_difference_is_unattributed() {
        let mut f2 = foundation();
        f2.tokens.remove("chk-bg");
        let bg = foundation();
        let d = diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &f2,
                manifest: None,
            },
        );
        assert!(d.changes[0].provenance.is_empty());
    }

    #[test]
    fn snapshot_of_a_graph_borrows_it() {
        let g = foundation();
        assert!(matches!(
            DatasetSnapshot::from_graph(&g).graph,
            std::borrow::Cow::Borrowed(_)
        ));
    }

    #[test]
    fn provenance_absent_from_legacy_serialization() {
        let d = diff_datasets(
            &DatasetSnapshot::from_graph(&foundation()),
            &DatasetSnapshot::from_graph(&applied(&man(
                json!({"overrides": [{"target": "u-btn-bg", "value": "#fff"}]}),
            ))),
        );
        // diff_datasets alone never attributes.
        assert!(!serde_json::to_string(&d).unwrap().contains("provenance"));
    }

    fn run_on(bg: TokenGraph, base: &Value, hg: TokenGraph, head: &Value) -> DatasetDiff {
        let (mut bg, mut hg) = (bg, hg);
        bg.apply_platform_manifest(base).unwrap();
        hg.apply_platform_manifest(head).unwrap();
        diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: Some(base),
            },
            PlatformSide {
                graph: &hg,
                manifest: Some(head),
            },
        )
    }

    #[test]
    fn last_override_wins_and_only_it_is_the_cause() {
        let a = man(json!({"overrides": [{"target": "u-btn-bg", "value": "#111"}]}));
        let b = man(json!({"overrides": [
            {"target": "u-btn-bg", "value": "#111"},
            {"target": "u-btn-bg", "value": "#222"}
        ]}));
        let d = run(Some(&a), &b);
        let c = find(&d, "u-btn-bg");
        assert_eq!(entries(c), vec![(Side::Head, "/overrides/1")]);
    }

    #[test]
    fn dropped_base_override_is_the_cause_on_the_base_side() {
        let a = man(json!({"overrides": [{"target": "u-btn-bg", "value": "#111"}]}));
        let d = run(Some(&a), &man(json!({})));
        let c = find(&d, "u-btn-bg");
        assert_eq!(c.change, Change::Updated);
        assert_eq!(entries(c), vec![(Side::Base, "/overrides/0")]);
    }

    #[test]
    fn foundation_drift_is_not_credited_to_an_unchanged_override() {
        let m = man(json!({"overrides": [{"target": "u-btn-bg", "value": "#fff"}]}));
        let mut drifted = foundation();
        drifted.tokens.get_mut("btn-bg").unwrap().raw["description"] = json!("moved");
        let d = run_on(foundation(), &m, drifted, &m);
        let c = find(&d, "u-btn-bg");
        assert!(c.fields.iter().any(|f| f.path == "description"));
        assert!(c.provenance.is_empty(), "{:?}", c.provenance);
    }

    #[test]
    fn include_names_uses_legacy_key_and_excludes_are_not_credited_to_it() {
        let g = foundation();
        let legacy = |k: &str| {
            crate::naming::extract_legacy_key_in(g.registry(), &g.tokens[k].raw["name"]).unwrap()
        };
        let m = man(json!({
            "includeNames": {"tokens": [legacy("btn-bg"), legacy("btn-fg")]},
            "exclude": ["property=color"]
        }));
        let d = run(None, &m);
        let chk = find(&d, "u-chk-bg");
        assert_eq!(entries(chk), vec![(Side::Head, "/includeNames/tokens")]);
        let fg = find(&d, "u-btn-fg");
        assert_eq!(fg.change, Change::Removed);
        assert_eq!(entries(fg), vec![(Side::Head, "/exclude/0")]);
        assert!(d.changes.iter().all(|c| c.id != "u-btn-bg"));
    }

    #[test]
    fn remove_entry_is_not_credited_for_a_record_that_is_updated() {
        let readd = json!({"uuid": "r-3", "scope": {"component": "button", "property": "height"}, "context": "C", "$ref": "t5"});
        let d = run(
            None,
            &man(json!({"extensions": {"relationships": [
                {"op": "remove", "uuid": "r-3"},
                readd
            ]}})),
        );
        let c = find(&d, "r-3");
        assert_eq!(c.change, Change::Updated);
        assert_eq!(
            entries(c),
            vec![(Side::Head, "/extensions/relationships/1")]
        );
    }

    #[test]
    fn token_without_uuid_is_matched_by_display_name() {
        let mk = || {
            TokenGraph::from_pairs(vec![(
                "legacy-tok".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "color", "component": "badge"}, "value": "#111"}),
            )])
        };
        let m = man(json!({"overrides": [{"target": "legacy-tok", "value": "#222"}]}));
        let mut hg = mk();
        hg.apply_platform_manifest(&m).unwrap();
        let bg = mk();
        let d = diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &hg,
                manifest: Some(&m),
            },
        );
        assert_eq!(d.changes.len(), 1, "{:#?}", d.changes);
        assert_eq!(entries(&d.changes[0]), vec![(Side::Head, "/overrides/0")]);
    }

    fn foundation_with_uuids() -> TokenGraph {
        let mut g = foundation();
        for c in &mut g.components {
            c.raw["uuid"] = json!(format!("c-{}", c.name));
        }
        g
    }

    fn rename_entry(uuid: &str, name: &str) -> Value {
        man(json!({"extensions": {"components": [{"op": "rename", "uuid": uuid, "name": name}]}}))
    }

    #[test]
    fn component_rename_is_one_change_with_its_cascade_rolled_up() {
        let m = rename_entry("c-button", "action-button");
        let mut hg = foundation_with_uuids();
        hg.apply_platform_manifest(&m).unwrap();
        let bg = foundation_with_uuids();
        let d = diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &hg,
                manifest: Some(&m),
            },
        );
        assert_eq!(d.changes.len(), 1, "{:#?}", d.changes);
        let c = &d.changes[0];
        assert_eq!(
            (c.layer, c.kind, c.change),
            (Layer::Component, "component", Change::Renamed)
        );
        assert_eq!(c.id, "c-button");
        assert_eq!(c.name, "action-button");
        assert_eq!(c.before, Some(json!("button")));
        assert_eq!(entries(c), vec![(Side::Head, "/extensions/components/0")]);
        let rolled: HashSet<&str> = c.cascade.iter().map(|r| r.id.as_str()).collect();
        for id in ["u-btn-bg", "u-btn-fg", "r-1", "r-2", "r-3"] {
            assert!(rolled.contains(id), "{id} in {:?}", c.cascade);
        }
        assert!(c.cascade.iter().any(|r| r.layer == Layer::Visual));
        // The checkbox rows are untouched.
        assert!(!rolled.contains("u-chk-bg"));
    }

    #[test]
    fn component_rename_with_a_real_change_keeps_that_change_as_its_own_row() {
        let m = man(
            json!({"overrides": [{"target": "u-btn-bg", "value": "#fff"}],
            "extensions": {"components": [{"op": "rename", "uuid": "c-button", "name": "action-button"}]}}),
        );
        let mut hg = foundation_with_uuids();
        hg.apply_platform_manifest(&m).unwrap();
        let bg = foundation_with_uuids();
        let d = diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &hg,
                manifest: Some(&m),
            },
        );
        let bgc = find(&d, "u-btn-bg");
        assert_eq!(entries(bgc), vec![(Side::Head, "/overrides/0")]);
        assert!(bgc.fields.iter().any(|f| f.path == "value"));
        let r = find(&d, "c-button");
        assert!(r.cascade.iter().all(|x| x.id != "u-btn-bg"));
        assert!(r.cascade.iter().any(|x| x.id == "u-btn-fg"));
    }

    #[test]
    fn component_pairs_by_uuid_not_by_name() {
        // Same name, different uuid: not a rename, a remove plus an add.
        let (mut bg, mut hg) = (foundation_with_uuids(), foundation_with_uuids());
        hg.components[0].raw["uuid"] = json!("c-other");
        let _ = &mut bg;
        let d = diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &hg,
                manifest: None,
            },
        );
        assert!(d.changes.iter().all(|c| c.change != Change::Renamed));
    }

    fn mode_set_graph(name: &str, uuid: &str) -> TokenGraph {
        let mut g = TokenGraph::default();
        let doc = json!({"name": name, "uuid": uuid, "default": "light",
            "modes": [{"name": "light", "uuid": "m-l"}, {"name": "dark", "uuid": "m-d"}]});
        g.mode_sets.push(crate::graph::ModeSetRecord {
            file: PathBuf::from("m.json"),
            name: name.into(),
            modes: vec!["light".into(), "dark".into()],
            default_mode: "light".into(),
        });
        g.identity.record_mode_set(doc.as_object().unwrap());
        g
    }

    fn mode_diff(m: Option<&Value>, head: TokenGraph) -> DatasetDiff {
        let bg = mode_set_graph("colorScheme", "ms-1");
        diff_platform(
            PlatformSide {
                graph: &bg,
                manifest: None,
            },
            PlatformSide {
                graph: &head,
                manifest: m,
            },
        )
    }

    #[test]
    fn mode_set_rename_is_reported_once_and_attributed() {
        let m = man(
            json!({"extensions": {"modeSets": [{"op": "rename", "uuid": "ms-1", "name": "theme"}]}}),
        );
        let d = mode_diff(Some(&m), mode_set_graph("theme", "ms-1"));
        assert_eq!(d.changes.len(), 1, "{:#?}", d.changes);
        let c = &d.changes[0];
        assert_eq!(
            (c.layer, c.kind, c.change),
            (Layer::ModeSet, "mode-set", Change::Renamed)
        );
        assert_eq!((c.id.as_str(), c.name.as_str()), ("ms-1", "theme"));
        assert_eq!(c.before, Some(json!("colorScheme")));
        assert_eq!(entries(c), vec![(Side::Head, "/extensions/modeSets/0")]);
        assert_eq!(serde_json::to_value(c).unwrap()["layer"], "mode-set");
    }

    #[test]
    fn mode_set_with_other_uuid_is_removed_and_added() {
        let d = mode_diff(None, mode_set_graph("theme", "ms-2"));
        let got: Vec<_> = d.changes.iter().map(|c| c.change).collect();
        assert_eq!(got.len(), 2, "{got:?}");
        assert!(got.contains(&Change::Added) && got.contains(&Change::Removed));
    }

    #[test]
    fn mode_set_same_name_new_mode_is_updated() {
        let mut head = mode_set_graph("colorScheme", "ms-1");
        head.mode_sets[0].modes.push("darker".into());
        let d = mode_diff(None, head);
        assert_eq!(d.changes.len(), 1);
        assert_eq!(d.changes[0].change, Change::Updated);
    }
}
