// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-133: manifest-include-name-matches
//!
//! Error. A manifest `includeNames` entry that matches no foundation token legacy key or
//! relationship uuid, so a typo or a renamed record cannot silently drop what a platform ships.

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-133"
    }

    fn name(&self) -> &'static str {
        "manifest-include-name-matches"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        ctx.graph
            .unmatched_include_names(manifest)
            .into_iter()
            .map(|(kind, index, name)| Diagnostic {
                file: std::path::PathBuf::from(
                    manifest
                        .get("includeNamesFile")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or("manifest.json"),
                ),
                token: None,
                rule_id: Some(self.id().to_string()),
                severity: Severity::Error,
                message: crate::graph::include_name_message(kind, index, &name),
                // Inside a names file there is no `includeNames` wrapper.
                instance_path: Some(if manifest.get("includeNamesFile").is_some() {
                    format!("/{kind}/{index}")
                } else {
                    format!("/includeNames/{kind}/{index}")
                }),
                schema_path: None,
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use serde_json::json;

    use crate::validate::rules::run_rules;
    use crate::validate::rules::visual_util::test_util::graph;

    #[test]
    fn an_include_name_matching_nothing_is_an_error_and_not_also_spec082() {
        let g = graph(
            json!({ "name": "button", "anatomy": [{ "name": "container" }] }),
            vec![],
            vec![],
            vec![],
        );
        let m = json!({ "platform": "p", "includeNames": {
            "tokens": ["nope-color"], "relationships": ["u-1"] } });
        let diags = run_rules(&g, &HashSet::new(), Some(&m));
        let ids: Vec<_> = diags
            .iter()
            .filter(|d| matches!(d.rule_id.as_deref(), Some("SPEC-133" | "SPEC-082")))
            .map(|d| d.rule_id.clone().unwrap())
            .collect();
        assert_eq!(ids, vec!["SPEC-133", "SPEC-133"]);
        let ok = json!({ "platform": "p", "includeNames": { "tokens": [] } });
        assert!(run_rules(&g, &HashSet::new(), Some(&ok))
            .iter()
            .all(|d| d.rule_id.as_deref() != Some("SPEC-133")));
    }
}
