// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-131: relationship-property-not-deprecated
//!
//! Warning. A relationship's `scope.property` MUST NOT be a property term the registry flags
//! `deprecated: true` (`registry/property-terms.json`). Tokens keep a deprecated term in
//! `name.property` while a legacy name needs it; a relationship is the new data and names the
//! replacement. A deprecated record (`lifecycle.deprecatedIn`) is a frozen archive and is skipped. Held at a baseline by `tests/recipe_lint_baseline.rs`.

use serde_json::Value;

use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{is_deprecated, warning};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-131"
    }

    fn name(&self) -> &'static str {
        "relationship-property-not-deprecated"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        ctx.graph
            .relationships
            .iter()
            .filter(|r| !is_deprecated(r))
            .filter_map(|r| {
                let p = r.raw.pointer("/scope/property").and_then(Value::as_str)?;
                ctx.registry.is_deprecated_property(p).then(|| {
                    warning(
                        self.id(),
                        r,
                        "scope/property",
                        format!(
                            "Relationship record {} has scope.property '{p}', which the registry marks deprecated",
                            r.index
                        ),
                    )
                })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::registry::RegistryData;
    use crate::validate::rule::{ValidationContext, ValidationRule};
    use crate::validate::rules::visual_util::test_util::graph;

    use super::Rule;

    fn count(registry: &RegistryData, property: &str) -> usize {
        let g = graph(
            json!({"name": "x"}),
            vec![json!({"scope": {"component": "x", "property": property}, "$ref": "t"})],
            vec![],
            vec![],
        );
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry,
            manifest: None,
        };
        Rule.validate(&ctx).len()
    }

    #[test]
    fn a_deprecated_property_term_warns() {
        let registry = RegistryData::embedded().with_deprecated_property("background-color");
        assert_eq!(count(&registry, "background-color"), 1);
    }

    #[test]
    fn a_live_property_term_passes() {
        let registry = RegistryData::embedded().with_deprecated_property("background-color");
        assert_eq!(count(&registry, "color"), 0);
        assert_eq!(count(&registry, "gap"), 0);
    }

    #[test]
    fn a_deprecated_record_is_skipped() {
        let registry = RegistryData::embedded().with_deprecated_property("background-color");
        let g = graph(
            json!({"name": "x"}),
            vec![
                json!({"scope": {"component": "x", "property": "background-color"}, "$ref": "t", "lifecycle": {"deprecatedIn": "3.0.0"}}),
            ],
            vec![],
            vec![],
        );
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: &registry,
            manifest: None,
        };
        assert!(Rule.validate(&ctx).is_empty());
    }

    #[test]
    fn the_shipped_registry_flags_the_color_property_terms() {
        assert_eq!(count(RegistryData::embedded(), "background-color"), 1);
        assert_eq!(count(RegistryData::embedded(), "border-color"), 1);
        assert_eq!(count(RegistryData::embedded(), "color"), 0);
    }
}
