// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-132: manifest-override-matches-a-token
//!
//! Warning. A manifest `overrides[]` entry applies after `include` and `exclude`. One whose
//! target matches no token at that point does nothing, most often because `exclude` removed
//! its target. Silent when the manifest cannot apply (SPEC-082 reports that) or has no overrides.

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-132"
    }

    fn name(&self) -> &'static str {
        "manifest-override-matches-a-token"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let Some(manifest) = ctx.manifest else {
            return vec![];
        };
        let Ok(applied) = ctx.graph.clone().apply_platform_manifest(manifest) else {
            return vec![];
        };
        applied
            .unmatched_overrides
            .into_iter()
            .map(|o| Diagnostic {
                file: std::path::PathBuf::from("manifest.json"),
                token: None,
                rule_id: Some(self.id().to_string()),
                severity: Severity::Warning,
                message: format!(
                    "Manifest overrides[{}] target {:?} matches no token after include, includeNames and exclude, so it has no effect (order: include, includeNames, exclude, overrides, extension tokens)",
                    o.index, o.target
                ),
                instance_path: Some(format!("/overrides/{}", o.index)),
                schema_path: None,
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use serde_json::{json, Value};

    use crate::validate::rules::run_rules;
    use crate::validate::rules::visual_util::test_util::graph;

    fn run(manifest: &Value) -> Vec<String> {
        let g = graph(
            json!({ "name": "button", "anatomy": [{ "name": "container" }] }),
            vec![],
            vec![],
            vec![],
        );
        run_rules(&g, &HashSet::new(), Some(manifest))
            .into_iter()
            .filter(|d| d.rule_id.as_deref() == Some("SPEC-132"))
            .map(|d| d.message)
            .collect()
    }

    #[test]
    fn an_override_matching_nothing_is_a_warning() {
        let m = json!({ "overrides": [{ "target": "property=nope", "value": "x" }] });
        let msgs = run(&m);
        assert_eq!(msgs.len(), 1, "{msgs:?}");
        assert!(msgs[0].contains("overrides[0]"), "{}", msgs[0]);
    }

    #[test]
    fn the_rule_is_registered() {
        assert!(crate::validate::rules::default_rules()
            .iter()
            .any(|r| r.id() == "SPEC-132"));
    }
}
