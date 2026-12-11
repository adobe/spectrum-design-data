// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-062: visual-selectors-resolve
//!
//! Every `relationship` selector in a visual recipe MUST resolve to a
//! relationship record scoped to the recipe's component, and every `token`
//! selector MUST match at least one token. `{size}`, `{sizeIndex}` and `{option}` templates
//! are expanded over the recipe's `sizeScale` and the option values before resolving.

use serde_json::{Map, Value};

use crate::graph::TokenGraph;
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::visual_util::{
    component_of, error, expand_selector, has_template, option_entries, size_entries,
    tokens_matching, walk_objects, warning,
};

pub struct Rule;

fn relationship_exists(graph: &TokenGraph, component: &str, sel: &Value) -> bool {
    graph.relationships.iter().any(|r| {
        r.raw.pointer("/scope/component").and_then(Value::as_str) == Some(component)
            && crate::scope::selector_matches(sel, &r.raw)
    })
}

/// The distinct identities of the records a structured selector names that bind a token.
fn identities(graph: &TokenGraph, component: &str, sel: &Value) -> Vec<String> {
    let matched: Vec<_> = graph
        .relationships
        .iter()
        .filter(|r| {
            r.raw.get("$ref").is_some()
                && r.raw.pointer("/scope/component").and_then(Value::as_str) == Some(component)
                && crate::scope::selector_matches(sel, &r.raw)
        })
        .collect();
    let mut out: Vec<String> = crate::scope::prefer_unordinaled(sel, matched, |r| &r.raw)
        .iter()
        .map(|r| crate::scope::relationship_identity(&r.raw))
        .collect();
    out.sort();
    out.dedup();
    out
}

fn token_exists(graph: &TokenGraph, sel: &Map<String, Value>) -> bool {
    !tokens_matching(graph, sel).is_empty()
}

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-062"
    }

    fn name(&self) -> &'static str {
        "visual-selectors-resolve"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        if ctx.graph.components.is_empty() {
            return vec![];
        }
        let graph = ctx.graph;
        let clean = crate::status::identity_clean_components(graph);
        let mut out = Vec::new();
        for v in &graph.visuals {
            if component_of(graph, v).is_none() {
                continue; // SPEC-060 covers undeclared component
            }
            let Some(parts) = v.raw.get("parts") else {
                continue;
            };
            let sizes = size_entries(&v.raw);
            let options = option_entries(ctx.graph, v);
            walk_objects(parts, "/parts", &mut |path, node| {
                if let Some(rel) = node.get("relationship").filter(|r| r.is_object()) {
                    let rpath = format!("{path}/relationship");
                    if has_template(rel) && sizes.is_empty() {
                        out.push(error(
                            self.id(),
                            v,
                            &rpath,
                            "Selector uses a size template but the recipe has no sizeScale".into(),
                        ));
                    }
                    if rel.get("context").is_some() {
                        out.push(error(
                            self.id(),
                            v,
                            &rpath,
                            format!("Selector {rel}: context selectors are retired; name `part` or `between`"),
                        ));
                        return;
                    }
                    if ["part", "between"].iter().all(|k| rel.get(k).is_none()) {
                        out.push(error(
                            self.id(),
                            v,
                            &rpath,
                            format!("Selector {rel} names neither part nor between"),
                        ));
                        return;
                    }
                    let mut seen = Vec::new();
                    for e in expand_selector(rel, &sizes, &options) {
                        let key = e.to_string();
                        if seen.contains(&key) {
                            continue;
                        }
                        seen.push(key);
                        if !relationship_exists(graph, &v.component, &e) {
                            let property = e.get("property").and_then(Value::as_str).unwrap_or("");
                            let message = format!(
                                "No relationship for '{}' with property '{property}' and the structured identity in selector {e}",
                                v.component
                            );
                            out.push(error(self.id(), v, &rpath, message));
                        } else {
                            let found = identities(graph, &v.component, &e);
                            if found.len() > 1 {
                                // An error where the component's identities are clean; a
                                // warning, held by recipe_lint_baseline, where they are not.
                                let report = if clean.contains(&v.component) {
                                    error
                                } else {
                                    warning
                                };
                                out.push(report(
                                    self.id(),
                                    v,
                                    &rpath,
                                    format!(
                                        "Selector {e} names {} relationship identities for '{}': {}",
                                        found.len(),
                                        v.component,
                                        found.join("; ")
                                    ),
                                ));
                            }
                        }
                    }
                }
                if let Some(tok) = node.get("token").filter(|t| t.is_object()) {
                    if graph.tokens.is_empty() {
                        return;
                    }
                    let tpath = format!("{path}/token");
                    if has_template(tok) && sizes.is_empty() {
                        out.push(error(
                            self.id(),
                            v,
                            &tpath,
                            "Selector uses a size template but the recipe has no sizeScale".into(),
                        ));
                    }
                    for e in expand_selector(tok, &sizes, &options) {
                        let Some(sel) = e.as_object() else { continue };
                        if !token_exists(graph, sel) {
                            out.push(error(
                                self.id(),
                                v,
                                &tpath,
                                format!("No token matches selector {e}"),
                            ));
                        }
                    }
                }
            });
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::{json, Value};

    use crate::graph::{
        ComponentRecord, Layer, RelationshipRecord, TokenGraph, TokenRecord, VisualRecord,
    };
    use crate::registry::RegistryData;
    use crate::validate::rule::{ValidationContext, ValidationRule};
    use crate::validate::rules::spec062::Rule;

    fn rel(component: &str, property: &str, context: &str) -> RelationshipRecord {
        RelationshipRecord {
            file: PathBuf::from("relationships/button.json"),
            index: 0,
            uuid: None,
            raw: json!({"scope": {"component": component, "property": property, "part": context.trim()}, "context": context}),
        }
    }

    fn run(parts: Value) -> Vec<crate::report::Diagnostic> {
        run_with(
            parts,
            vec![
                rel("button", "component-height-75", "Minimum height"),
                rel("button", "component-height-100", " Minimum height "),
                rel("other", "component-height-100", "Minimum height"),
            ],
        )
    }

    fn run_with(parts: Value, rels: Vec<RelationshipRecord>) -> Vec<crate::report::Diagnostic> {
        let mut g = TokenGraph::default();
        g.components.push(ComponentRecord {
            name: "button".into(),
            file: PathBuf::from("components/button.json"),
            raw: json!({"name": "button", "options": {"tone": {"values": [{"value": "base"}, {"value": "other"}]}}}),
            layer: Layer::Foundation,
        });
        g.relationships = rels;
        let raw =
            json!({"name": {"property": "gap", "structure": "base", "size": "s"}, "value": "4px"});
        g.tokens.insert(
            "gap-s".into(),
            TokenRecord {
                name: "gap-s".into(),
                file: PathBuf::from("tokens/layout.tokens.json"),
                index: 0,
                schema_url: None,
                uuid: None,
                alias_target: None,
                layer: Layer::Foundation,
                raw,
            },
        );
        g.visuals.push(VisualRecord {
            component: "button".into(),
            file: PathBuf::from("visuals/button.json"),
            raw: json!({"component": "button", "sizeScale": {"s": 75, "m": 100}, "parts": parts}),
            layer: crate::graph::Layer::Foundation,
        });
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        Rule.validate(&ctx)
    }

    fn height(property: &str, context: &str) -> Value {
        json!({"container": {"props": {"height": {"relationship": {
            "property": property, "part": context}}}}})
    }

    #[test]
    fn context_selector_is_retired() {
        let d = run(json!({"c": {"props": {"h": {"relationship": {
            "property": "component-height-100", "context": "Minimum height"}}}}}));
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("context selectors are retired"));
    }

    #[test]
    fn templated_relationship_resolves_for_every_size() {
        assert!(run(height("component-height-{sizeIndex}", "Minimum height")).is_empty());
    }

    #[test]
    fn missing_relationship_for_a_size_errors() {
        let mut g_parts = height("component-height-{sizeIndex}", "Minimum height");
        g_parts["container"]["props"]["x"] = json!({"relationship": {
            "property": "component-height-300", "part": "Minimum height"}});
        let d = run(g_parts);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].rule_id.as_deref(), Some("SPEC-062"));
        assert!(d[0].message.contains("component-height-300"));
    }

    #[test]
    fn relationship_scoped_to_other_component_errors() {
        let d = run(height("component-height-100", "Icon"));
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("Icon"));
    }

    #[test]
    fn token_selector_must_match() {
        let ok = json!({"c": {"props": {"gap": {"token": {
            "structure": "base", "property": "gap", "size": "s"}}}}});
        assert!(run(ok).is_empty());
        let bad = json!({"c": {"props": {"gap": {"token": {
            "structure": "base", "property": "gap", "size": "{size}"}}}}});
        let d = run(bad);
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("\"size\":\"m\""));
    }

    #[test]
    fn option_template_expands_over_the_declared_values() {
        let d = run(json!({"c": {"props": {"gap": {"token": {
            "structure": "{tone}", "property": "gap", "size": "s"}}}}}));
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("\"structure\":\"other\""));
    }

    fn bound(property: &str, part: Option<&str>) -> RelationshipRecord {
        let mut raw = json!({"scope": {"component": "button", "property": property}, "$ref": "t"});
        if let Some(p) = part {
            raw["scope"]["part"] = json!(p);
        }
        RelationshipRecord {
            file: PathBuf::from("relationships/button.json"),
            index: 0,
            uuid: None,
            raw,
        }
    }

    fn structured(sel: Value) -> Value {
        json!({"c": {"props": {"x": {"relationship": sel}}}})
    }

    #[test]
    fn a_structured_selector_must_name_exactly_one_identity() {
        let rels = || {
            vec![
                bound("color", Some("handle")),
                bound("color", Some("handle")),
                bound("color", Some("track")),
            ]
        };
        let ok = run_with(
            structured(json!({"property": "color", "part": "handle"})),
            rels(),
        );
        assert!(ok.is_empty(), "{ok:?}");
        let attributed = |a: &str| {
            let mut r = bound("color", Some("handle"));
            r.raw["scope"]["attribute"] = json!(a);
            r
        };
        let both = run_with(
            structured(json!({"property": "color", "part": "handle"})),
            vec![attributed("background"), attributed("border")],
        );
        assert_eq!(both.len(), 1);
        assert!(
            both[0].message.contains("2 relationship identities"),
            "{}",
            both[0].message
        );
        assert!(both[0].message.contains("color / border / handle / -"));
        let bare = run_with(structured(json!({"property": "color"})), rels());
        assert_eq!(bare.len(), 1);
        assert!(bare[0].message.contains("names neither part nor between"));
        let none = run_with(
            structured(json!({"property": "color", "part": "nope"})),
            rels(),
        );
        assert_eq!(none.len(), 1);
        assert!(none[0].message.contains("structured identity"));
    }

    #[test]
    fn the_one_identity_check_is_a_warning_where_identities_collide_and_counts_attribute() {
        use crate::report::Severity;
        let with = |attr: Option<&str>, context: Option<&str>| {
            let mut r = bound("color", Some("handle"));
            if let Some(a) = attr {
                r.raw["scope"]["attribute"] = json!(a);
            }
            if let Some(c) = context {
                r.raw["context"] = json!(c);
            }
            r
        };
        let sel = || structured(json!({"property": "color", "part": "handle"}));
        // Two attributes under one part are two identities: an error while identities are clean.
        let d = run_with(
            sel(),
            vec![with(Some("border"), None), with(Some("background"), None)],
        );
        assert_eq!(d.len(), 1, "{d:?}");
        assert_eq!(d[0].severity, Severity::Error);
        assert!(d[0].message.contains("color / background / handle / -"));
        // Naming the attribute picks one.
        let one = run_with(
            structured(json!({"property": "color", "attribute": "border", "part": "handle"})),
            vec![with(Some("border"), None), with(Some("background"), None)],
        );
        assert!(one.is_empty(), "{one:?}");
        // The same identity under two contexts is a collision: the check falls to a warning.
        let d = run_with(
            sel(),
            vec![
                with(Some("border"), Some("A")),
                with(Some("border"), Some("B")),
                with(Some("background"), None),
            ],
        );
        assert_eq!(d.len(), 1, "{d:?}");
        assert_eq!(d[0].severity, Severity::Warning);
    }

    #[test]
    fn an_attribute_null_selector_names_only_the_record_without_an_attribute() {
        let with = |attr: Option<&str>| {
            let mut r = bound("color", Some("box"));
            if let Some(a) = attr {
                r.raw["scope"]["attribute"] = json!(a);
            }
            r
        };
        let rels = || vec![with(None), with(Some("background")), with(Some("border"))];
        // The record with no attribute and the attributed ones are distinct identities.
        assert_ne!(
            crate::scope::relationship_identity(&with(None).raw),
            crate::scope::relationship_identity(&with(Some("background")).raw)
        );
        // Without the marker the selector is ambiguous; with it, one identity.
        let amb = run_with(
            structured(json!({"property": "color", "part": "box"})),
            rels(),
        );
        assert_eq!(amb.len(), 1, "{amb:?}");
        assert!(amb[0].message.contains("color / - / box / -"));
        let ok = run_with(
            structured(json!({"property": "color", "attribute": null, "part": "box"})),
            rels(),
        );
        assert!(ok.is_empty(), "{ok:?}");
        // A component whose records all carry an attribute has nothing for the marker to name.
        let none = run_with(
            structured(json!({"property": "color", "attribute": null, "part": "box"})),
            vec![with(Some("background")), with(Some("border"))],
        );
        assert_eq!(none.len(), 1, "{none:?}");
    }

    #[test]
    fn an_unordinaled_selector_is_one_identity_beside_ordinal_records() {
        let with = |ordinal: Option<u64>| {
            let mut r = bound("color", Some("box"));
            if let Some(n) = ordinal {
                r.raw["scope"]["ordinal"] = json!(n);
            }
            r
        };
        let sel = || structured(json!({"property": "color", "part": "box"}));
        // The stops are listed before the base, and the order does not matter.
        let stops_first = vec![with(Some(1)), with(Some(2)), with(None)];
        let stops_last = vec![with(None), with(Some(1)), with(Some(2))];
        assert!(run_with(sel(), stops_first).is_empty());
        assert!(run_with(sel(), stops_last).is_empty());
        // Records that are all ordinal leave the selector a tie it cannot decide.
        let tie = run_with(sel(), vec![with(Some(1)), with(Some(2))]);
        assert_eq!(tie.len(), 1, "{tie:?}");
        assert!(tie[0].message.contains("#1") && tie[0].message.contains("#2"));
        // A selector that pins one ordinal names it, with or without a base record.
        let pinned = structured(json!({"property": "color", "part": "box", "ordinal": 2}));
        assert!(run_with(pinned, vec![with(Some(1)), with(Some(2)), with(None)]).is_empty());
    }

    #[test]
    fn a_base_record_that_does_not_stand_in_for_the_stops_leaves_the_tie() {
        let with = |ordinal: Option<u64>, rf: bool, options: Value| {
            let mut r = bound("color", Some("box"));
            r.raw["scope"]["options"] = options;
            if !rf {
                r.raw.as_object_mut().unwrap().remove("$ref");
            }
            if let Some(n) = ordinal {
                r.raw["scope"]["ordinal"] = json!(n);
            }
            r
        };
        let sel = || structured(json!({"property": "color", "part": "box"}));
        let stops = || {
            vec![
                with(Some(1), true, json!({"image": "gradient"})),
                with(Some(2), true, json!({"image": "gradient"})),
            ]
        };
        let mut other_attribute = with(None, true, json!({"image": "gradient"}));
        other_attribute.raw["scope"]["attribute"] = json!("border");
        let mut other_item = with(None, true, json!({"image": "gradient"}));
        other_item.raw["scope"]["itemPosition"] = json!("first");
        for base in [
            with(None, true, json!({"image": "user"})),
            with(None, true, json!({"image": "gradient", "tone": "a"})),
            with(None, true, json!({"image": "gradient", "state": ["hover"]})),
            with(None, false, json!({"image": "gradient"})),
            other_item,
        ] {
            for order in [false, true] {
                let mut recs = stops();
                if order {
                    recs.insert(0, base.clone());
                } else {
                    recs.push(base.clone());
                }
                let d = run_with(sel(), recs);
                assert_eq!(d.len(), 1, "{d:?}");
            }
        }
        // A base on another attribute is not matched by a selector that names its own.
        let named =
            structured(json!({"property": "color", "part": "box", "attribute": "background"}));
        let mut stops = stops();
        stops
            .iter_mut()
            .for_each(|r| r.raw["scope"]["attribute"] = json!("background"));
        stops.push(other_attribute);
        let d = run_with(named, stops);
        assert_eq!(d.len(), 1, "{d:?}");
        // A base on another attribute or part is another identity: it hides no stop.
        for (field, value) in [("attribute", "border"), ("between", "other")] {
            let mut stops = self::stops_for_cover();
            stops
                .iter_mut()
                .for_each(|r| r.raw["scope"]["attribute"] = json!("background"));
            let mut base = with(None, true, json!({"image": "gradient"}));
            base.raw["scope"]["attribute"] = json!("background");
            base.raw["scope"][field] = json!(value);
            stops.push(base);
            let d = run_with(
                structured(json!({"property": "color", "part": "box"})),
                stops,
            );
            assert_eq!(d.len(), 1, "{field}: {d:?}");
        }
        // The same option space stands in.
        let mut recs = self::stops_for_cover();
        recs.push(with(None, true, json!({"image": "gradient"})));
        assert!(run_with(sel(), recs).is_empty());
    }

    fn stops_for_cover() -> Vec<RelationshipRecord> {
        (1..=2)
            .map(|n| {
                let mut r = bound("color", Some("box"));
                r.raw["scope"]["options"] = json!({"image": "gradient"});
                r.raw["scope"]["ordinal"] = json!(n);
                r
            })
            .collect()
    }
}
