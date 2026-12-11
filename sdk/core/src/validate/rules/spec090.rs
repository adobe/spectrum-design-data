// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-090: relationship-context-fields-agree
//!
//! `contextRole`, `contextPart` and `contextQualifier` are generated from, and checked
//! against, the `context` string. The string stays the identity key a recipe binds on, so
//! when both exist the string must equal the label derived from the fields
//! (`RegistryData::derive_context`) or open with a registry alias of the same term(s)
//! (`RegistryData::context_agrees`). Also flags a part or qualifier with no role, both
//! of them together, and a role id that is not in the registry.
//!
//! Error. A deprecated record (`lifecycle.deprecatedIn`) is skipped, as SPEC-134 skips it.

use serde_json::Value;

use crate::report::{Diagnostic, Severity};
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::is_deprecated;

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-090"
    }

    fn name(&self) -> &'static str {
        "relationship-context-fields-agree"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for rel in ctx.graph.relationships.iter().filter(|r| !is_deprecated(r)) {
            let raw = &rel.raw;
            let s = |k: &str| raw.get(k).and_then(Value::as_str);
            let roles: Vec<&str> = raw
                .get("contextRole")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            let (part, qualifier) = (s("contextPart"), s("contextQualifier"));
            if roles.is_empty() && part.is_none() && qualifier.is_none() {
                continue;
            }
            let problem = if roles.is_empty() {
                Some("contextPart or contextQualifier needs a contextRole".to_string())
            } else if part.is_some() && qualifier.is_some() {
                Some("contextPart and contextQualifier are mutually exclusive".to_string())
            } else if let Some(bad) = roles
                .iter()
                .find(|r| ctx.registry.context_label(r).is_none())
            {
                Some(format!(
                    "contextRole '{bad}' is not in the relationship-contexts registry"
                ))
            } else {
                // With no part or qualifier, a `between` gives the bracket: `a to b`, hyphens read as
                // spaces (the derivation SPEC-134 shares).
                let between = crate::context_string::between_bracket(raw);
                let detail = part.or(qualifier).or(between.as_deref());
                match (s("context"), ctx.registry.derive_context(&roles, detail)) {
                    (Some(c), Some(d)) if !ctx.registry.context_agrees(c, &roles, detail) => {
                        Some(format!(
                            "context '{c}' does not agree with '{d}' derived from the structured fields"
                        ))
                    }
                    _ => None,
                }
            };
            if let Some(message) = problem {
                out.push(Diagnostic {
                    file: rel.file.clone(),
                    token: None,
                    rule_id: Some(self.id().to_string()),
                    severity: Severity::Error,
                    message: format!(
                        "Relationship {}: {message}",
                        raw.get("scope").map(Value::to_string).unwrap_or_default()
                    ),
                    instance_path: Some(format!("/{}", rel.index)),
                    schema_path: None,
                });
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::{json, Value};

    use crate::graph::{RelationshipRecord, TokenGraph};
    use crate::registry::RegistryData;
    use crate::validate::rule::{ValidationContext, ValidationRule};
    use crate::validate::rules::spec090::Rule;

    fn run(extra: Value) -> usize {
        let mut raw =
            json!({"scope": {"component": "tag", "property": "gap"}, "$ref": "t", "uuid": "u"});
        for (k, v) in extra.as_object().unwrap() {
            raw[k] = v.clone();
        }
        let mut g = TokenGraph::from_records(vec![]);
        g.relationships = vec![RelationshipRecord {
            file: PathBuf::from("tag.json"),
            index: 0,
            uuid: Some("u".into()),
            raw,
        }];
        let exceptions = std::collections::HashSet::new();
        let ctx = ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: RegistryData::embedded(),
            manifest: None,
        };
        Rule.validate(&ctx).len()
    }

    #[test]
    fn a_between_gives_the_bracket_when_there_is_no_part_or_qualifier() {
        let scope = json!({"component": "tag", "property": "space-between",
            "between": {"from": "control", "to": "label"}});
        let rec =
            |context: &str| json!({"scope": scope, "context": context, "contextRole": ["spacing"]});
        assert_eq!(run(rec("Spacing (control to label)")), 0);
        assert_eq!(run(rec("Spacing (label to control)")), 1);
    }

    #[test]
    fn a_hyphenated_between_endpoint_reads_as_words() {
        let scope = json!({"component": "tag", "property": "space-between",
            "between": {"from": "section-header", "to": " row "}});
        let rec =
            |context: &str| json!({"scope": scope, "context": context, "contextRole": ["spacing"]});
        assert_eq!(run(rec("Spacing (section header to row)")), 0);
        assert_eq!(run(rec("Spacing (section-header to row)")), 1);
    }

    #[test]
    fn matching_fields_pass() {
        assert_eq!(
            run(
                json!({"context": "Spacing (icon to label)", "contextRole": ["spacing"], "contextPart": "icon to label"})
            ),
            0
        );
        assert_eq!(
            run(
                json!({"context": "Background and border", "contextRole": ["background", "border"]})
            ),
            0
        );
        assert_eq!(
            run(
                json!({"context": "Label, icon, and border", "contextRole": ["label", "icon", "border"]})
            ),
            0
        );
        assert_eq!(run(json!({"contextRole": ["spacing"]})), 0);
    }

    #[test]
    fn a_string_opening_with_an_alias_of_the_role_passes() {
        for (context, role) in [
            ("Padding", "spacing"),
            ("Text", "label"),
            ("Drop shadow", "shadow"),
            ("Tab items", "navigation"),
            ("Tab item", "tab-item"),
        ] {
            assert_eq!(run(json!({"context": context, "contextRole": [role]})), 0);
        }
        assert_eq!(
            run(
                json!({"context": "Text (hover)", "contextRole": ["label"], "contextQualifier": "hover"})
            ),
            0
        );
        assert_eq!(
            run(json!({"context": "Text and icon", "contextRole": ["label", "icon"]})),
            0
        );
    }

    #[test]
    fn an_alias_of_a_different_term_still_errors() {
        assert_eq!(run(json!({"context": "Text", "contextRole": ["icon"]})), 1);
        assert_eq!(
            run(json!({"context": "Tab items", "contextRole": ["tab-item"]})),
            1
        );
        assert_eq!(
            run(json!({"context": "Tab item", "contextRole": ["navigation"]})),
            1
        );
        assert_eq!(
            run(
                json!({"context": "Text (hover)", "contextRole": ["label"], "contextQualifier": "focus"})
            ),
            1
        );
    }

    #[test]
    fn a_string_that_differs_from_the_fields_errors() {
        assert_eq!(
            run(json!({"context": "Spacing", "contextRole": ["background"]})),
            1
        );
        assert_eq!(
            run(
                json!({"context": "Background (semantic)", "contextRole": ["background"], "contextQualifier": "non-semantic"})
            ),
            1
        );
        assert_eq!(
            run(json!({"context": "Minimum Height", "contextRole": ["height"]})),
            1
        );
    }

    #[test]
    fn malformed_field_combinations_error() {
        assert_eq!(run(json!({"contextPart": "dot"})), 1);
        assert_eq!(
            run(json!({"contextRole": ["spacing"], "contextPart": "a", "contextQualifier": "b"})),
            1
        );
        assert_eq!(run(json!({"contextRole": ["not-a-role"]})), 1);
    }

    #[test]
    fn a_deprecated_record_is_skipped() {
        let bad = json!({"context": "Spacing", "contextRole": ["background"]});
        assert_eq!(run(bad.clone()), 1);
        let mut dep = bad;
        dep["lifecycle"] = json!({"deprecatedIn": "1.0.0"});
        assert_eq!(run(dep), 0);
    }

    #[test]
    fn a_record_without_structured_fields_is_ignored() {
        assert_eq!(run(json!({"context": "Anything (at all)"})), 0);
    }
}
