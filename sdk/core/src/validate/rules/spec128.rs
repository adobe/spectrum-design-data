// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-128: color-requires-attribute
//!
//! Warning. A relationship whose `scope.property` is `color` MUST carry `scope.attribute`, one of
//! `background`, `border`, `content`, `shadow` or `overlay`: the relationship says where the paint
//! goes, the token's name what it means. Held at a baseline by `tests/recipe_lint_baseline.rs`
//! while the data migrates.

use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{attribute, is_color, warning, COLOR_ATTRIBUTES};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-128"
    }

    fn name(&self) -> &'static str {
        "color-requires-attribute"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        ctx.graph
            .relationships
            .iter()
            .filter(|r| is_color(r))
            .filter_map(|r| {
                let problem = match attribute(r) {
                    None => "has no scope.attribute".to_string(),
                    Some(a) if COLOR_ATTRIBUTES.contains(&a) => return None,
                    Some(a) => format!(
                        "has scope.attribute '{a}', which is not one of {COLOR_ATTRIBUTES:?}"
                    ),
                };
                Some(warning(
                    self.id(),
                    r,
                    "scope/attribute",
                    format!("Color relationship record {} {problem}", r.index),
                ))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use crate::validate::rules::visual_util::test_util::{graph, run};

    use super::Rule;

    fn messages(scope: Value) -> Vec<String> {
        let g = graph(
            json!({"name": "x"}),
            vec![json!({"scope": scope, "$ref": "t"})],
            vec![],
            vec![],
        );
        run(&Rule, &g).into_iter().map(|d| d.message).collect()
    }

    #[test]
    fn a_color_record_without_attribute_warns() {
        let n = messages(json!({"component": "x", "property": "color"}));
        assert_eq!(n.len(), 1, "{n:?}");
        assert!(n[0].contains("no scope.attribute"));
    }

    #[test]
    fn a_color_record_with_an_unlisted_attribute_warns() {
        let n = messages(json!({"component": "x", "property": "color", "attribute": "dash"}));
        assert_eq!(n.len(), 1, "{n:?}");
        assert!(n[0].contains("'dash'"));
    }

    #[test]
    fn each_listed_attribute_passes() {
        for a in ["background", "border", "content", "shadow", "overlay"] {
            let n = messages(json!({"component": "x", "property": "color", "attribute": a}));
            assert!(n.is_empty(), "{a}: {n:?}");
        }
    }

    #[test]
    fn another_property_is_not_checked() {
        assert!(messages(json!({"component": "x", "property": "content-color"})).is_empty());
        assert!(messages(json!({"component": "x", "property": "gap"})).is_empty());
    }
}
