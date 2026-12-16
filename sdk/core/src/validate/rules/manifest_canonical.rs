// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The canonical-form checks of a platform manifest (`spec/manifest.md#canonical-form`).
//!
//! Each runs on the **foundation** graph (no manifest applied) plus the merged manifest
//! document (`load_configured_manifest`), so it sees the foundation as it was before the
//! manifest changed it:
//!
//! * `MANIFEST-008`: a manifest-owned token or relationship whose `uuid` already exists in the
//!   foundation. Error.
//! * `MANIFEST-010`: an `overrides[]` entry that sets what the foundation already has, or a
//!   component `op: rename` to the name the component has. Warning.
//! * `MANIFEST-011`: an `overrides[]` entry, or a component rename, whose `basis` no longer
//!   matches the foundation. Warning.
//! * `MANIFEST-012`: two entries for one target (a token, a relationship uuid, a component by
//!   uuid or name) in one manifest. Warning, an error from spec 1.0.0.
//! * `MANIFEST-013`: a rename the manifest cannot apply: an `overrides[]` rename (`name`) that
//!   targets more than one token or takes a name another token has, or a component `op: rename`
//!   whose uuid no foundation component holds or whose new name another component has. Error.
//! * `MANIFEST-014`: a token the manifest owns (or a rename) that carries a mode value outside
//!   its mode set, or a `modeSetRestrictions` entry that allows one. Warning.
//! * `MANIFEST-009`: a registry term whose id another manifest (a peer the host supplied through
//!   `TokenGraph::with_peer_manifests`) also owns. Error when the records differ, info when they
//!   are equal. Silent when no peer is given, so `validate` alone never reports it.
//! * `MANIFEST-015`: a manifest registry term skipped under first-record-wins, because the
//!   foundation or an earlier term of the manifest holds its id or an alias. Warning.
//! * `MANIFEST-017`: an `extensions/fields` entry whose `serialization.position` a foundation field
//!   (one the manifest does not replace) already holds: error. A position another manifest field
//!   holds: warning, as the order between them is defined (manifest order) but easy to get wrong.
//! * `MANIFEST-016`: an `extensions/components`, `mode-sets` or `fields` entry that replaces a
//!   foundation record by name without `op: replace`. Warning, an error from spec 1.0.0. Also a
//!   warning: `op: replace` on a name the foundation does not have (skipped when the foundation
//!   holds no record of that category, as a host that loaded none cannot tell), or an entry that matches a
//!   foundation record by `uuid` under another name (a rename, not supported yet).

use std::collections::HashSet;
use std::path::PathBuf;

use serde_json::Value;

use crate::graph::TokenGraph;
use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

fn diag(
    rule: &str,
    severity: Severity,
    path: String,
    target: Option<&str>,
    message: String,
) -> Diagnostic {
    Diagnostic {
        file: PathBuf::from("manifest.json"),
        token: target.map(str::to_string),
        rule_id: Some(rule.to_string()),
        severity,
        message,
        instance_path: Some(path),
        schema_path: None,
    }
}

/// `Error` once the manifest's `specVersion` is 1.0.0 or later (a pre-release such as
/// `1.0.0-draft` is earlier), else `Warning`.
fn severity_from_1_0(manifest: &Value) -> Severity {
    let released = manifest
        .get("specVersion")
        .and_then(Value::as_str)
        .and_then(|v| semver::Version::parse(v).ok())
        .is_some_and(|v| v >= semver::Version::new(1, 0, 0));
    if released {
        Severity::Error
    } else {
        Severity::Warning
    }
}

fn entries<'a>(manifest: &'a Value, pointer: &str) -> &'a [Value] {
    manifest
        .pointer(pointer)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

/// What an override sets on its target: the literal `value`, or the `$ref`.
fn set_by(entry: &Value) -> Option<(&'static str, &Value)> {
    entry
        .get("value")
        .map(|v| ("value", v))
        .or_else(|| entry.get("$ref").map(|v| ("$ref", v)))
}

/// The `extensions/components` entries that are `op: rename`, with their index in the merged array.
fn component_renames(manifest: &Value) -> impl Iterator<Item = (usize, &Value)> {
    entries(manifest, "/extensions/components")
        .iter()
        .enumerate()
        .filter(|(_, e)| e.get("op").and_then(Value::as_str) == Some("rename"))
}

/// The `extensions/modeSets` entries that are `op: rename`, with their index in the merged array.
fn mode_set_renames(manifest: &Value) -> impl Iterator<Item = (usize, &Value)> {
    entries(manifest, "/extensions/modeSets")
        .iter()
        .enumerate()
        .filter(|(_, e)| e.get("op").and_then(Value::as_str) == Some("rename"))
}

/// Whether a foundation record is the deprecated stub a demotion to this manifest's platform
/// leaves (`spec/artifact-moves.md#demotion`): it is deprecated, and it names the platform.
/// A token names it in a `lifecycle.moves` entry (`direction: demote`, `from` the foundation,
/// `to` this platform); a relationship has no `moves`, so its `deprecatedComment` names the
/// platform in backticks. The stub's notice window is not checked here.
fn is_demotion_stub(record: &Value, manifest: &Value, has_moves: bool) -> bool {
    let Some(platform) = manifest.get("platform").and_then(Value::as_str) else {
        return false;
    };
    let lc = record.get("lifecycle");
    let deprecated = lc
        .and_then(|l| l.get("deprecatedIn"))
        .and_then(Value::as_str)
        .is_some_and(|s| !s.is_empty());
    if !deprecated {
        return false;
    }
    if has_moves {
        lc.and_then(|l| l.get("moves"))
            .and_then(Value::as_array)
            .is_some_and(|moves| {
                moves.iter().any(|m| {
                    m.get("direction").and_then(Value::as_str) == Some("demote")
                        && m.pointer("/from/foundation") == Some(&Value::Bool(true))
                        && m.pointer("/to/platform").and_then(Value::as_str) == Some(platform)
                })
            })
    } else {
        lc.and_then(|l| l.get("deprecatedComment"))
            .and_then(Value::as_str)
            .is_some_and(|c| c.contains(&format!("`{platform}`")))
    }
}

pub struct Rule008;

impl ValidationRule for Rule008 {
    fn id(&self) -> &'static str {
        "MANIFEST-008"
    }

    fn name(&self) -> &'static str {
        "manifest-owned-record-id-is-new"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let mut out = Vec::new();
        for (i, token) in entries(manifest, "/extensions/tokens").iter().enumerate() {
            let Some(uuid) = token.get("uuid").and_then(Value::as_str) else {
                continue;
            };
            if let Some(existing) = ctx.graph.token_by_uuid(uuid) {
                if is_demotion_stub(&existing.raw, manifest, true) {
                    continue;
                }
                out.push(diag(
                    self.id(),
                    Severity::Error,
                    format!("/extensions/tokens/{i}/uuid"),
                    Some(uuid),
                    format!(
                        "manifest token uuid {uuid} already exists in the foundation (token '{}'); \
                         the foundation record wins and this one is ignored. To change it, write an \
                         overrides[] entry",
                        existing.name
                    ),
                ));
            }
        }
        for (i, rel) in entries(manifest, "/extensions/relationships")
            .iter()
            .enumerate()
        {
            if rel.get("op").is_some() {
                continue;
            }
            let Some(uuid) = rel.get("uuid").and_then(Value::as_str) else {
                continue;
            };
            if ctx.graph.relationships.iter().any(|r| {
                r.uuid.as_deref() == Some(uuid) && !is_demotion_stub(&r.raw, manifest, false)
            }) {
                out.push(diag(
                    self.id(),
                    Severity::Error,
                    format!("/extensions/relationships/{i}/uuid"),
                    Some(uuid),
                    format!(
                        "manifest relationship uuid {uuid} already exists in the foundation; the \
                         record is added as a second one with the same uuid. To change the \
                         foundation record, write an `op: override` entry"
                    ),
                ));
            }
        }
        out
    }
}

/// The query keys an `overrides[]` target may use, built once per run of the override checks.
/// Only a query target (one containing `=`) reads them, so a manifest without one skips the scan.
fn override_query_keys(graph: &TokenGraph, manifest: &Value) -> HashSet<String> {
    let queries = entries(manifest, "/overrides").iter().any(|e| {
        e.get("target")
            .and_then(Value::as_str)
            .is_some_and(|t| t.contains('='))
    });
    if queries {
        crate::query::manifest_query_keys(graph)
    } else {
        HashSet::new()
    }
}

pub struct Rule010;

impl ValidationRule for Rule010 {
    fn id(&self) -> &'static str {
        "MANIFEST-010"
    }

    fn name(&self) -> &'static str {
        "manifest-override-is-not-redundant"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        self.check(
            ctx.graph,
            manifest,
            &override_query_keys(ctx.graph, manifest),
        )
    }
}

impl Rule010 {
    fn check(
        &self,
        graph: &TokenGraph,
        manifest: &Value,
        keys: &HashSet<String>,
    ) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for (i, entry) in entries(manifest, "/overrides").iter().enumerate() {
            let Some(target) = entry.get("target").and_then(Value::as_str) else {
                continue;
            };
            // Everything the entry sets: the value or `$ref`, and a rename. It is redundant only
            // when the foundation has all of it already.
            let sets: Vec<(&str, &Value)> = set_by(entry)
                .into_iter()
                .chain(entry.get("name").map(|n| ("name", n)))
                .collect();
            if sets.is_empty() {
                continue;
            }
            let field = sets
                .iter()
                .map(|(f, _)| *f)
                .collect::<Vec<_>>()
                .join(" and ");
            let Ok(records) = graph.manifest_override_records_with(target, keys) else {
                continue;
            };
            if !records.is_empty()
                && records
                    .iter()
                    .all(|r| sets.iter().all(|(f, v)| r.raw.get(*f) == Some(*v)))
            {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/overrides/{i}"),
                    Some(target),
                    format!(
                        "overrides[{i}] for target '{target}' sets the {field} the foundation \
                         already has; the entry is redundant"
                    ),
                ));
            }
        }
        for (i, entry) in component_renames(manifest) {
            let (Some(uuid), Some(name)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("name").and_then(Value::as_str),
            ) else {
                continue;
            };
            if graph
                .component_by_uuid(uuid)
                .is_some_and(|c| c.name == name)
            {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/extensions/components/{i}"),
                    Some(uuid),
                    format!(
                        "extensions.components[{i}] renames component {uuid} to '{name}', the name \
                         the foundation already has; the entry is redundant"
                    ),
                ));
            }
        }
        for (i, entry) in mode_set_renames(manifest) {
            let (Some(uuid), Some(name)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("name").and_then(Value::as_str),
            ) else {
                continue;
            };
            if graph.mode_set_by_uuid(uuid).is_some_and(|m| m.name == name) {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/extensions/modeSets/{i}"),
                    Some(uuid),
                    format!(
                        "extensions.modeSets[{i}] renames mode set {uuid} to '{name}', the name \
                         the foundation already has; the entry is redundant"
                    ),
                ));
            }
        }
        out
    }
}

pub struct Rule011;

/// The first field of `basis` that no longer matches `record`.
fn stale_basis_field(basis: &Value, raw: &Value) -> Option<String> {
    let basis = basis.as_object()?;
    for (key, expected) in basis {
        let actual = raw.get(key);
        let matches = match (key.as_str(), expected, actual) {
            // A name basis may list only the fields that changed.
            ("name", Value::Object(want), Some(Value::Object(have))) => {
                want.iter().all(|(k, v)| have.get(k) == Some(v))
            }
            _ => actual == Some(expected),
        };
        if !matches {
            return Some(key.clone());
        }
    }
    None
}

impl ValidationRule for Rule011 {
    fn id(&self) -> &'static str {
        "MANIFEST-011"
    }

    fn name(&self) -> &'static str {
        "manifest-basis-matches-foundation"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        self.check(
            ctx.graph,
            manifest,
            &override_query_keys(ctx.graph, manifest),
        )
    }
}

impl Rule011 {
    fn check(
        &self,
        graph: &TokenGraph,
        manifest: &Value,
        keys: &HashSet<String>,
    ) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for (i, entry) in entries(manifest, "/overrides").iter().enumerate() {
            let (Some(target), Some(basis)) = (
                entry.get("target").and_then(Value::as_str),
                entry.get("basis"),
            ) else {
                continue;
            };
            let Ok(records) = graph.manifest_override_records_with(target, keys) else {
                continue;
            };
            if let Some(field) = records
                .iter()
                .find_map(|r| stale_basis_field(basis, &r.raw))
            {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/overrides/{i}/basis/{field}"),
                    Some(target),
                    format!(
                        "overrides[{i}] for target '{target}' was decided against a foundation \
                         {field} that has since changed (drift); review the entry against the \
                         pinned foundation and update its basis"
                    ),
                ));
            }
        }
        for (i, entry) in component_renames(manifest) {
            let (Some(uuid), Some(basis)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("basis"),
            ) else {
                continue;
            };
            let Some(component) = graph.component_by_uuid(uuid) else {
                continue;
            };
            if let Some(field) = stale_basis_field(basis, &component.raw) {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/extensions/components/{i}/basis/{field}"),
                    Some(uuid),
                    format!(
                        "extensions.components[{i}] for component {uuid} was decided against a \
                         foundation {field} that has since changed (drift); review the entry \
                         against the pinned foundation and update its basis"
                    ),
                ));
            }
        }
        for (i, entry) in mode_set_renames(manifest) {
            let (Some(uuid), Some(basis)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("basis"),
            ) else {
                continue;
            };
            let Some(set) = graph.mode_set_by_uuid(uuid) else {
                continue;
            };
            let raw = serde_json::json!({ "name": set.name });
            if let Some(field) = stale_basis_field(basis, &raw) {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/extensions/modeSets/{i}/basis/{field}"),
                    Some(uuid),
                    format!(
                        "extensions.modeSets[{i}] for mode set {uuid} was decided against a \
                         foundation {field} that has since changed (drift); review the entry \
                         against the pinned foundation and update its basis"
                    ),
                ));
            }
        }
        out
    }
}

pub struct Rule012;

impl ValidationRule for Rule012 {
    fn id(&self) -> &'static str {
        "MANIFEST-012"
    }

    fn name(&self) -> &'static str {
        "manifest-one-entry-per-target"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        self.check(
            ctx.graph,
            manifest,
            &override_query_keys(ctx.graph, manifest),
        )
    }
}

impl Rule012 {
    fn check(
        &self,
        graph: &TokenGraph,
        manifest: &Value,
        known: &HashSet<String>,
    ) -> Vec<Diagnostic> {
        let severity = severity_from_1_0(manifest);
        let mut out = Vec::new();

        // Token overrides: the same record, however each entry names it (uuid, legacy name).
        let overrides = entries(manifest, "/overrides");
        let identity = |entry: &Value| -> Option<(String, Vec<String>)> {
            let target = entry.get("target")?.as_str()?;
            let keys = graph
                .manifest_override_records_with(target, known)
                .map(|rs| rs.iter().map(|r| r.name.clone()).collect())
                .unwrap_or_default();
            Some((target.to_string(), keys))
        };
        let ids: Vec<Option<(String, Vec<String>)>> = overrides.iter().map(identity).collect();
        for j in 1..ids.len() {
            let Some((target, keys)) = &ids[j] else {
                continue;
            };
            // The same target string, or the same single record: a broad query with a specific
            // exception inside it is two decisions, not a duplicate.
            let first = ids[..j].iter().position(|prev| {
                prev.as_ref().is_some_and(|(t, ks)| {
                    t == target || (ks.len() == 1 && keys.len() == 1 && ks == keys)
                })
            });
            if let Some(i) = first {
                out.push(diag(
                    self.id(),
                    severity,
                    format!("/overrides/{j}"),
                    Some(target),
                    format!(
                        "overrides[{j}] and overrides[{i}] both change '{target}'; a manifest \
                         states an end state, so keep one entry per target"
                    ),
                ));
            }
        }

        // Relationship override/remove ops: one per uuid.
        let mut seen: Vec<(&str, usize)> = Vec::new();
        for (j, rel) in entries(manifest, "/extensions/relationships")
            .iter()
            .enumerate()
        {
            if !matches!(
                rel.get("op").and_then(Value::as_str),
                Some("override" | "remove")
            ) {
                continue;
            }
            let Some(uuid) = rel.get("uuid").and_then(Value::as_str) else {
                continue;
            };
            if let Some((_, i)) = seen.iter().find(|(u, _)| *u == uuid) {
                out.push(diag(
                    self.id(),
                    severity,
                    format!("/extensions/relationships/{j}"),
                    Some(uuid),
                    format!(
                        "relationship entries {j} and {i} both change uuid {uuid}; keep one \
                         entry per target"
                    ),
                ));
            } else {
                seen.push((uuid, j));
            }
        }

        // Component entries: one per record. A record is named by its uuid (a rename's own, or
        // the uuid the foundation holds under the name a replace carries), else by its name, so
        // a rename plus a replace of the same component, or two entries of one name, are caught.
        let mut seen: Vec<(String, usize)> = Vec::new();
        for (j, entry) in entries(manifest, "/extensions/components")
            .iter()
            .enumerate()
        {
            let renames = entry.get("op").and_then(Value::as_str) == Some("rename");
            let name = entry.get("name").and_then(Value::as_str);
            let by_name = || {
                name.and_then(|n| graph.components.iter().find(|c| c.name == n))
                    .and_then(|c| c.raw.get("uuid"))
                    .and_then(Value::as_str)
            };
            let uuid = if renames {
                entry.get("uuid").and_then(Value::as_str)
            } else {
                by_name().or_else(|| entry.get("uuid").and_then(Value::as_str))
            };
            let Some(id) = uuid
                .map(|u| format!("uuid {u}"))
                .or_else(|| name.map(|n| format!("name {n}")))
            else {
                continue;
            };
            if let Some((_, i)) = seen.iter().find(|(k, _)| *k == id) {
                out.push(diag(
                    self.id(),
                    severity,
                    format!("/extensions/components/{j}"),
                    uuid.or(name),
                    format!(
                        "extensions.components[{j}] and extensions.components[{i}] both target \
                         the component with {id}; keep one entry per component"
                    ),
                ));
            } else {
                seen.push((id, j));
            }
        }

        // Mode-set entries that name one set twice: a rename plus a whole-set `replace`, or two
        // of either. addMode, removeMode and setDefault edit a set and may sit beside a rename.
        let mut seen: Vec<(String, usize)> = Vec::new();
        for (j, entry) in entries(manifest, "/extensions/modeSets").iter().enumerate() {
            let op = entry.get("op").and_then(Value::as_str);
            if !matches!(op, Some("rename" | "replace")) {
                continue;
            }
            let name = entry.get("name").and_then(Value::as_str);
            let uuid = if op == Some("rename") {
                entry.get("uuid").and_then(Value::as_str)
            } else {
                name.and_then(|n| graph.identity.mode_set_uuid(n))
                    .or_else(|| entry.get("uuid").and_then(Value::as_str))
            };
            let Some(id) = uuid
                .map(|u| format!("uuid {u}"))
                .or_else(|| name.map(|n| format!("name {n}")))
            else {
                continue;
            };
            if let Some((_, i)) = seen.iter().find(|(k, _)| *k == id) {
                out.push(diag(
                    self.id(),
                    severity,
                    format!("/extensions/modeSets/{j}"),
                    uuid.or(name),
                    format!(
                        "extensions.modeSets[{j}] and extensions.modeSets[{i}] both target \
                         the mode set with {id}; keep one entry per mode set"
                    ),
                ));
            } else {
                seen.push((id, j));
            }
        }
        out
    }
}

pub struct Rule013;

impl ValidationRule for Rule013 {
    fn id(&self) -> &'static str {
        "MANIFEST-013"
    }

    fn name(&self) -> &'static str {
        "manifest-rename-is-applicable"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let renames = entries(manifest, "/overrides")
            .iter()
            .any(|e| e.get("name").is_some())
            || component_renames(manifest).next().is_some()
            || mode_set_renames(manifest).next().is_some();
        if !renames {
            return vec![];
        }
        // The apply step is the one place a rename is resolved, so ask it.
        let Err(e) = ctx.graph.clone().apply_platform_manifest(manifest) else {
            return vec![];
        };
        let message = e.to_string();
        if !message.contains("MANIFEST-013") {
            return vec![];
        }
        // The message names the entry it failed on: `overrides[i]` or `extensions.components[i]`.
        let entry_index = |marker: &str| {
            message
                .split(marker)
                .nth(1)
                .and_then(|r| r.split(']').next())
                .and_then(|i| i.parse::<usize>().ok())
        };
        let (path, target) = if let Some(i) = entry_index("extensions.modeSets[") {
            let target = entries(manifest, "/extensions/modeSets")
                .get(i)
                .and_then(|e| e.get("uuid"))
                .and_then(Value::as_str);
            (format!("/extensions/modeSets/{i}/name"), target)
        } else if let Some(i) = entry_index("extensions.components[") {
            let target = entries(manifest, "/extensions/components")
                .get(i)
                .and_then(|e| e.get("uuid"))
                .and_then(Value::as_str);
            (format!("/extensions/components/{i}/name"), target)
        } else if let Some(i) = entry_index("overrides[") {
            let target = entries(manifest, "/overrides")
                .get(i)
                .and_then(|e| e.get("target"))
                .and_then(Value::as_str);
            (format!("/overrides/{i}/name"), target)
        } else if message.contains("modeSetRestrictions") {
            ("/modeSetRestrictions".into(), None)
        } else {
            ("/overrides".into(), None)
        };
        vec![diag(self.id(), Severity::Error, path, target, message)]
    }
}

pub struct Rule014;

/// The mode values a manifest names that are not in the mode set they name, judged against the
/// graph **after** the manifest's own mode-set edits (`addMode`, `removeMode`, `setDefault`, a
/// whole-set replace), so file order and op order do not matter.
///
/// A value is carried by a name object: an `extensions/tokens` token's `name`, or an `overrides[]`
/// rename's `name`, under a key that is a mode set (`"interfaceLevel": "nope"`). A
/// `modeSetRestrictions` `allowed` list names modes too.
pub fn mode_value_diagnostics(applied: &TokenGraph, manifest: &Value) -> Vec<Diagnostic> {
    let mut out = Vec::new();
    // The graph keeps a same-named inline and catalog mode set side by side; the first one is the
    // set `find` (cascade, restrictions) sees, so a name is judged once.
    let mut seen = std::collections::HashSet::new();
    let sets: Vec<&crate::graph::ModeSetRecord> = applied
        .mode_sets
        .iter()
        .filter(|s| seen.insert(s.name.as_str()))
        .collect();
    let mut check_name = |name: &Value, path: String, target: Option<&str>| {
        let Some(obj) = name.as_object() else {
            return;
        };
        for set in &sets {
            let Some(mode) = obj.get(&set.name).and_then(Value::as_str) else {
                continue;
            };
            if !set.modes.iter().any(|m| m == mode) {
                out.push(diag(
                    "MANIFEST-014",
                    Severity::Warning,
                    format!("{path}/{}", set.name),
                    target,
                    format!(
                        "{path} sets {} to '{mode}', which is not a mode of that set (modes: \
                         {}); no resolution context of the set selects it, so the value never \
                         applies. Fix the spelling or add the mode with `addMode`",
                        set.name,
                        set.modes.join(", ")
                    ),
                ));
            }
        }
    };
    for (i, token) in entries(manifest, "/extensions/tokens").iter().enumerate() {
        if let Some(name) = token.get("name") {
            let target = token.get("uuid").and_then(Value::as_str);
            check_name(name, format!("/extensions/tokens/{i}/name"), target);
        }
    }
    for (i, entry) in entries(manifest, "/overrides").iter().enumerate() {
        if let Some(name) = entry.get("name") {
            let target = entry.get("target").and_then(Value::as_str);
            check_name(name, format!("/overrides/{i}/name"), target);
        }
    }
    if let Some(restrictions) = manifest
        .get("modeSetRestrictions")
        .and_then(Value::as_object)
    {
        for (set_name, restriction) in restrictions {
            let Some(set) = applied.mode_sets.iter().find(|s| &s.name == set_name) else {
                continue;
            };
            let allowed = restriction.get("allowed").and_then(Value::as_array);
            for (j, mode) in allowed.into_iter().flatten().enumerate() {
                let Some(mode) = mode.as_str() else { continue };
                if !set.modes.iter().any(|m| m == mode) {
                    out.push(diag(
                        "MANIFEST-014",
                        Severity::Warning,
                        format!("/modeSetRestrictions/{set_name}/allowed/{j}"),
                        Some(set_name),
                        format!(
                            "modeSetRestrictions['{set_name}'].allowed lists '{mode}', which is \
                             not a mode of that set (modes: {})",
                            set.modes.join(", ")
                        ),
                    ));
                }
            }
        }
    }
    out
}

/// True when the manifest names a mode value anywhere `mode_value_diagnostics` looks.
fn names_modes(manifest: &Value) -> bool {
    manifest.get("modeSetRestrictions").is_some()
        || entries(manifest, "/extensions/tokens")
            .iter()
            .any(|t| t.get("name").is_some())
        || entries(manifest, "/overrides")
            .iter()
            .any(|e| e.get("name").is_some())
}

impl ValidationRule for Rule014 {
    fn id(&self) -> &'static str {
        "MANIFEST-014"
    }

    fn name(&self) -> &'static str {
        "manifest-mode-value-is-in-set"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        if !names_modes(manifest) {
            return vec![];
        }
        // The mode sets the manifest leaves are the ones its values must belong to. A manifest
        // that does not apply is reported by its own check.
        let mut applied = ctx.graph.clone();
        if applied.apply_platform_manifest(manifest).is_err() {
            return vec![];
        }
        mode_value_diagnostics(&applied, manifest)
    }
}

/// The registry terms a merged manifest document adds, by registry name.
fn registry_terms(manifest: &Value) -> impl Iterator<Item = (&String, &[Value])> {
    manifest
        .pointer("/extensions/registry")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(name, terms)| (name, terms.as_array().map_or(&[][..], Vec::as_slice)))
}

pub struct Rule009;

impl ValidationRule for Rule009 {
    fn id(&self) -> &'static str {
        "MANIFEST-009"
    }

    fn name(&self) -> &'static str {
        "manifest-registry-term-agrees-with-peers"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let registry = ctx.graph.registry();
        let mut out = Vec::new();
        for (peer_index, peer) in ctx.graph.peer_manifests().iter().enumerate() {
            let label = peer
                .get("platform")
                .and_then(Value::as_str)
                .map_or_else(|| format!("peer manifest {peer_index}"), str::to_string);
            for (name, terms) in registry_terms(manifest) {
                let Some(canon) = registry.canonical_registry_name(name) else {
                    continue;
                };
                for (i, term) in terms.iter().enumerate() {
                    let Some(id) = term.get("id").and_then(Value::as_str) else {
                        continue;
                    };
                    let theirs = registry_terms(peer)
                        .filter(|(n, _)| {
                            registry.canonical_registry_name(n).as_deref() == Some(&canon)
                        })
                        .flat_map(|(_, t)| t.iter())
                        .find(|t| t.get("id").and_then(Value::as_str) == Some(id));
                    let Some(theirs) = theirs else {
                        continue;
                    };
                    let path = format!("/extensions/registry/{name}/{i}");
                    if theirs == term {
                        out.push(diag(
                            self.id(),
                            Severity::Info,
                            path,
                            Some(id),
                            format!(
                                "registry term '{id}' in {name} is also owned, with the same content, by {label}: a candidate to share"
                            ),
                        ));
                    } else {
                        out.push(diag(
                            self.id(),
                            Severity::Error,
                            path,
                            Some(id),
                            format!(
                                "registry term '{id}' in {name} is also owned by {label} with different content; a move or promote cannot choose between them"
                            ),
                        ));
                    }
                }
            }
        }
        out.extend(self.record_conflicts(manifest, ctx.graph.peer_manifests()));
        out
    }
}

impl Rule009 {
    /// A token or relationship `uuid` that another manifest also owns: info when the records are
    /// the same, an error when they differ (a move or promote cannot choose between them).
    fn record_conflicts(&self, manifest: &Value, peers: &[Value]) -> Vec<Diagnostic> {
        let note_free = |v: &Value| {
            let mut v = v.clone();
            if let Some(o) = v.as_object_mut() {
                for k in ["reason", "basis"] {
                    o.shift_remove(k);
                }
            }
            v
        };
        let mut out = Vec::new();
        for (peer_index, peer) in peers.iter().enumerate() {
            let label = peer
                .get("platform")
                .and_then(Value::as_str)
                .map_or_else(|| format!("peer manifest {peer_index}"), str::to_string);
            for (kind, key) in [("token", "tokens"), ("relationship", "relationships")] {
                let pointer = format!("/extensions/{key}");
                for (i, rec) in entries(manifest, &pointer).iter().enumerate() {
                    if rec.get("op").is_some() {
                        continue;
                    }
                    let Some(uuid) = rec.get("uuid").and_then(Value::as_str) else {
                        continue;
                    };
                    let Some(theirs) = entries(peer, &pointer).iter().find(|t| {
                        t.get("op").is_none() && t.get("uuid").and_then(Value::as_str) == Some(uuid)
                    }) else {
                        continue;
                    };
                    let path = format!("{pointer}/{i}");
                    if note_free(theirs) == note_free(rec) {
                        out.push(diag(
                            self.id(),
                            Severity::Info,
                            path,
                            Some(uuid),
                            format!(
                                "{kind} {uuid} is also owned, with the same content, by {label}: a candidate to promote"
                            ),
                        ));
                    } else {
                        out.push(diag(
                            self.id(),
                            Severity::Error,
                            path,
                            Some(uuid),
                            format!(
                                "{kind} {uuid} is also owned by {label} with different content; a move or promote cannot choose between them"
                            ),
                        ));
                    }
                }
            }
        }
        out
    }
}

pub struct Rule015;

impl ValidationRule for Rule015 {
    fn id(&self) -> &'static str {
        "MANIFEST-015"
    }

    fn name(&self) -> &'static str {
        "manifest-registry-term-is-not-skipped"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        use crate::registry::TermHolder;
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let mut merged = None;
        let mut out = Vec::new();
        for (name, terms) in registry_terms(manifest) {
            let base = merged
                .as_ref()
                .unwrap_or_else(|| ctx.graph.foundation_registry());
            // An unknown or rejected registry is a load error, reported by the loader.
            let Ok((next, skips)) = base.with_extra_terms_reporting(name, terms) else {
                return out;
            };
            for skip in skips {
                let by = match skip.held_by {
                    TermHolder::Foundation => "the foundation registry",
                    TermHolder::EarlierTerm => "an earlier term of this manifest",
                };
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    format!("/extensions/registry/{name}/{}", skip.index),
                    Some(&skip.id),
                    format!(
                        "registry term '{}' in {name} is skipped whole: '{}' is already held by {by}, and the first record wins",
                        skip.id, skip.name
                    ),
                ));
            }
            merged = Some(next);
        }
        out
    }
}

pub struct Rule016;

impl ValidationRule for Rule016 {
    fn id(&self) -> &'static str {
        "MANIFEST-016"
    }

    fn name(&self) -> &'static str {
        "manifest-replace-is-explicit"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let g = ctx.graph;
        let severity = severity_from_1_0(manifest);
        let mut out = Vec::new();
        // Per category: the manifest key, the foundation's record names, and a name -> uuid lookup.
        type Uuid<'a> = Box<dyn Fn(&str) -> Option<String> + 'a>;
        let categories: [(&str, Vec<String>, Uuid<'_>); 3] = [
            (
                "components",
                g.components.iter().map(|c| c.name.clone()).collect(),
                Box::new(|n| {
                    g.components
                        .iter()
                        .find(|c| c.name == n)
                        .and_then(|c| c.raw.get("uuid"))
                        .and_then(Value::as_str)
                        .map(str::to_string)
                }),
            ),
            (
                "modeSets",
                g.mode_sets.iter().map(|m| m.name.clone()).collect(),
                Box::new(|n| g.identity.mode_set_uuid(n).map(str::to_string)),
            ),
            (
                "fields",
                g.fields.iter().map(|f| f.name.clone()).collect(),
                Box::new(|n| g.identity.field_uuid(n).map(str::to_string)),
            ),
        ];
        for (category, names, uuid_of) in &categories {
            for (i, entry) in entries(manifest, &format!("/extensions/{category}"))
                .iter()
                .enumerate()
            {
                let op = entry.get("op").and_then(Value::as_str);
                // A component rename is its own entry (MANIFEST-013), not a replace.
                if *category == "components" && op == Some("rename") {
                    continue;
                }
                // A mode-set op other than `replace` edits an existing set.
                if *category == "modeSets" && entry.get("op").is_some() && op != Some("replace") {
                    continue;
                }
                let Some(name) = entry.get("name").and_then(Value::as_str) else {
                    continue;
                };
                let path = format!("/extensions/{category}/{i}");
                let explicit = op == Some("replace");
                // A name a rename of this manifest vacates is free: an entry using it adds a
                // new component (MANIFEST-012 reports the pairing).
                let renamed = |(_, r): (usize, &Value)| {
                    r.get("uuid")
                        .and_then(Value::as_str)
                        .is_some_and(|u| uuid_of(name).as_deref() == Some(u))
                };
                let vacated = match *category {
                    "components" => component_renames(manifest).any(renamed),
                    "modeSets" => mode_set_renames(manifest).any(renamed),
                    _ => false,
                };
                if vacated && !explicit {
                    continue;
                }
                if names.iter().any(|n| n == name) {
                    if !explicit {
                        out.push(diag(
                            self.id(),
                            severity,
                            path,
                            Some(name),
                            format!(
                                "{category} entry '{name}' replaces the foundation record of that name without saying so; add \"op\": \"replace\""
                            ),
                        ));
                    }
                    continue;
                }
                // The entry's name is new. A uuid the foundation already holds under another
                // name is a rename, which is not supported yet.
                let renamed_from = entry.get("uuid").and_then(Value::as_str).and_then(|u| {
                    names
                        .iter()
                        .find(|n| uuid_of(n.as_str()).as_deref() == Some(u))
                });
                if let Some(old) = renamed_from {
                    out.push(diag(
                        self.id(),
                        Severity::Warning,
                        path,
                        Some(name),
                        if matches!(*category, "components" | "modeSets") {
                            format!(
                                "{category} entry '{name}' carries the uuid of the foundation record '{old}': it is added as a new record. To rename '{old}', write an entry with \"op\": \"rename\", its uuid and the new name"
                            )
                        } else {
                            format!(
                                "{category} entry '{name}' carries the uuid of the foundation record '{old}': a rename is not supported yet, so it is added as a new record"
                            )
                        },
                    ));
                } else if explicit && !names.is_empty() {
                    // A foundation with no records of this category (a host that loaded none, such
                    // as the wasm Dataset) cannot tell an unknown name from an unloaded catalog.
                    out.push(diag(
                        self.id(),
                        Severity::Warning,
                        path,
                        Some(name),
                        format!(
                            "{category} entry '{name}' says \"op\": \"replace\" but the foundation has no record of that name; it is added as a new record. Check the name"
                        ),
                    ));
                }
            }
        }
        out
    }
}

pub struct Rule017;

impl ValidationRule for Rule017 {
    fn id(&self) -> &'static str {
        "MANIFEST-017"
    }

    fn name(&self) -> &'static str {
        "manifest-field-position-is-free"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let foundation = ctx.graph.registry().fields().entries_by_position();
        let declared = entries(manifest, "/extensions/fields");
        // A foundation field the manifest replaces gives up its position.
        let replaced: Vec<&str> = declared
            .iter()
            .filter_map(|e| e.get("name").and_then(Value::as_str))
            .collect();
        let mut out = Vec::new();
        // The manifest fields seen so far, by position.
        let mut taken: Vec<(u64, &str)> = Vec::new();
        for (i, entry) in declared.iter().enumerate() {
            let (Some(name), Some(position)) = (
                entry.get("name").and_then(Value::as_str),
                entry
                    .pointer("/serialization/position")
                    .and_then(Value::as_u64),
            ) else {
                continue;
            };
            let path = format!("/extensions/fields/{i}");
            if let Some(f) = foundation
                .iter()
                .find(|f| u64::from(f.position) == position && !replaced.contains(&f.name.as_str()))
            {
                out.push(diag(
                    self.id(),
                    Severity::Error,
                    path,
                    Some(name),
                    format!(
                        "field '{name}' takes serialization.position {position}, which the foundation field '{}' holds; pick a free position, or replace '{}' with \"op\": \"replace\"",
                        f.name, f.name
                    ),
                ));
            } else if let Some((_, other)) =
                taken.iter().find(|(p, n)| *p == position && *n != name)
            {
                out.push(diag(
                    self.id(),
                    Severity::Warning,
                    path,
                    Some(name),
                    format!(
                        "field '{name}' takes serialization.position {position}, which the manifest field '{other}' also holds; legacy keys order them by manifest order, so give each its own position"
                    ),
                ));
            }
            taken.push((position, name));
        }
        out
    }
}

/// The name-object fields of the tokens a manifest adds (`extensions/tokens`) judged against
/// `catalog`, which must already hold the manifest's own fields, and `mode_sets`, the names of the
/// mode sets in scope (a token carries a mode as a name key). `legacyKey`, the pin of the legacy
/// name, is not a field. A field the catalog does not
/// declare is MANIFEST-019 (a warning); a wrong-typed value is SPEC-137 (an error), through the
/// same check `validate` runs on an applied graph.
pub fn manifest_token_diagnostics(
    catalog: &crate::registry::FieldCatalog,
    mode_sets: &[&str],
    manifest: &Value,
    with_types: bool,
) -> Vec<Diagnostic> {
    let mut out = Vec::new();
    for (i, token) in entries(manifest, "/extensions/tokens").iter().enumerate() {
        let Some(obj) = token.get("name").and_then(Value::as_object) else {
            continue;
        };
        let label = token.get("uuid").and_then(Value::as_str);
        for key in obj.keys().filter(|k| {
            k.as_str() != "legacyKey"
                && catalog.get(k).is_none()
                && !mode_sets.contains(&k.as_str())
        }) {
            out.push(diag(
                "MANIFEST-019",
                Severity::Warning,
                format!("/extensions/tokens/{i}/name/{key}"),
                label,
                format!(
                    "extensions/tokens[{i}] name field '{key}' is not in the field catalog; declare it in extensions/fields or drop it"
                ),
            ));
        }
        if with_types {
            for (key, message) in super::spec137::name_field_problems(obj, catalog) {
                out.push(diag(
                    "SPEC-137",
                    Severity::Error,
                    format!("/extensions/tokens/{i}/name/{key}"),
                    label,
                    message,
                ));
            }
        }
    }
    out
}

pub struct Rule019;

impl ValidationRule for Rule019 {
    fn id(&self) -> &'static str {
        "MANIFEST-019"
    }

    fn name(&self) -> &'static str {
        "manifest-token-name-field-declared"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let fields = entries(manifest, "/extensions/fields");
        // A field list that does not merge is reported by the apply step (MANIFEST-018, MANIFEST-016);
        // against the unmerged catalog every field the manifest adds would look undeclared.
        let Ok(merged) = ctx.registry.with_extra_fields(fields) else {
            return vec![];
        };
        let registry = &merged;
        let mut mode_sets: Vec<&str> = ctx
            .graph
            .mode_sets
            .iter()
            .map(|m| m.name.as_str())
            .collect();
        mode_sets.extend(
            entries(manifest, "/extensions/modeSets")
                .iter()
                .filter_map(|m| m.get("name").and_then(Value::as_str)),
        );
        manifest_token_diagnostics(registry.fields(), &mode_sets, manifest, false)
    }
}

pub struct Rule020;

impl ValidationRule for Rule020 {
    fn id(&self) -> &'static str {
        "MANIFEST-020"
    }

    fn name(&self) -> &'static str {
        "manifest-override-lifecycle-is-consistent"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        self.check(
            ctx.graph,
            manifest,
            &override_query_keys(ctx.graph, manifest),
        )
    }
}

impl Rule020 {
    fn check(
        &self,
        graph: &TokenGraph,
        manifest: &Value,
        keys: &HashSet<String>,
    ) -> Vec<Diagnostic> {
        use crate::graph::OVERRIDE_LIFECYCLE_FIELDS;
        let added: HashSet<&str> = entries(manifest, "/extensions/tokens")
            .iter()
            .filter_map(|t| t.get("uuid").and_then(Value::as_str))
            .collect();
        let deprecated_by_manifest: HashSet<&str> = entries(manifest, "/overrides")
            .iter()
            .filter(|e| e.get("deprecatedIn").is_some())
            .filter_map(|e| e.get("target").and_then(Value::as_str))
            .collect();
        let mut out = Vec::new();
        for (i, entry) in entries(manifest, "/overrides").iter().enumerate() {
            if !OVERRIDE_LIFECYCLE_FIELDS
                .iter()
                .any(|f| entry.get(*f).is_some())
            {
                continue;
            }
            let target = entry.get("target").and_then(Value::as_str);
            let path = format!("/overrides/{i}");
            let mut found: Vec<String> = Vec::new();
            let mut warns: Vec<String> = Vec::new();
            let mut err = |message: String| found.push(message);
            let deprecated = entry
                .get("deprecatedIn")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.is_empty());
            if !deprecated {
                err(format!(
                    "overrides[{i}] sets a lifecycle field without deprecatedIn; a deprecation \
                     names the version it starts in"
                ));
            }
            if let Some(t) = target {
                if graph
                    .manifest_override_records_with(t, keys)
                    .is_ok_and(|r| r.is_empty())
                {
                    err(format!(
                        "overrides[{i}] sets a lifecycle field on target '{t}', which the manifest \
                         does not override: it matches no foundation token"
                    ));
                }
            }
            let replaced = entry.get("replacedBy").unwrap_or(&Value::Null);
            let ids: Vec<&str> = match replaced {
                Value::String(s) => vec![s.as_str()],
                Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
                _ => vec![],
            };
            if replaced.is_array()
                && entry
                    .get("deprecatedComment")
                    .and_then(Value::as_str)
                    .is_none_or(str::is_empty)
            {
                err(format!(
                    "overrides[{i}] replacedBy is a list; it needs a deprecatedComment"
                ));
            }
            for id in ids {
                if graph
                    .manifest_override_records_with(target.unwrap_or(""), keys)
                    .is_ok_and(|r| r.iter().any(|r| r.uuid.as_deref() == Some(id)))
                {
                    err(format!("overrides[{i}] replacedBy names the token itself"));
                    continue;
                }
                match graph.token_by_uuid(id) {
                    None if added.contains(id) => {}
                    None => err(format!(
                        "overrides[{i}] replacedBy {id} matches no token; the replacement must exist"
                    )),
                    Some(t) => {
                        let dep = t
                            .raw
                            .pointer("/lifecycle/deprecatedIn")
                            .and_then(Value::as_str)
                            .is_some_and(|s| !s.is_empty());
                        if dep || deprecated_by_manifest.contains(id) {
                            warns.push(format!(
                                "overrides[{i}] replacedBy {id} names a deprecated token '{}'; \
                                 point at its replacement",
                                t.name
                            ));
                        }
                    }
                }
            }
            drop(err);
            for (sev, msgs) in [(Severity::Error, found), (Severity::Warning, warns)] {
                for m in msgs {
                    out.push(diag(self.id(), sev, path.clone(), target, m));
                }
            }
        }
        out
    }
}

/// The canonical-form checks, as problems for `validate-manifest` and `platform doctor`.
/// `foundation` must be the graph with no manifest applied.
pub fn canonical_diagnostics(foundation: &TokenGraph, manifest: &Value) -> Vec<Diagnostic> {
    canonical_diagnostics_with(foundation, None, manifest)
}

/// As [`canonical_diagnostics`], reusing `applied` (the foundation with `manifest` applied) when
/// the caller already has it, so MANIFEST-014 does not apply the manifest a second time.
pub fn canonical_diagnostics_with(
    foundation: &TokenGraph,
    applied: Option<&TokenGraph>,
    manifest: &Value,
) -> Vec<Diagnostic> {
    let exceptions = std::collections::HashSet::new();
    let ctx = ValidationContext {
        graph: foundation,
        naming_exceptions: &exceptions,
        registry: foundation.registry(),
        manifest: Some(manifest),
    };
    let keys = override_query_keys(foundation, manifest);
    let mut out: Vec<Diagnostic> = Rule008.validate(&ctx);
    out.extend(Rule009.validate(&ctx));
    out.extend(Rule015.validate(&ctx));
    out.extend(Rule016.validate(&ctx));
    out.extend(Rule017.validate(&ctx));
    out.extend(Rule019.validate(&ctx));
    out.extend(Rule010.check(foundation, manifest, &keys));
    out.extend(Rule011.check(foundation, manifest, &keys));
    out.extend(Rule012.check(foundation, manifest, &keys));
    out.extend(Rule020.check(foundation, manifest, &keys));
    match applied {
        Some(applied) => out.extend(mode_value_diagnostics(applied, manifest)),
        None => out.extend(Rule014.validate(&ctx)),
    }
    out
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use std::path::{Path, PathBuf};

    use serde_json::{json, Value};

    use super::canonical_diagnostics;
    use crate::data_source::{Provenance, ResolvedData};
    use crate::report::Severity;
    use crate::validate::rules::{default_rules, run_rules};

    fn root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data-spec/conformance/manifest-canonical")
    }

    fn dirs(kind: &str) -> Vec<PathBuf> {
        let mut v: Vec<PathBuf> = std::fs::read_dir(root().join(kind))
            .unwrap()
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        v.sort();
        v
    }

    /// The case's merged manifest and the foundation it applies to.
    fn load(dir: &Path) -> (crate::graph::TokenGraph, Value) {
        let graph = crate::manifest_extensions_conformance::foundation_case(dir).unwrap();
        let resolved = ResolvedData {
            tokens_root: PathBuf::from("tokens"),
            schemas_root: Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../packages/design-data-spec/schemas"),
            mode_sets: None,
            components: None,
            fields: None,
            guidelines: None,
            relationships: None,
            icons: None,
            exceptions: None,
            platform_manifest: Some(dir.join("manifest.json")),
            provenance: Provenance::InRepo,
        };
        let manifest = crate::manifest::load_configured_manifest(&resolved)
            .unwrap()
            .unwrap();
        // Other platforms' merged manifests, for MANIFEST-009.
        let mut peers: Vec<PathBuf> = std::fs::read_dir(dir.join("peer-manifests"))
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
            .collect();
        peers.sort();
        let peers = peers
            .iter()
            .map(|p| serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap())
            .collect();
        (graph.with_peer_manifests(peers), manifest)
    }

    fn found(dir: &Path) -> Vec<(String, String)> {
        // Not a loader error: the manifest applies, and the finding is the rule's.
        crate::manifest_extensions_conformance::apply_case(dir)
            .unwrap_or_else(|e| panic!("{}: {e}", dir.display()));
        let (g, m) = load(dir);
        canonical_diagnostics(&g, &m)
            .into_iter()
            .map(|d| (d.rule_id.unwrap(), format!("{:?}", d.severity)))
            .collect()
    }

    #[test]
    fn invalid_cases_raise_exactly_the_expected_diagnostics() {
        let cases = dirs("invalid");
        assert!(cases.len() >= 5);
        for dir in cases {
            let expected: Value =
                serde_json::from_str(&std::fs::read_to_string(dir.join("expected.json")).unwrap())
                    .unwrap();
            let want: Vec<(String, String)> = expected["diagnostics"]
                .as_array()
                .unwrap()
                .iter()
                .map(|d| {
                    (
                        d["rule_id"].as_str().unwrap().to_string(),
                        d["severity"].as_str().unwrap().to_string(),
                    )
                })
                .collect();
            assert_eq!(found(&dir), want, "{}", dir.display());
        }
    }

    fn messages(case: &str) -> Vec<String> {
        let (g, m) = load(&root().join(case));
        canonical_diagnostics(&g, &m)
            .into_iter()
            .map(|d| d.message)
            .collect()
    }

    #[test]
    fn registry_term_messages_are_exact() {
        assert_eq!(
            messages("invalid/registry-term-skipped-foundation"),
            ["registry term 'hover' in states is skipped whole: 'hover' is already held by the foundation registry, and the first record wins"]
        );
        assert_eq!(
            messages("invalid/registry-term-skipped-duplicate"),
            ["registry term 'long-pressed' in states is skipped whole: 'long-pressed' is already held by an earlier term of this manifest, and the first record wins"]
        );
        assert_eq!(
            messages("invalid/registry-term-skipped-alias"),
            ["registry term 'x-b' in states is skipped whole: 'hover' is already held by the foundation registry, and the first record wins"]
        );
        assert_eq!(
            messages("invalid/registry-term-conflict"),
            ["registry term 'long-pressed' in states is also owned by other with different content; a move or promote cannot choose between them"]
        );
        assert_eq!(
            messages("invalid/registry-term-shared"),
            ["registry term 'long-pressed' in states is also owned, with the same content, by other: a candidate to share"]
        );
    }

    #[test]
    fn a_field_list_that_does_not_merge_flags_no_token() {
        use crate::validate::rule::{ValidationContext, ValidationRule};
        let g = crate::graph::TokenGraph::from_pairs(vec![]);
        let m = json!({
            "extensions": {
                "fields": [{"name": "zzBad"}],
                "tokens": [{"name": {"property": "p", "zzBad": "x"}, "value": "1", "uuid": "u"}]
            }
        });
        let ex = HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &ex,
            registry: crate::validate::rules::embedded_registry(),
            manifest: Some(&m),
        };
        assert!(super::Rule019.validate(&ctx).is_empty());
    }

    #[test]
    fn valid_cases_raise_nothing() {
        let cases = dirs("valid");
        assert!(cases.len() >= 2);
        for dir in cases {
            assert_eq!(found(&dir), vec![], "{}", dir.display());
        }
    }

    #[test]
    fn every_rule_is_registered_and_disabling_it_silences_its_fixture() {
        for id in [
            "MANIFEST-008",
            "MANIFEST-009",
            "MANIFEST-010",
            "MANIFEST-011",
            "MANIFEST-012",
            "MANIFEST-014",
            "MANIFEST-015",
            "MANIFEST-016",
            "MANIFEST-017",
            "MANIFEST-019",
        ] {
            assert!(
                default_rules().iter().any(|r| r.id() == id),
                "{id} is not in default_rules()"
            );
            let mut hit = 0;
            for dir in dirs("invalid") {
                let (g, m) = load(&dir);
                let all = run_rules(&g, &HashSet::new(), Some(&m));
                if all.iter().any(|d| d.rule_id.as_deref() == Some(id)) {
                    hit += 1;
                    // The registered run is the one `validate` makes: without the rule, no id.
                    let without: Vec<_> = default_rules()
                        .into_iter()
                        .filter(|r| r.id() != id)
                        .collect();
                    let ctx = crate::validate::rule::ValidationContext {
                        graph: &g,
                        naming_exceptions: &HashSet::new(),
                        registry: crate::validate::rules::embedded_registry(),
                        manifest: Some(&m),
                    };
                    assert!(without
                        .iter()
                        .flat_map(|r| r.validate(&ctx))
                        .all(|d| d.rule_id.as_deref() != Some(id)));
                }
            }
            assert!(hit > 0, "no invalid fixture raises {id} through run_rules");
        }
    }

    /// MANIFEST-013 needs a manifest that cannot apply, so its fixtures live with the
    /// extensions family (`invalid/rename-*`), not in `invalid/` here.
    #[test]
    fn manifest_013_is_registered_and_disabling_it_silences_its_fixture() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join(
            "../../packages/design-data-spec/conformance/manifest-extensions/invalid/rename-collision",
        );
        let graph = crate::manifest_extensions_conformance::foundation_case(&dir).unwrap();
        let manifest: Value =
            serde_json::from_str(&std::fs::read_to_string(dir.join("manifest.json")).unwrap())
                .unwrap();
        assert!(default_rules().iter().any(|r| r.id() == "MANIFEST-013"));
        let all = run_rules(&graph, &HashSet::new(), Some(&manifest));
        let hit: Vec<_> = all
            .iter()
            .filter(|d| d.rule_id.as_deref() == Some("MANIFEST-013"))
            .collect();
        assert_eq!(hit.len(), 1, "{all:?}");
        assert_eq!(hit[0].instance_path.as_deref(), Some("/overrides/0/name"));
        assert_eq!(hit[0].severity, Severity::Error);
        let without: Vec<_> = default_rules()
            .into_iter()
            .filter(|r| r.id() != "MANIFEST-013")
            .collect();
        let ctx = crate::validate::rule::ValidationContext {
            graph: &graph,
            naming_exceptions: &HashSet::new(),
            registry: crate::validate::rules::embedded_registry(),
            manifest: Some(&manifest),
        };
        assert!(without
            .iter()
            .flat_map(|r| r.validate(&ctx))
            .all(|d| d.rule_id.as_deref() != Some("MANIFEST-013")));

        // A rename that applies raises nothing.
        let ok = Path::new(env!("CARGO_MANIFEST_DIR")).join(
            "../../packages/design-data-spec/conformance/manifest-extensions/valid/rename-token",
        );
        let g = crate::manifest_extensions_conformance::foundation_case(&ok).unwrap();
        let m: Value =
            serde_json::from_str(&std::fs::read_to_string(ok.join("manifest.json")).unwrap())
                .unwrap();
        assert!(run_rules(&g, &HashSet::new(), Some(&m))
            .iter()
            .all(|d| d.rule_id.as_deref() != Some("MANIFEST-013")));
    }

    #[test]
    fn diagnose_manifest_is_pure_and_names_code_target_and_entry() {
        use crate::manifest::{diagnose_manifest, PinCheck};
        let skipped = PinCheck::Skipped { reason: "t".into() };
        for dir in dirs("invalid") {
            let (g, m) = load(&dir);
            let r = diagnose_manifest(&g, &m, &skipped);
            assert!(r.applied, "{}", dir.display());
            let expected: Value =
                serde_json::from_str(&std::fs::read_to_string(dir.join("expected.json")).unwrap())
                    .unwrap();
            for want in expected["diagnostics"].as_array().unwrap() {
                let d = r
                    .diagnostics
                    .iter()
                    .find(|d| d.code == want["rule_id"].as_str().unwrap())
                    .unwrap_or_else(|| panic!("{}: {:?}", dir.display(), r.diagnostics));
                assert!(d.target.is_some() && d.entry.is_some(), "{d:?}");
                assert!(d.message.contains("(validate-manifest)"), "{d:?}");
            }
        }
        for dir in dirs("valid") {
            let (g, m) = load(&dir);
            let r = diagnose_manifest(&g, &m, &skipped);
            // An explicit replace is still listed as a `shadows` note; nothing else is raised.
            let found: Vec<_> = r
                .diagnostics
                .iter()
                .filter(|d| d.code != "shadows")
                .collect();
            assert!(r.applied && found.is_empty(), "{found:?}");
        }
    }

    #[test]
    fn diagnose_manifest_covers_apply_pin_unmatched_and_shadows() {
        use crate::manifest::{diagnose_manifest, PinCheck};
        let (g, _) = load(&root().join("valid/canonical-override"));
        let base = |extra: Value| {
            let mut m = json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0"});
            m.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            m
        };
        let skipped = PinCheck::Skipped { reason: "t".into() };

        let r = diagnose_manifest(
            &g,
            &base(json!({"extensions": {"relationships": [{"op": "remove", "uuid": "nope"}]}})),
            &skipped,
        );
        assert!(!r.applied);
        assert_eq!(r.diagnostics[0].code, "MANIFEST-004");
        assert_eq!(r.diagnostics[0].severity, Severity::Error);

        let mismatch = PinCheck::Mismatch {
            manifest: "1".into(),
            source: "2".into(),
        };
        let r = diagnose_manifest(&g, &base(json!({})), &mismatch);
        assert!(r
            .diagnostics
            .iter()
            .any(|d| d.code == "MANIFEST-002" && d.severity == Severity::Error));
        let unverifiable = PinCheck::Unverifiable {
            reason: "a sha".into(),
        };
        let r = diagnose_manifest(&g, &base(json!({})), &unverifiable);
        assert_eq!(
            r.diagnostics[0].message,
            "foundation pin not verified: a sha"
        );

        let r = diagnose_manifest(
            &g,
            &base(json!({"overrides": [{"target": "no-such-token", "value": "1px"}]})),
            &skipped,
        );
        assert!(r
            .diagnostics
            .iter()
            .any(|d| d.code == "SPEC-132" && d.severity == Severity::Warning));

        let comp = json!({"$id": "https://example.com/components/button", "name": "button",
            "displayName": "B", "meta": {"category": "actions", "documentationUrl": "https://example.com"}});
        let r = diagnose_manifest(
            &g,
            &base(json!({"extensions": {"components": [comp]}})),
            &skipped,
        );
        let shadow = r.diagnostics.iter().find(|d| d.code == "shadows").unwrap();
        assert_eq!(shadow.severity, Severity::Info);
        assert_eq!(shadow.target.as_deref(), Some("button"));
    }

    fn query_graph() -> crate::graph::TokenGraph {
        use crate::graph::{Layer, TokenRecord};
        crate::graph::TokenGraph::from_records(vec![TokenRecord {
            name: "t".into(),
            file: PathBuf::from("tokens.json"),
            index: 0,
            schema_url: None,
            uuid: Some("11111111-1111-1111-1111-111111111111".into()),
            alias_target: None,
            layer: Layer::Foundation,
            raw: json!({
                "name": {"zzkey": "a"},
                "value": "#000",
                "uuid": "11111111-1111-1111-1111-111111111111"
            }),
        }])
    }

    #[test]
    fn the_shared_query_keys_reach_every_override_check() {
        let g = query_graph();
        let m = json!({"overrides": [{"target": "zzkey=a", "value": "#000"}]});
        let keys = super::override_query_keys(&g, &m);
        assert!(keys.contains("zzkey"), "{keys:?}");
        let ids = |d: Vec<crate::report::Diagnostic>| -> Vec<String> {
            d.into_iter().filter_map(|d| d.rule_id).collect()
        };
        assert_eq!(ids(canonical_diagnostics(&g, &m)), ["MANIFEST-010"]);
        assert!(super::Rule010.check(&g, &m, &HashSet::new()).is_empty());
    }

    #[test]
    fn no_query_target_skips_the_key_scan() {
        let g = query_graph();
        let m = json!({"overrides": [{"target": "11111111-1111-1111-1111-111111111111", "value": "#000"}]});
        assert!(super::override_query_keys(&g, &m).is_empty());
        assert_eq!(canonical_diagnostics(&g, &m).len(), 1);
    }

    #[test]
    fn a_name_is_judged_once_when_the_graph_holds_two_same_named_mode_sets() {
        use crate::graph::ModeSetRecord;
        let (mut g, m) = load(&root().join("invalid/mode-value-outside-set"));
        let set = |file: &str| ModeSetRecord {
            file: PathBuf::from(file),
            name: "interfaceLevel".into(),
            modes: vec!["base".into(), "elevated".into()],
            default_mode: "base".into(),
        };
        g.mode_sets.push(set("inline.json"));
        g.mode_sets.push(set("catalog.json"));
        let mut applied = g.clone();
        applied.apply_platform_manifest(&m).unwrap();
        let d = super::mode_value_diagnostics(&applied, &m);
        assert_eq!(d.len(), 1, "{d:?}");
        assert_eq!(
            d[0].instance_path.as_deref(),
            Some("/extensions/tokens/0/name/interfaceLevel")
        );
        // The manifest also replaces the foundation set the test pushed in, without `op`.
        let all = canonical_diagnostics(&g, &m);
        assert_eq!(
            all.iter()
                .filter(|d| d.rule_id.as_deref() == Some("MANIFEST-014"))
                .count(),
            1
        );
    }

    #[test]
    fn diagnostic_paths_name_the_set_key() {
        for (case, path) in [
            (
                "invalid/mode-value-outside-set",
                "/extensions/tokens/0/name/interfaceLevel",
            ),
            (
                "invalid/rename-to-mode-outside-set",
                "/overrides/0/name/interfaceLevel",
            ),
            (
                "invalid/restriction-outside-set",
                "/modeSetRestrictions/interfaceLevel/allowed/1",
            ),
        ] {
            let (g, m) = load(&root().join(case));
            let d = canonical_diagnostics(&g, &m);
            assert_eq!(d.len(), 1, "{case}: {d:?}");
            assert_eq!(d[0].instance_path.as_deref(), Some(path), "{case}");
        }
    }

    #[test]
    fn duplicate_target_is_an_error_from_spec_1_0_0() {
        let (g, mut m) = load(&root().join("invalid/duplicate-target"));
        assert_eq!(canonical_diagnostics(&g, &m)[0].severity, Severity::Warning);
        m["specVersion"] = json!("1.0.0");
        let d = canonical_diagnostics(&g, &m);
        assert!(
            d.iter()
                .any(|d| d.rule_id.as_deref() == Some("MANIFEST-012")
                    && d.severity == Severity::Error)
        );
    }

    #[test]
    fn replace_without_op_is_an_error_from_spec_1_0_0_and_a_misplaced_op_stays_a_warning() {
        let sev = |case: &str, version: &str| -> Vec<Severity> {
            let (g, mut m) = load(&root().join(case));
            m["specVersion"] = json!(version);
            canonical_diagnostics(&g, &m)
                .iter()
                .filter(|d| d.rule_id.as_deref() == Some("MANIFEST-016"))
                .map(|d| d.severity)
                .collect()
        };
        for case in [
            "invalid/replace-without-op-component",
            "invalid/replace-without-op-mode-set",
            "invalid/replace-without-op-field",
        ] {
            assert_eq!(sev(case, "1.0.0-draft"), [Severity::Warning], "{case}");
            assert_eq!(sev(case, "1.0.0"), [Severity::Error], "{case}");
        }
        for case in [
            "invalid/op-replace-on-new-name",
            "invalid/replace-by-uuid-under-new-name",
        ] {
            assert_eq!(sev(case, "1.0.0"), [Severity::Warning], "{case}");
        }
        for case in [
            "valid/replace-with-op-component",
            "valid/replace-with-op-mode-set",
            "valid/replace-with-op-field",
        ] {
            assert_eq!(sev(case, "1.0.0"), [], "{case}");
        }
    }

    #[test]
    fn a_foundation_with_no_catalog_cannot_call_a_replace_unknown() {
        let g = crate::graph::TokenGraph::default();
        let comp = json!({"op": "replace", "name": "button"});
        let m = json!({"specVersion": "1.0.0-draft", "extensions": {"components": [comp]}});
        assert!(canonical_diagnostics(&g, &m).is_empty());
    }

    /// A manifest whose platform extension names a term only the dataset registry has: the
    /// canonical-form checks apply it on the graph's own registry, so MANIFEST-014 sees the mode
    /// value outside its set only when the graph carries that registry.
    #[test]
    fn canonical_checks_apply_the_manifest_on_the_graph_registry() {
        let (mut g, mut m) = load(&root().join("invalid/mode-value-outside-set"));
        m["extensions"]["platformExtensions"] = json!([{
            "platform": "iOS", "extends": "state",
            "extensions": [{"termId": "zzz-extra-state"}]
        }]);
        assert!(
            canonical_diagnostics(&g, &m).is_empty(),
            "the embedded registry rejects the term, so the manifest does not apply"
        );
        g.set_registry(crate::registry::test_registry_with(
            "states",
            json!({"id": "zzz-extra-state"}),
        ));
        let d = canonical_diagnostics(&g, &m);
        assert_eq!(d.len(), 1, "{d:?}");
        assert_eq!(d[0].rule_id.as_deref(), Some("MANIFEST-014"));
    }

    #[test]
    fn field_diagnostics_reach_a_library_caller_with_their_codes() {
        use crate::manifest::{diagnose_manifest, PinCheck};
        let (g, _) = load(&root().join("valid/canonical-override"));
        let skipped = PinCheck::Skipped { reason: "t".into() };
        let field = |name: &str, position: u64| {
            json!({"name": name, "kind": "semantic", "registry": null, "validation": "none",
                "serialization": {"position": position}})
        };
        let report = |fields: Vec<Value>| {
            let m = json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
                "extensions": {"fields": fields}});
            diagnose_manifest(&g, &m, &skipped)
        };
        let codes = |r: &crate::manifest::ManifestReport| -> Vec<(&'static str, Severity)> {
            r.diagnostics
                .iter()
                .filter(|d| d.code != "shadows")
                .map(|d| (d.code, d.severity))
                .collect()
        };

        // A foundation position is an error, a manifest-only tie a warning, a free one is clean
        // and needs no `impliesTokenTier`.
        let r = report(vec![field("zzA", 9)]);
        assert!(r.applied);
        assert_eq!(codes(&r), vec![("MANIFEST-017", Severity::Error)]);
        let r = report(vec![field("zzA", 50), field("zzB", 50)]);
        assert_eq!(codes(&r), vec![("MANIFEST-017", Severity::Warning)]);
        let r = report(vec![field("zzA", 50)]);
        assert!(r.applied && codes(&r).is_empty());
        // Replacing the foundation field that holds the position frees it.
        let mut replace = field("property", 9);
        replace["op"] = json!("replace");
        assert!(codes(&report(vec![replace])).is_empty());
        // So does moving the holder away and taking its position in the same manifest.
        let mut moved = field("property", 60);
        moved["op"] = json!("replace");
        assert!(codes(&report(vec![moved, field("zzA", 9)])).is_empty());

        // Not a field declaration: MANIFEST-018, and the manifest does not apply.
        let mut nameless = field("x", 50);
        nameless.as_object_mut().unwrap().remove("name");
        let mut positionless = field("zzA", 50);
        positionless
            .as_object_mut()
            .unwrap()
            .remove("serialization");
        let mut bogus_tier = field("zzA", 50);
        bogus_tier["impliesTokenTier"] = json!("bogus");
        for bad in [nameless, positionless, bogus_tier] {
            let r = report(vec![bad]);
            assert!(!r.applied);
            assert_eq!(codes(&r), vec![("MANIFEST-018", Severity::Error)]);
        }
    }

    const A: &str = "3a1c0000-0000-4000-8000-0000000000a1";
    const B: &str = "3a1c0000-0000-4000-8000-0000000000b2";
    const OLD: &str = "3a1c0000-0000-4000-8000-0000000000c3";
    const NEW: &str = "3a1c0000-0000-4000-8000-0000000000d4";

    fn lifecycle_graph() -> crate::graph::TokenGraph {
        let tok = |name: &str, uuid: &str, lc: Value| {
            (
                uuid.to_string(),
                PathBuf::from("t.json"),
                json!({ "name": { "property": name }, "value": "1px", "uuid": uuid, "lifecycle": lc }),
            )
        };
        crate::graph::TokenGraph::from_pairs(vec![
            tok("a", A, json!({})),
            tok("b", B, json!({})),
            tok("old", OLD, json!({ "deprecatedIn": "3.0.0" })),
            tok("new", NEW, json!({})),
        ])
    }

    fn lifecycle_findings(entry: Value, with_rule: bool) -> Vec<(String, Severity)> {
        let g = lifecycle_graph();
        let m = json!({ "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
            "platform": "p", "overrides": [entry] });
        let rules: Vec<_> = default_rules()
            .into_iter()
            .filter(|r| with_rule || r.id() != "MANIFEST-020")
            .collect();
        let exceptions = HashSet::new();
        let ctx = crate::validate::rule::ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: g.registry(),
            manifest: Some(&m),
        };
        rules
            .iter()
            .flat_map(|r| r.validate(&ctx))
            .filter(|d| d.rule_id.as_deref() == Some("MANIFEST-020"))
            .map(|d| (d.message, d.severity))
            .collect()
    }

    /// Each MANIFEST-020 branch reports on its own entry, and nothing once the rule is not
    /// registered.
    #[test]
    fn manifest_020_override_lifecycle_branches() {
        assert!(default_rules().iter().any(|r| r.id() == "MANIFEST-020"));
        let ok = json!({ "target": A, "$ref": B, "deprecatedIn": "3.2.0", "replacedBy": B });
        assert!(lifecycle_findings(ok, true).is_empty());
        let list_ok = json!({ "target": A, "deprecatedIn": "3.2.0",
            "deprecatedComment": "merged", "replacedBy": [B, NEW] });
        assert!(lifecycle_findings(list_ok, true).is_empty());
        let cases: Vec<(&str, Value, Severity)> = vec![
            (
                "without deprecatedIn",
                json!({ "target": A, "replacedBy": B }),
                Severity::Error,
            ),
            (
                "without deprecatedIn",
                json!({ "target": A, "deprecatedComment": "x" }),
                Severity::Error,
            ),
            (
                "needs a deprecatedComment",
                json!({ "target": A, "deprecatedIn": "3.2.0", "replacedBy": [B] }),
                Severity::Error,
            ),
            (
                "matches no token",
                json!({ "target": A, "deprecatedIn": "3.2.0",
                    "replacedBy": "3a1c0000-0000-4000-8000-0000000000ff" }),
                Severity::Error,
            ),
            (
                "names the token itself",
                json!({ "target": A, "deprecatedIn": "3.2.0", "replacedBy": A }),
                Severity::Error,
            ),
            (
                "does not override",
                json!({ "target": "no-such-token", "deprecatedIn": "3.2.0" }),
                Severity::Error,
            ),
            (
                "deprecated token",
                json!({ "target": A, "deprecatedIn": "3.2.0", "replacedBy": OLD }),
                Severity::Warning,
            ),
        ];
        for (needle, entry, severity) in cases {
            let found = lifecycle_findings(entry.clone(), true);
            assert!(
                found
                    .iter()
                    .any(|(m, s)| m.contains(needle) && *s == severity),
                "{entry}: {found:?}"
            );
            assert!(lifecycle_findings(entry, false).is_empty());
        }
    }

    /// A lifecycle-only override puts the three fields on the applied record, leaves the value
    /// alone, and touches only the platform that wrote it.
    #[test]
    fn override_lifecycle_lands_on_one_platform_only() {
        let entry = json!({ "target": A, "$ref": B, "deprecatedIn": "3.2.0",
            "deprecatedComment": "merged", "replacedBy": B });
        let manifest = |entries: Value| {
            json!({ "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
                "platform": "p", "overrides": entries })
        };
        let mut ios = lifecycle_graph();
        ios.apply_platform_manifest(&manifest(json!([entry])))
            .unwrap();
        let mut web = lifecycle_graph();
        web.apply_platform_manifest(&manifest(json!([]))).unwrap();
        let lc = &ios.token_by_uuid(A).unwrap().raw["lifecycle"];
        assert_eq!(lc["deprecatedIn"], "3.2.0");
        assert_eq!(lc["deprecatedComment"], "merged");
        assert_eq!(lc["replacedBy"], B);
        assert_eq!(ios.token_by_uuid(A).unwrap().raw["$ref"], B);
        assert!(web.token_by_uuid(A).unwrap().raw["lifecycle"]
            .get("deprecatedIn")
            .is_none());
        // lifecycle only: the value stays
        let mut only = lifecycle_graph();
        only.apply_platform_manifest(&manifest(json!([{ "target": A, "deprecatedIn": "3.2.0" }])))
            .unwrap();
        let rec = &only.token_by_uuid(A).unwrap().raw;
        assert_eq!(rec["value"], "1px");
        assert_eq!(rec["lifecycle"]["deprecatedIn"], "3.2.0");
    }
}
