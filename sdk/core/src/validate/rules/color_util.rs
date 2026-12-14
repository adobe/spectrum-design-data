// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Shared helpers for the color attribute rules (SPEC-128..131).

use std::collections::{BTreeSet, HashMap};

use serde_json::Value;

use crate::graph::{RelationshipRecord, TokenGraph};
use crate::report::{Diagnostic, Severity};
use crate::validate::rules::visual_util::{
    expand_selector, option_entries, size_entries, walk_objects,
};

/// Where a `color` relationship's paint goes (`scope.attribute`).
pub(crate) const COLOR_ATTRIBUTES: [&str; 5] =
    ["background", "border", "content", "shadow", "overlay"];

/// Whether a relationship record has `scope.property` `color`.
pub(crate) fn is_color(rel: &RelationshipRecord) -> bool {
    rel.raw.pointer("/scope/property").and_then(Value::as_str) == Some("color")
}

/// Whether the record is deprecated (`lifecycle.deprecatedIn`): a frozen archive, skipped by SPEC-128 and SPEC-131.
pub(crate) fn is_deprecated(rel: &RelationshipRecord) -> bool {
    rel.raw
        .pointer("/lifecycle/deprecatedIn")
        .is_some_and(|d| !d.is_null())
}

/// The record's `scope.attribute`, when it has one.
pub(crate) fn attribute(rel: &RelationshipRecord) -> Option<&str> {
    rel.raw.pointer("/scope/attribute").and_then(Value::as_str)
}

/// The attribute a recipe prop of a part of `kind` paints: fill and track are a background,
/// stroke (a ring's too) a border, text and icon color the content, a shadow its own.
/// A prop that paints nothing (`typeStyle`, `gap`) is `None`.
pub(crate) fn expected_attribute(kind: &str, prop: &str) -> Option<&'static str> {
    match (kind, prop) {
        (_, "shadow") => Some("shadow"),
        (_, "stroke" | "innerStroke") => Some("border"),
        ("text" | "icon" | "progress", "color" | "fill") => Some("content"),
        (_, "fill" | "patternFill" | "trackColor") => Some("background"),
        _ => None,
    }
}

/// Per `color` record (an index into `graph.relationships`), the attributes the recipe props
/// that bind it expect. A record no recipe prop binds is absent.
pub(crate) fn recipe_roles(graph: &TokenGraph) -> HashMap<usize, BTreeSet<&'static str>> {
    let mut by_component: HashMap<&str, Vec<usize>> = HashMap::new();
    for (i, r) in graph
        .relationships
        .iter()
        .enumerate()
        .filter(|(_, r)| is_color(r))
    {
        if let Some(c) = r.raw.pointer("/scope/component").and_then(Value::as_str) {
            by_component.entry(c).or_default().push(i);
        }
    }
    let mut roles: HashMap<usize, BTreeSet<&'static str>> = HashMap::new();
    for v in &graph.visuals {
        let Some(candidates) = by_component.get(v.component.as_str()) else {
            continue;
        };
        let Some(parts) = v.raw.get("parts").and_then(Value::as_object) else {
            continue;
        };
        let (sizes, options) = (size_entries(&v.raw), option_entries(graph, v));
        for part in parts.values() {
            let kind = part.get("kind").and_then(Value::as_str).unwrap_or_default();
            let Some(props) = part.get("props").and_then(Value::as_object) else {
                continue;
            };
            for (prop, value) in props {
                let Some(expected) = expected_attribute(kind, prop) else {
                    continue;
                };
                walk_objects(value, "", &mut |_, node| {
                    let Some(sel) = node.get("relationship").filter(|s| s.is_object()) else {
                        return;
                    };
                    for e in expand_selector(sel, &sizes, &options) {
                        let named: Vec<usize> = candidates
                            .iter()
                            .copied()
                            .filter(|&i| {
                                crate::scope::selector_matches(&e, &graph.relationships[i].raw)
                            })
                            .collect();
                        let rels = &graph.relationships;
                        for i in crate::scope::prefer_unordinaled(&e, named, |&i| &rels[i].raw) {
                            roles.entry(i).or_default().insert(expected);
                        }
                    }
                });
            }
        }
    }
    roles
}

pub(crate) fn warning(
    rule_id: &str,
    rel: &RelationshipRecord,
    instance_path: &str,
    message: String,
) -> Diagnostic {
    Diagnostic {
        file: rel.file.clone(),
        token: None,
        rule_id: Some(rule_id.to_string()),
        severity: Severity::Warning,
        message,
        instance_path: Some(format!("/{}/{instance_path}", rel.index)),
        schema_path: None,
    }
}

#[cfg(test)]
pub(crate) mod test_util {
    use serde_json::{json, Value};

    use crate::validate::rule::ValidationRule;
    use crate::validate::rules::visual_util::test_util::{graph, run};

    /// A recipe prop that binds the record `(part box, property color)`: `(part kind, prop, node)`.
    pub fn bound_by<'a>(kind: &'a str, prop: &'a str) -> (&'a str, &'a str, Value) {
        (
            kind,
            prop,
            json!({"relationship": {"property": "color", "part": "box"}}),
        )
    }

    /// How many diagnostics `rule` reports for one `color` record with `attribute`, in a
    /// component whose recipe binds it through `bindings` (one recipe part each).
    pub fn count(
        rule: &dyn ValidationRule,
        attribute: Option<&str>,
        bindings: &[(&str, &str, Value)],
    ) -> usize {
        let mut scope = json!({"component": "x", "property": "color", "part": "box"});
        if let Some(a) = attribute {
            scope["attribute"] = json!(a);
        }
        let parts: serde_json::Map<String, Value> = bindings
            .iter()
            .enumerate()
            .map(|(i, (kind, prop, node))| {
                (
                    format!("p{i}"),
                    json!({"kind": kind, "props": {*prop: node}}),
                )
            })
            .collect();
        let recipe = json!({"component": "x", "parts": parts});
        let g = graph(
            json!({"name": "x"}),
            vec![json!({"scope": scope, "$ref": "t"})],
            vec![],
            vec![("x", recipe)],
        );
        run(rule, &g).len()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::recipe_roles;
    use crate::validate::rules::visual_util::test_util::{graph, token};

    #[test]
    fn a_base_record_hides_the_ordinal_stops_from_an_unordinaled_selector() {
        let rec = |ordinal: Option<u64>| {
            let mut r = json!({"scope": {"component": "switch", "property": "color", "part": "r",
                "attribute": "background"}, "$ref": "t1"});
            if let Some(n) = ordinal {
                r["scope"]["ordinal"] = json!(n);
            }
            r
        };
        let g = graph(
            json!({"name": "switch"}),
            vec![rec(Some(1)), rec(None)],
            vec![token("t1", json!({"property": "color"}), None)],
            vec![(
                "switch",
                json!({"component": "switch", "root": "r", "parts": {"r": {"kind": "box", "props": {"fill":
                    {"relationship": {"property": "color", "part": "r", "attribute": "background"}}}}}}),
            )],
        );
        let roles = recipe_roles(&g);
        assert!(
            roles.contains_key(&1) && !roles.contains_key(&0),
            "{roles:?}"
        );
    }
}
