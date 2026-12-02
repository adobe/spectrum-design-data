// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
//! SPEC-127: behavior-value-well-formed
//!
//! Error. A behavior contract's `value` names the one option the user changes through
//! interaction. It MUST be listed in `state`, and a contract with a `range` or `ranges` block
//! MUST NOT declare it (the range's `value` marks the bound option).

use serde_json::Value;

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::behavior_util::state_ids;

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-127"
    }

    fn name(&self) -> &'static str {
        "behavior-value-well-formed"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for b in &ctx.graph.behaviors {
            let Some(value) = b.raw.get("value").and_then(Value::as_str) else {
                continue;
            };
            let mut problem = |msg: String| {
                out.push(Diagnostic {
                    file: b.file.clone(),
                    token: None,
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message: format!("Behavior contract of '{}' {msg}", b.component),
                    instance_path: Some("/value".to_string()),
                    schema_path: None,
                });
            };
            if !state_ids(b).contains(value) {
                problem(format!(
                    "has a `value` naming '{value}', which is not in `state`"
                ));
            }
            if b.raw.get("range").is_some() || b.raw.get("ranges").is_some() {
                problem("has a `value` and a `range` or `ranges` block: the range's `value` is the bound option".into());
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::Rule;
    use crate::validate::rules::behavior_util::test_util::{good, graph, run};

    fn check(edit: impl FnOnce(&mut serde_json::Value)) -> Vec<String> {
        let mut c = good();
        edit(&mut c);
        run(&Rule, &graph(vec![c]))
    }

    #[test]
    fn a_value_in_state_is_clean() {
        assert!(check(|_| {}).is_empty());
        assert!(check(|c| c["value"] = json!("isSelected")).is_empty());
    }

    #[test]
    fn flags_a_value_outside_state() {
        let m = check(|c| c["value"] = json!("isGhost"));
        assert!(
            m.iter()
                .any(|m| m.contains("'isGhost', which is not in `state`")),
            "{m:?}"
        );
    }

    #[test]
    fn flags_a_value_beside_a_range() {
        for key in ["range", "ranges"] {
            let m = check(|c| {
                c["value"] = json!("isSelected");
                c[key] = if key == "range" {
                    json!({ "value": "isSelected" })
                } else {
                    json!({ "x": { "value": "isSelected" } })
                };
            });
            assert!(
                m.iter().any(|m| m.contains("`range` or `ranges` block")),
                "{key}: {m:?}"
            );
        }
    }

    #[test]
    fn diagnostics_are_errors() {
        use crate::report::Severity;
        use crate::validate::rule::{ValidationContext, ValidationRule};
        let mut c = good();
        c["value"] = json!("isGhost");
        let g = graph(vec![c]);
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: crate::registry::RegistryData::embedded(),
            manifest: None,
        };
        let d = Rule.validate(&ctx);
        assert!(!d.is_empty());
        assert!(d.iter().all(|d| matches!(d.severity, Severity::Error)));
    }
}
