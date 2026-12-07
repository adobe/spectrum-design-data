// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-135: relationship-endpoint-is-declared-part
//!
//! Warning. An endpoint word of a live relationship record, `scope.between.from` and `.to`, or, for
//! a record with no `scope.between`, the "X to Y" words of its `context` bracket, SHOULD be a part
//! the record's component declares in its anatomy (`crate::endpoint_words`). An axis word (`edge`,
//! `top edge`) and a registry alias of a declared part resolve. A deprecated record
//! (`lifecycle.deprecatedIn`) is a frozen archive and is skipped, and so is a record whose component
//! is unknown or declares no anatomy. Held at a baseline by `tests/recipe_lint_baseline.rs`.

use crate::endpoint_words::{declared_parts, unresolved_words};
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{is_deprecated, warning};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-135"
    }

    fn name(&self) -> &'static str {
        "relationship-endpoint-is-declared-part"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        ctx.graph
            .relationships
            .iter()
            .filter(|r| !is_deprecated(r))
            .filter_map(|r| {
                let component = r.raw.pointer("/scope/component")?.as_str()?;
                let parts = declared_parts(&ctx.graph.components, component)?;
                let words = unresolved_words(ctx.registry, &parts, &r.raw);
                if words.is_empty() {
                    return None;
                }
                let (path, noun) = if r.raw.pointer("/scope/between").is_some() {
                    ("scope/between", "scope.between")
                } else {
                    ("context", "context")
                };
                Some(warning(
                    self.id(),
                    r,
                    path,
                    format!(
                        "Relationship record {} names {} '{}' in its {noun}, which {} declared anatomy part{} of component '{component}'",
                        r.index,
                        if words.len() == 1 { "endpoint" } else { "endpoints" },
                        words.join("', '"),
                        if words.len() == 1 { "is not a" } else { "are not" },
                        if words.len() == 1 { "" } else { "s" },
                    ),
                ))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use crate::registry::RegistryData;
    use crate::validate::rule::{ValidationContext, ValidationRule};
    use crate::validate::rules::visual_util::test_util::graph;

    use super::Rule;

    fn diagnostics_with(anatomy: Value, rec: Value) -> Vec<crate::report::Diagnostic> {
        let mut raw = json!({"scope": {"component": "x", "property": "space-between",
            "between": {"from": "icon", "to": "label"}}, "$ref": "t"});
        for (k, v) in rec.as_object().unwrap() {
            raw[k] = v.clone();
        }
        let g = graph(
            json!({"name": "x", "anatomy": anatomy}),
            vec![raw],
            vec![],
            vec![],
        );
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        Rule.validate(&ctx)
    }

    fn parts() -> Value {
        json!([{"name": "container"}, {"name": "icon"}, {"name": "label"}])
    }

    fn count(rec: Value) -> usize {
        diagnostics_with(parts(), rec).len()
    }

    #[test]
    fn the_name_is_the_one_in_rules_yaml() {
        let yaml = include_str!("../../../../../packages/design-data-spec/rules/rules.yaml");
        let at = yaml.find("id: SPEC-135").unwrap();
        let line = yaml[at..].lines().nth(1).unwrap().trim();
        assert_eq!(line, format!("name: {}", Rule.name()));
        assert_eq!(Rule.id(), "SPEC-135");
    }

    #[test]
    fn declared_parts_pass() {
        assert_eq!(count(json!({})), 0);
    }

    #[test]
    fn an_undeclared_between_endpoint_warns() {
        let d = diagnostics_with(
            parts(),
            json!({"scope": {"component": "x", "between": {"from": "icon", "to": "text"}}}),
        );
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].instance_path.as_deref(), Some("/0/scope/between"));
        assert!(d[0].message.contains("endpoint 'text'"));
        assert!(d[0].message.contains(
            "'text' in its scope.between, which is not a declared anatomy part of component 'x'"
        ));
        let d = diagnostics_with(
            parts(),
            json!({"scope": {"component": "x", "between": {"from": "a-b", "to": "text"}}}),
        );
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains(
            "'a-b', 'text' in its scope.between, which are not declared anatomy parts of"
        ));
    }

    #[test]
    fn a_half_between_checks_the_endpoint_it_has() {
        let one = |k: &str, w: &str| json!({"scope": {"component": "x", "between": {k: w}}});
        assert_eq!(count(one("from", "text")), 1);
        assert_eq!(count(one("to", "text")), 1);
        assert_eq!(count(one("to", "icon")), 0);
    }

    #[test]
    fn an_axis_word_resolves() {
        for w in [
            "top-edge",
            "edge",
            "start-edge",
            "top/bottom-edge",
            "top-bottom-edge",
            "row",
        ] {
            let rec = json!({"scope": {"component": "x", "between": {"from": w, "to": "icon"}}});
            assert_eq!(count(rec), 0, "{w}");
        }
    }

    #[test]
    fn an_alias_of_a_declared_part_resolves() {
        let (alias, canonical) = ("alert-icon", "icon");
        assert_eq!(
            RegistryData::embedded().anatomy_alias(alias),
            Some(canonical)
        );
        let anatomy = json!([{"name": canonical}]);
        let rec = json!({"scope": {"component": "x", "between": {"from": alias, "to": canonical}}});
        assert_eq!(diagnostics_with(anatomy, rec.clone()).len(), 0);
        assert_eq!(diagnostics_with(json!([{"name": "zzz"}]), rec).len(), 1);
    }

    #[test]
    fn a_context_bracket_is_read_when_there_is_no_between() {
        let ctx = |c: &str| json!({"scope": {"component": "x", "property": "space-between"}, "context": c});
        let d = diagnostics_with(parts(), ctx("Spacing (icon to header)"));
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].instance_path.as_deref(), Some("/0/context"));
        assert!(d[0].message.contains("in its context"));
        assert_eq!(count(ctx("Spacing (icon to label)")), 0);
        assert_eq!(count(ctx("Spacing (header to body, body to footer)")), 1);
        assert_eq!(count(ctx("Spacing (top/bottom edge)")), 0);
        assert_eq!(count(ctx("Spacing (top edge to icon)")), 0);
        assert_eq!(count(ctx("Spacing (action button to label)")), 1);
        assert_eq!(count(ctx("Spacing")), 0);
    }

    #[test]
    fn the_legacy_options_shape_is_not_read() {
        let rec = json!({"scope": {"component": "x", "options": {"from": "text", "to": "icon"}},
            "context": "Spacing (text to icon)"});
        assert_eq!(count(rec), 0);
    }

    #[test]
    fn a_deprecated_record_is_skipped() {
        let bad = json!({"scope": {"component": "x", "between": {"from": "icon", "to": "text"}}});
        let mut dep = bad.clone();
        dep["lifecycle"] = json!({"deprecatedIn": "3.0.0"});
        assert_eq!(count(dep), 0);
        let mut live = bad;
        live["lifecycle"] = json!({"deprecatedIn": null});
        assert_eq!(count(live), 1);
    }

    #[test]
    fn a_component_without_visible_anatomy_is_skipped() {
        let rec = json!({"scope": {"component": "x", "between": {"from": "icon", "to": "text"}}});
        assert_eq!(diagnostics_with(json!([]), rec.clone()).len(), 0);
        assert_eq!(diagnostics_with(Value::Null, rec).len(), 0);
        let other = json!({"scope": {"component": "y", "between": {"from": "icon", "to": "text"}}});
        assert_eq!(count(other), 0);
    }

    #[test]
    fn a_generic_term_the_component_does_not_declare_warns() {
        let rec = json!({"scope": {"component": "x", "between": {"from": "icon", "to": "label"}}});
        let d = diagnostics_with(json!([{"name": "container"}, {"name": "label"}]), rec);
        assert_eq!(d.len(), 1);
    }
}
