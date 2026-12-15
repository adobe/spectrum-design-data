// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-009: name-field-enum-sync
//!
//! Semantic name-object fields with a backing registry vocabulary SHOULD use
//! values from that registry. The set of checked fields is derived from the
//! field catalog (`packages/design-data/fields/`) — fields with
//! `validation: "advisory"` and a non-null registry are checked here.
//!
//! This is a warning-only rule. `property` is included (advisory registry added
//! in #941) and checked here like any other advisory field. Fields excluded from
//! this check:
//! - `colorScheme`, `scale`, `contrast` — mode-set fields, validated by SPEC-005/SPEC-008
//!
//! Per Proposal 006, `state` is an ordered array of atomic state ids (e.g.
//! `["selected", "hover"]`) rather than a single string — each element is checked
//! against the registry independently.

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-009"
    }

    fn name(&self) -> &'static str {
        "name-field-enum-sync"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut diags = Vec::new();

        for record in ctx.graph.tokens.values() {
            let name_obj = match record.raw.get("name").and_then(|v| v.as_object()) {
                Some(n) => n,
                None => continue,
            };

            for &field in ctx.registry.advisory_fields() {
                let registry_set = match ctx.registry.for_field(field) {
                    Some(s) => s,
                    None => continue,
                };

                // `state` (Proposal 006) is an ordered array of atomic ids; every
                // other advisory field is a single string.
                let values: Vec<&str> = if field == "state" {
                    match name_obj.get(field).and_then(|v| v.as_array()) {
                        Some(arr) => arr.iter().filter_map(|v| v.as_str()).collect(),
                        None => continue,
                    }
                } else {
                    match name_obj.get(field).and_then(|v| v.as_str()) {
                        Some(v) => vec![v],
                        None => continue,
                    }
                };

                for value in values {
                    if registry_set.contains(value) {
                        continue;
                    }

                    diags.push(Diagnostic {
                        file: record.file.clone(),
                        token: Some(record.name.clone()),
                        rule_id: Some("SPEC-009".into()),
                        severity: Severity::Warning,
                        message: format!(
                            "name.{field} value \"{value}\" is not in the spectrum-design-data \
                             registry/{field} vocabulary"
                        ),
                        instance_path: Some(format!("/name/{field}")),
                        schema_path: None,
                    });
                }
            }
        }

        diags
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::json;

    use crate::graph::TokenGraph;
    use crate::validate::relational::diagnostics_for_rule;

    #[test]
    fn valid_component_no_warning() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "component": "button"}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn unknown_component_warns() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "component": "nonexistent-widget"}, "value": "#fff"}),
        )]);
        let diags = diagnostics_for_rule(&g, "SPEC-009");
        assert_eq!(diags.len(), 1);
        assert!(diags[0].message.contains("nonexistent-widget"));
        assert!(diags[0].message.contains("component"));
    }

    #[test]
    fn foundation_behavior_fields_validate_known_terms_and_only_warn_on_unknown() {
        for (tier, field, good, bad) in [
            ("primitive", "renderingBehavior", "transparent", "opaque"),
            ("semantic", "modeBehavior", "static", "dynamic"),
        ] {
            let mk = |term: &str| {
                TokenGraph::from_pairs(vec![(
                    "t".into(),
                    PathBuf::from("a.tokens.json"),
                    json!({"tokenTier": tier, "name": {"property": "color", "colorFamily": "blue", field: term}, "value": "#fff"}),
                )])
            };
            assert!(diagnostics_for_rule(&mk(good), "SPEC-009").is_empty());
            for rule in ["SPEC-042", "SPEC-102"] {
                assert!(diagnostics_for_rule(&mk(good), rule).is_empty());
            }
            let diags = diagnostics_for_rule(&mk(bad), "SPEC-009");
            assert_eq!(diags.len(), 1);
            assert!(diags[0].message.contains(bad));
            assert_eq!(diags[0].severity, crate::report::Severity::Warning);
        }
    }

    #[test]
    fn valid_state_no_warning() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "state": ["hover"]}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn valid_object_no_warning() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "object": "background"}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn anatomy_background_warns_after_split() {
        // "background" was moved from anatomy to token-objects — using it as
        // anatomy should produce a warning.
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "anatomy": "background"}, "value": "#fff"}),
        )]);
        let diags = diagnostics_for_rule(&g, "SPEC-009");
        assert_eq!(diags.len(), 1);
        assert!(diags[0].message.contains("anatomy"));
    }

    #[test]
    fn no_enum_fields_no_warning() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color"}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn property_unknown_value_warns() {
        // "property" now has an advisory registry; unknown values trigger SPEC-009.
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "some-custom-css-thing"}, "value": "10px"}),
        )]);
        assert!(!diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn property_known_value_no_warning() {
        // Values in property-terms.json must not produce a SPEC-009 warning.
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color"}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn mode_set_fields_not_checked() {
        // colorScheme, scale, contrast are validated by SPEC-005/008, not here.
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "colorScheme": "nonexistent"}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn compound_state_of_known_segments_no_warning() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "state": ["selected", "hover"]}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn compound_state_with_hyphenated_segment_no_warning() {
        // "keyboard-focus" (aliased as "key-focus") is itself a single registry
        // value and stays a single array element — not split into "key" + "focus".
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "state": ["selected", "key-focus"]}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn compound_state_with_pressed_alias_no_warning() {
        // "pressed" is a registered alias of the foundation "active" state and
        // must resolve as a recognized value, not warn as an opaque string.
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "state": ["selected", "pressed"]}, "value": "#fff"}),
        )]);
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn compound_state_with_unknown_segment_warns() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "state": ["selected", "nonexistent"]}, "value": "#fff"}),
        )]);
        let diags = diagnostics_for_rule(&g, "SPEC-009");
        assert_eq!(diags.len(), 1);
        assert!(diags[0].message.contains("nonexistent"));
    }

    #[test]
    fn multiple_unknown_fields_multiple_warnings() {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "color", "component": "nope", "state": ["nah"]}, "value": "#fff"}),
        )]);
        let diags = diagnostics_for_rule(&g, "SPEC-009");
        assert_eq!(diags.len(), 2);
    }

    #[test]
    fn rules_read_the_graph_registry_not_the_embedded_one() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data/registry/states.json");
        let mut states: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        states["values"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id": "zzz-extra-state"}));
        let text = states.to_string();
        let registry = crate::registry::RegistryData::from_sources(&|stem| {
            (stem == "states").then(|| text.clone())
        });

        let pairs = || {
            vec![(
                "t".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "color", "state": ["zzz-extra-state"]}, "value": "#fff"}),
            )]
        };
        let embedded_graph = TokenGraph::from_pairs(pairs());
        assert_eq!(diagnostics_for_rule(&embedded_graph, "SPEC-009").len(), 1);

        let mut graph = TokenGraph::from_pairs(pairs());
        graph.set_registry(std::sync::Arc::new(registry));
        assert!(diagnostics_for_rule(&graph, "SPEC-009").is_empty());
    }

    #[test]
    fn a_state_the_manifest_adds_to_the_registry_does_not_warn() {
        let token = || {
            vec![(
                "t".to_string(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "color", "state": ["long-pressed"]}, "value": "#fff"}),
            )]
        };
        let mut plain = TokenGraph::from_pairs(token());
        plain.apply_platform_manifest(&json!({})).unwrap();
        assert_eq!(diagnostics_for_rule(&plain, "SPEC-009").len(), 1);

        let mut g = TokenGraph::from_pairs(token());
        g.apply_platform_manifest(&json!({"extensions": {"registry": {"states": [
            {"id": "long-pressed", "label": "Long pressed"}
        ]}}}))
        .unwrap();
        assert!(diagnostics_for_rule(&g, "SPEC-009").is_empty());
    }

    #[test]
    fn inline_terms_for_a_registry_with_data_are_applied_or_refused_when_malformed() {
        let mut g = TokenGraph::from_pairs(vec![]);
        g.apply_platform_manifest(&json!({"extensions": {"registry": {
            "behavior-exemptions": [{"id": "x", "label": "X", "reason": "static-text"}]
        }}}))
        .unwrap();
        assert_eq!(g.registry().behavior_exemption("x"), Some("static-text"));
        let e = TokenGraph::from_pairs(vec![])
            .apply_platform_manifest(&json!({"extensions": {"registry": {
                "facets": [{"id": "x", "label": "X"}]
            }}}))
            .unwrap_err()
            .to_string();
        assert!(e.contains("registry \"facets\": facet 'x' needs"), "{e}");
    }
}
