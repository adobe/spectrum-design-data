// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-137: name-field-value-type
//!
//! A token name object's field holds the JSON type its catalog declaration's `valueType` names:
//! `string`, `integer` or `array` (of strings, non-empty like the schema's `minItems: 1`). The token schema is wide for fields it does not
//! name, so this rule reports a wrong type for foundation fields and manifest-defined ones, in
//! the foundation and in `extensions/`. `scaleIndex` stays an integer even if absent from the catalog.

use serde_json::Value;

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};

fn expected(value_type: &str, v: &Value) -> Option<&'static str> {
    match value_type {
        "integer" if !(v.is_i64() || v.is_u64()) => Some("an integer"),
        "string" if !v.is_string() => Some("a string"),
        "array"
            if !v
                .as_array()
                .is_some_and(|a| !a.is_empty() && a.iter().all(Value::is_string)) =>
        {
            Some("a non-empty array of strings")
        }
        _ => None,
    }
}

/// The wrong-typed fields of a token name object against the field catalog, as
/// `(field, message)` pairs in key order. The one check SPEC-137 and the manifest diagnostics share.
pub fn name_field_problems(
    obj: &serde_json::Map<String, Value>,
    catalog: &crate::registry::FieldCatalog,
) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for (k, v) in obj {
        let vt = match catalog.get(k) {
            Some(e) => e.value_type.as_str(),
            None if k == "scaleIndex" => "integer",
            None => continue,
        };
        if let Some(want) = expected(vt, v) {
            out.push((k.clone(), format!("name.{k} must be {want}, found {v}")));
        }
    }
    out
}

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-137"
    }

    fn name(&self) -> &'static str {
        "name-field-value-type"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let catalog = ctx.registry.fields();
        let mut out = Vec::new();
        for t in ctx.graph.tokens.values() {
            let Some(obj) = t.raw.get("name").and_then(Value::as_object) else {
                continue;
            };
            for (k, message) in name_field_problems(obj, catalog) {
                out.push(Diagnostic {
                    file: t.file.clone(),
                    token: Some(t.name.clone()),
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message,
                    instance_path: Some(format!("/name/{k}")),
                    schema_path: None,
                });
            }
        }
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
    fn types_follow_the_catalog() {
        let all = default_rules();
        let only: Vec<_> = all.into_iter().filter(|r| r.id() == "SPEC-137").collect();
        assert_eq!(run(json!(100), &only), 0);
        assert_eq!(run(json!("100"), &only), 1);
        assert_eq!(run(json!("abc"), &only), 1);
        assert_eq!(run(json!(100.5), &only), 1);
        assert_eq!(run(json!(100), &[]), 0);
        assert_eq!(run(json!("100"), &[]), 0, "disabled rule finds nothing");
    }

    #[test]
    fn manifest_field_types_are_checked() {
        let reg = RegistryData::embedded()
            .with_extra_fields(&[
                json!({"name": "level", "kind": "semantic", "registry": null, "validation": "none",
                       "serialization": {"position": 91}, "valueType": "integer"}),
                json!({"name": "tags", "kind": "semantic", "registry": null, "validation": "none",
                       "serialization": {"position": 92}, "valueType": "array"}),
            ])
            .unwrap();
        let all = default_rules();
        let only: Vec<_> = all.into_iter().filter(|r| r.id() == "SPEC-137").collect();
        let count = |name: serde_json::Value, rules: &[Box<dyn ValidationRule>]| {
            let g = TokenGraph::from_pairs(vec![(
                "t".into(),
                "t.json".into(),
                json!({"name": name, "value": "#fff", "uuid": "u"}),
            )]);
            let ex = std::collections::HashSet::new();
            let ctx = ValidationContext {
                graph: &g,
                naming_exceptions: &ex,
                registry: &reg,
                manifest: None,
            };
            rules.iter().flat_map(|r| r.validate(&ctx)).count()
        };
        assert_eq!(count(json!({"property": "p", "level": 2}), &only), 0);
        assert_eq!(count(json!({"property": "p", "level": "2"}), &only), 1);
        assert_eq!(count(json!({"property": "p", "tags": ["a"]}), &only), 0);
        assert_eq!(count(json!({"property": "p", "tags": "a"}), &only), 1);
        assert_eq!(count(json!({"property": "p", "tags": []}), &only), 1);
        assert_eq!(count(json!({"property": "p", "unknown": 3}), &only), 0);
        assert_eq!(count(json!({"property": "p", "level": "2"}), &[]), 0);
    }

    #[test]
    fn scale_index_is_an_integer_without_a_catalog_entry() {
        let full = RegistryData::embedded();
        let bare = full.without_field("scaleIndex");
        assert!(bare.fields().get("scaleIndex").is_none());
        let all = default_rules();
        let only: Vec<_> = all.into_iter().filter(|r| r.id() == "SPEC-137").collect();
        let g = TokenGraph::from_pairs(vec![(
            "t".into(),
            "t.json".into(),
            json!({"name": {"property": "color", "scaleIndex": "100"}, "value": "#fff", "uuid": "u"}),
        )]);
        let ex = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &ex,
            registry: &bare,
            manifest: None,
        };
        assert_eq!(only.iter().flat_map(|r| r.validate(&ctx)).count(), 1);
    }
}
