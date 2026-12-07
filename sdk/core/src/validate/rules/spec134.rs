// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-134: relationship-context-matches-derived
//!
//! Warning. The `context` string of a live relationship record that has a `contextRole` and a
//! `scope.between` SHOULD equal the string derived from them (`crate::context_string`): the role
//! labels, then `(from to to)` with each endpoint's hyphens read as spaces. A record with no
//! derivable label is not checked, and a deprecated record (`lifecycle.deprecatedIn`) is a frozen
//! archive and is skipped. Held at a baseline by `tests/recipe_lint_baseline.rs`.

use crate::context_string::{classify, derive};
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{is_deprecated, warning};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-134"
    }

    fn name(&self) -> &'static str {
        "relationship-context-matches-derived"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        ctx.graph
            .relationships
            .iter()
            .filter(|r| !is_deprecated(r))
            .filter_map(|r| {
                let stored = r.raw.get("context")?.as_str()?;
                let derived = derive(ctx.registry, &r.raw)?;
                let kind = classify(stored, &derived)?;
                Some(warning(
                    self.id(),
                    r,
                    "context",
                    format!(
                        "Relationship record {} has context '{}', but contextRole and scope.between derive '{derived}' ({}); change the context together with any contextQualifier or contextPart that repeats its bracket",
                        r.index,
                        stored.trim(),
                        kind.as_str()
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

    fn diagnostics(rec: Value) -> Vec<crate::report::Diagnostic> {
        let mut raw = json!({"scope": {"component": "x", "property": "gap",
            "between": {"from": "icon", "to": "label"}}, "$ref": "t", "contextRole": ["spacing"]});
        for (k, v) in rec.as_object().unwrap() {
            raw[k] = v.clone();
        }
        let g = graph(json!({"name": "x"}), vec![raw], vec![], vec![]);
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        Rule.validate(&ctx)
    }

    fn count(rec: Value) -> usize {
        diagnostics(rec).len()
    }

    #[test]
    fn the_diagnostic_points_at_the_context() {
        let d = diagnostics(json!({"context": "Spacing (label to icon)"}));
        assert_eq!(d[0].instance_path.as_deref(), Some("/0/context"));
        assert!(d[0].message.contains("'Spacing (label to icon)'"));
        assert!(d[0]
            .message
            .contains("change the context together with any contextQualifier"));
        let d = diagnostics(json!({"context": "  Spacing (label to icon) "}));
        assert!(d[0].message.contains("context 'Spacing (label to icon)',"));
    }

    #[test]
    fn the_name_is_the_one_in_rules_yaml() {
        let yaml = include_str!("../../../../../packages/design-data-spec/rules/rules.yaml");
        let at = yaml.find("id: SPEC-134").unwrap();
        let line = yaml[at..].lines().nth(1).unwrap().trim();
        assert_eq!(line, format!("name: {}", Rule.name()));
        assert_eq!(Rule.id(), "SPEC-134");
    }

    #[test]
    fn a_matching_context_passes() {
        assert_eq!(count(json!({"context": "Spacing (icon to label)"})), 0);
    }

    #[test]
    fn a_differing_context_warns() {
        assert_eq!(count(json!({"context": "Spacing (label to icon)"})), 1);
        assert_eq!(count(json!({"context": "Spacing (start/end edges)"})), 1);
        assert_eq!(count(json!({"context": "Padding (icon to label)"})), 1);
        assert_eq!(count(json!({"context": "Spacing"})), 1);
    }

    #[test]
    fn a_record_with_no_label_is_skipped() {
        assert_eq!(
            count(json!({"context": "Anything", "contextRole": null})),
            0
        );
        assert_eq!(
            count(json!({"context": "Anything", "scope": {"component": "x", "property": "gap"}})),
            0
        );
        assert_eq!(
            count(
                json!({"context": "Anything", "scope": {"component": "x", "between": {"from": "icon"}}})
            ),
            0
        );
        assert_eq!(count(json!({})), 0);
    }

    #[test]
    fn a_deprecated_record_is_skipped() {
        let dep = json!({"context": "Nope", "lifecycle": {"deprecatedIn": "3.0.0"}});
        assert_eq!(count(dep), 0);
        let live = json!({"context": "Nope", "lifecycle": {"deprecatedIn": null}});
        assert_eq!(count(live), 1);
    }
}
