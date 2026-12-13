// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-138: behavior-key-registered
//!
//! Error. A key a behavior names is a registered keyboard key (`keyboard-keys.json`): the `key` of
//! a binding in a platform's key bindings file, and the `input.key` of a step in a contract
//! vector. The schema accepts any string, so a dataset can add a key to its registry.

use serde_json::Value;

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-138"
    }

    fn name(&self) -> &'static str {
        "behavior-key-registered"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let keys = ctx.registry.keyboard_keys();
        let mut out = Vec::new();
        let mut check = |file: &std::path::Path,
                         path: String,
                         key: Option<&Value>,
                         owner: String| {
            if let Some(k) = key.and_then(Value::as_str).filter(|k| !keys.contains(*k)) {
                out.push(Diagnostic {
                    file: file.to_path_buf(),
                    token: None,
                    rule_id: Some("SPEC-138".to_string()),
                    severity: Severity::Error,
                    message: format!("{owner} names key '{k}', which is not in keyboard-keys.json"),
                    instance_path: Some(path),
                    schema_path: None,
                });
            }
        };
        for b in &ctx.graph.behavior_bindings {
            for (role, r) in b
                .raw
                .get("roles")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                for (i, binding) in r
                    .get("keyboard")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .enumerate()
                {
                    check(
                        &b.file,
                        format!("/roles/{role}/keyboard/{i}/key"),
                        binding.get("key"),
                        format!("Key bindings of platform '{}' role '{role}'", b.platform),
                    );
                }
            }
        }
        for b in &ctx.graph.behaviors {
            for (v, vector) in b
                .raw
                .get("vectors")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .enumerate()
            {
                for (s, step) in vector
                    .get("steps")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .enumerate()
                {
                    check(
                        &b.file,
                        format!("/vectors/{v}/steps/{s}/input/key"),
                        step.pointer("/input/key"),
                        format!("Behavior contract of '{}' vector {v} step {s}", b.component),
                    );
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::{json, Value};

    use super::Rule;
    use crate::graph::BehaviorBindingsRecord;
    use crate::registry::{test_registry_with, RegistryData};
    use crate::validate::rule::{ValidationContext, ValidationRule};
    use crate::validate::rules::behavior_util::test_util::graph;

    fn run(key: &str, registry: &RegistryData) -> Vec<String> {
        let mut g = graph(vec![]);
        g.behavior_bindings.push(BehaviorBindingsRecord {
            platform: "web".into(),
            file: PathBuf::from("behaviors/bindings/web.json"),
            raw: json!({"platform": "web", "roles": {"switch": {"keyboard": [{"key": key, "down": "press-start"}]}}}),
        });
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
    fn a_registered_key_passes_and_an_unknown_one_errors() {
        assert!(run("Space", RegistryData::embedded()).is_empty());
        let m = run("F13", RegistryData::embedded());
        assert_eq!(m.len(), 1, "{m:?}");
        assert!(m[0].contains("key 'F13'") && m[0].contains("keyboard-keys.json"));
    }

    #[test]
    fn a_dataset_that_registers_the_key_makes_it_legal() {
        let r = test_registry_with("keyboard-keys", json!({"id": "F13", "label": "F13"}));
        assert!(run("F13", &r).is_empty());
    }

    #[test]
    fn a_contract_vector_key_is_checked() {
        let mut b = crate::validate::rules::behavior_util::test_util::good();
        b["vectors"] =
            json!([{"name": "v", "steps": [{"input": {"key": "Nope", "phase": "down"}}]}]);
        let g = graph(vec![b]);
        let m = crate::validate::rules::behavior_util::test_util::run(&Rule, &g);
        assert!(m.len() == 1 && m[0].contains("key 'Nope'"), "{m:?}");
        let _: Value = json!(null);
    }
}
