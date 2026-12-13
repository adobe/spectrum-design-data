// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-140: icon-set-registered
//!
//! Error. The `set` of an icon a recipe part references (`icon.set`) is a registered icon set
//! (`icon-sets.json`). The schema accepts any string, so a dataset can add a set. Whether the set
//! is loaded and has the icon is SPEC-085's check.

use serde_json::Value;

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-140"
    }

    fn name(&self) -> &'static str {
        "icon-set-registered"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let sets = ctx.registry.icon_sets();
        let mut out = Vec::new();
        for v in &ctx.graph.visuals {
            for (id, part) in v
                .raw
                .get("parts")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                let Some(set) = part.pointer("/icon/set").and_then(Value::as_str) else {
                    continue;
                };
                if !sets.contains(set) {
                    out.push(Diagnostic {
                        file: v.file.clone(),
                        token: None,
                        rule_id: Some(self.id().to_string()),
                        severity: Severity::Error,
                        message: format!(
                            "Part '{id}' of '{}' names icon set '{set}', which is not in icon-sets.json",
                            v.component
                        ),
                        instance_path: Some(format!("/parts/{id}/icon/set")),
                        schema_path: None,
                    });
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::json;

    use super::Rule;
    use crate::graph::{Layer, TokenGraph, VisualRecord};
    use crate::registry::{test_registry_with, RegistryData};
    use crate::validate::rule::{ValidationContext, ValidationRule};

    fn run(set: &str, registry: &RegistryData) -> Vec<String> {
        let g = TokenGraph::from_records(vec![]).with_visuals(vec![VisualRecord {
            component: "x".into(),
            file: PathBuf::from("visuals/x.json"),
            raw: json!({"component": "x", "parts": {"i": {"kind": "icon", "icon": {"set": set, "name": "a"}}}}),
            layer: Layer::Foundation,
        }]);
        let names = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &names,
            registry,
            manifest: None,
        };
        Rule.validate(&ctx).into_iter().map(|d| d.message).collect()
    }

    #[test]
    fn a_registered_set_passes_and_an_unknown_one_errors() {
        assert!(run("workflow", RegistryData::embedded()).is_empty());
        let m = run("brand", RegistryData::embedded());
        assert_eq!(m.len(), 1, "{m:?}");
        assert!(m[0].contains("icon set 'brand'"));
    }

    #[test]
    fn a_dataset_that_registers_the_set_makes_it_legal() {
        let r = test_registry_with("icon-sets", json!({"id": "brand", "label": "Brand"}));
        assert!(run("brand", &r).is_empty());
    }
}
