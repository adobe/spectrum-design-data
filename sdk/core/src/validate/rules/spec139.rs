// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-139: guideline-category-registered
//!
//! Error. A guideline's `category` is a registered guideline category
//! (`guideline-categories.json`). The schema accepts any string, so a dataset can add a category.

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-139"
    }

    fn name(&self) -> &'static str {
        "guideline-category-registered"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let categories = ctx.registry.guideline_categories();
        ctx.graph
            .guidelines
            .iter()
            .filter_map(|g| {
                let c = g.raw.get("category")?.as_str()?;
                (!categories.contains(c)).then(|| Diagnostic {
                    file: g.file.clone(),
                    token: None,
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message: format!(
                        "Guideline '{}' has category '{c}', which is not in guideline-categories.json",
                        g.name
                    ),
                    instance_path: Some("/category".to_string()),
                    schema_path: None,
                })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::json;

    use super::Rule;
    use crate::graph::{GuidelineRecord, TokenGraph};
    use crate::registry::{test_registry_with, RegistryData};
    use crate::validate::rule::{ValidationContext, ValidationRule};

    fn run(category: &str, registry: &RegistryData) -> Vec<String> {
        let mut g = TokenGraph::from_records(vec![]);
        g.guidelines = vec![GuidelineRecord {
            name: "colors".into(),
            file: PathBuf::from("guidelines/colors.json"),
            raw: json!({"name": "colors", "category": category}),
        }];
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
    fn a_registered_category_passes_and_an_unknown_one_errors() {
        assert!(run("designing", RegistryData::embedded()).is_empty());
        let m = run("marketing", RegistryData::embedded());
        assert_eq!(m.len(), 1, "{m:?}");
        assert!(m[0].contains("category 'marketing'"));
    }

    #[test]
    fn a_dataset_that_registers_the_category_makes_it_legal() {
        let r = test_registry_with(
            "guideline-categories",
            json!({"id": "marketing", "label": "Marketing"}),
        );
        assert!(run("marketing", &r).is_empty());
    }
}
