// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-137: scale-index-integer
//!
//! A token name object's `scaleIndex` is an integer. The token schema enforces it for
//! `extensions/` fragments; this rule also covers the foundation tokens, which never pass
//! through that schema.

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-137"
    }

    fn name(&self) -> &'static str {
        "scale-index-integer"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out: Vec<Diagnostic> = ctx
            .graph
            .tokens
            .values()
            .filter_map(|t| {
                let v = t.raw.pointer("/name/scaleIndex")?;
                if v.is_i64() || v.is_u64() {
                    return None;
                }
                Some(Diagnostic {
                    file: t.file.clone(),
                    token: Some(t.name.clone()),
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message: format!("name.scaleIndex must be an integer, found {v}"),
                    instance_path: None,
                    schema_path: None,
                })
            })
            .collect();
        out.sort_by(|a, b| (&a.file, &a.token).cmp(&(&b.file, &b.token)));
        out
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::graph::TokenGraph;
    use crate::registry::RegistryData;
    use crate::validate::rules::default_rules;

    fn run(v: serde_json::Value, rules: &[Box<dyn ValidationRule>]) -> usize {
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            "t.json".into(),
            json!({"name": {"property": "color", "scaleIndex": v}, "value": "#fff", "uuid": "u"}),
        )]);
        let ex = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &ex,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        rules.iter().flat_map(|r| r.validate(&ctx)).count()
    }

    #[test]
    fn integer_passes_text_and_fraction_fail() {
        let all = default_rules();
        let only: Vec<_> = all.into_iter().filter(|r| r.id() == "SPEC-137").collect();
        assert_eq!(run(json!(100), &only), 0);
        assert_eq!(run(json!("100"), &only), 1);
        assert_eq!(run(json!("abc"), &only), 1);
        assert_eq!(run(json!(100.5), &only), 1);
        assert_eq!(run(json!(100), &[]), 0);
        assert_eq!(run(json!("100"), &[]), 0, "disabled rule finds nothing");
    }
}
