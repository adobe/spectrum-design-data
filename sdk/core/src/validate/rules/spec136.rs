// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-136: component-identities-structured
//!
//! Error. A live component (no `lifecycle.deprecatedIn`) MUST pass the L2 identity check of
//! `design-data status` (`crate::status::status_report`): no identity shared by records with
//! different authored contexts, and no live record without both `scope.part` and `scope.between`.
//! A deprecated component is a frozen archive and is skipped, and a value-only record (no `$ref`)
//! does not collide. A dataset loaded without a component catalog, and a component the catalog
//! does not declare, are not checked: whether the component is deprecated is unknown.

use crate::report::{Diagnostic, Severity};
use crate::status::status_report;
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-136"
    }

    fn name(&self) -> &'static str {
        "component-identities-structured"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let graph = ctx.graph;
        status_report(graph)
            .into_iter()
            .filter(|s| !s.deprecated && (s.colliding_identities > 0 || s.unstructured_records > 0))
            .filter_map(|s| {
                let file = graph
                    .components
                    .iter()
                    .find(|c| c.name == s.component)?
                    .file
                    .clone();
                Some(
                Diagnostic {
                    file,
                    token: None,
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message: format!(
                        "Component '{}' fails the L2 identity check: {} identit{} shared by records with different contexts, {} record{} with no scope.part and no scope.between",
                        s.component,
                        s.colliding_identities,
                        if s.colliding_identities == 1 { "y" } else { "ies" },
                        s.unstructured_records,
                        if s.unstructured_records == 1 { "" } else { "s" },
                    ),
                    instance_path: None,
                    schema_path: None,
                })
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

    fn rec(part: Option<&str>, context: &str, with_ref: bool) -> Value {
        let mut raw = json!({"scope": {"component": "x", "property": "gap"}, "context": context});
        if let Some(p) = part {
            raw["scope"]["part"] = json!(p);
        }
        if with_ref {
            raw["$ref"] = json!("t");
        }
        raw
    }

    fn run(component: Value, recs: Vec<Value>) -> Vec<crate::report::Diagnostic> {
        let g = graph(component, recs, vec![], vec![]);
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        Rule.validate(&ctx)
    }

    fn comp() -> Value {
        json!({"name": "x", "anatomy": [{"name": "label"}]})
    }

    #[test]
    fn the_name_is_the_one_in_rules_yaml() {
        let yaml = include_str!("../../../../../packages/design-data-spec/rules/rules.yaml");
        let at = yaml.find("id: SPEC-136").unwrap();
        let line = yaml[at..].lines().nth(1).unwrap().trim();
        assert_eq!(line, format!("name: {}", Rule.name()));
    }

    #[test]
    fn a_clean_component_passes() {
        assert!(run(comp(), vec![rec(Some("label"), "Spacing", true)]).is_empty());
    }

    #[test]
    fn a_collision_is_an_error_naming_the_component_and_counts() {
        let d = run(
            comp(),
            vec![
                rec(Some("label"), "Spacing", true),
                rec(Some("label"), "Width", true),
            ],
        );
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("Component 'x'"));
        assert!(d[0].message.contains("1 identity shared"));
        assert!(matches!(d[0].severity, crate::report::Severity::Error));
    }

    #[test]
    fn an_unstructured_record_is_an_error() {
        let d = run(comp(), vec![rec(None, "Spacing", true)]);
        assert_eq!(d.len(), 1);
        assert!(d[0].message.contains("1 record with no scope.part"));
    }

    #[test]
    fn a_deprecated_component_is_skipped() {
        let mut c = comp();
        c["lifecycle"] = json!({"deprecatedIn": "3.0.0"});
        let d = run(
            c,
            vec![
                rec(Some("label"), "Spacing", true),
                rec(Some("label"), "Width", true),
                rec(None, "Spacing", true),
            ],
        );
        assert!(d.is_empty());
    }

    #[test]
    fn a_dataset_without_a_component_catalog_is_not_checked() {
        let g = graph(
            json!({"name": "x", "anatomy": [{"name": "label"}]}),
            vec![rec(None, "Spacing", true)],
            vec![],
            vec![],
        );
        let mut g = g;
        g.components.clear();
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        assert!(Rule.validate(&ctx).is_empty());
    }

    #[test]
    fn an_undeclared_component_is_not_checked() {
        let mut g = graph(
            comp(),
            vec![
                rec(Some("label"), "Spacing", true),
                rec(Some("label"), "Width", true),
                rec(None, "Spacing", true),
            ],
            vec![],
            vec![],
        );
        for r in &mut g.relationships {
            r.raw["scope"]["component"] = json!("ghost");
        }
        assert!(!g.components.is_empty());
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        assert!(Rule.validate(&ctx).is_empty());
    }

    #[test]
    fn a_value_only_record_is_not_a_collision() {
        let d = run(
            comp(),
            vec![
                rec(Some("label"), "Spacing", true),
                rec(Some("label"), "Width", false),
            ],
        );
        assert!(d.is_empty());
    }
}
