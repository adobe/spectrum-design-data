// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-129: color-attribute-agrees-with-recipe
//!
//! Warning. The `scope.attribute` of a `color` relationship agrees with the recipe props that bind
//! it: `fill` binds a `background`, `stroke` (a ring's too) a `border`, a text or icon part's
//! `color` the `content`, `shadow` a `shadow` (`color_util::expected_attribute`). A record with no
//! attribute is SPEC-128's; a record no recipe prop binds is skipped, and a record that props of
//! different roles bind is SPEC-130's, so this rule reports only a record whose attribute is none
//! of the attributes its props expect. Held at a baseline by `tests/recipe_lint_baseline.rs`.

use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{attribute, recipe_roles, warning};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-129"
    }

    fn name(&self) -> &'static str {
        "color-attribute-agrees-with-recipe"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let roles = recipe_roles(ctx.graph);
        let mut bound: Vec<_> = roles.iter().collect();
        bound.sort_by_key(|(i, _)| **i);
        bound
            .into_iter()
            .filter_map(|(&i, expected)| {
                let r = &ctx.graph.relationships[i];
                let a = attribute(r)?;
                if expected.contains(a) {
                    return None;
                }
                Some(warning(
                    self.id(),
                    r,
                    "scope/attribute",
                    format!(
                        "Color relationship record {} has scope.attribute '{a}', but the recipe props that bind it expect {expected:?}",
                        r.index
                    ),
                ))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use crate::validate::rules::color_util::test_util::{bound_by, count};

    use super::Rule;

    fn n(attribute: Option<&str>, kind: &str, prop: &str) -> usize {
        count(&Rule, attribute, &[bound_by(kind, prop)])
    }

    #[test]
    fn an_attribute_that_matches_the_prop_passes() {
        assert_eq!(n(Some("background"), "box", "fill"), 0);
        assert_eq!(n(Some("border"), "box", "stroke"), 0);
        assert_eq!(n(Some("border"), "ring", "stroke"), 0);
        assert_eq!(n(Some("content"), "text", "color"), 0);
        assert_eq!(n(Some("content"), "icon", "color"), 0);
        assert_eq!(n(Some("shadow"), "box", "shadow"), 0);
    }

    #[test]
    fn an_attribute_that_differs_from_the_prop_warns() {
        assert_eq!(n(Some("background"), "text", "color"), 1);
        assert_eq!(n(Some("border"), "box", "fill"), 1);
        assert_eq!(n(Some("background"), "box", "stroke"), 1);
        assert_eq!(n(Some("background"), "ring", "stroke"), 1);
        assert_eq!(n(Some("background"), "icon", "color"), 1);
        assert_eq!(n(Some("content"), "box", "shadow"), 1);
        assert_eq!(n(Some("border"), "box", "trackColor"), 1);
    }

    #[test]
    fn every_painting_prop_has_its_own_attribute() {
        for (kind, prop, role) in [
            ("box", "innerStroke", "border"),
            ("box", "patternFill", "background"),
            ("box", "trackColor", "background"),
            ("progress", "color", "content"),
            ("text", "fill", "content"),
            ("icon", "fill", "content"),
        ] {
            assert_eq!(
                n(Some(role), kind, prop),
                0,
                "{kind} {prop} agrees with {role}"
            );
            let other = if role == "border" {
                "background"
            } else {
                "border"
            };
            assert_eq!(
                n(Some(other), kind, prop),
                1,
                "{kind} {prop} warns on {other}"
            );
        }
    }

    #[test]
    fn a_record_without_an_attribute_is_left_to_spec_128() {
        assert_eq!(n(None, "text", "color"), 0);
    }

    #[test]
    fn a_record_no_prop_binds_is_skipped() {
        assert_eq!(count(&Rule, Some("border"), &[]), 0);
        assert_eq!(n(Some("border"), "box", "gap"), 0);
    }

    #[test]
    fn a_record_bound_by_props_of_two_roles_passes_when_one_agrees() {
        let two = [bound_by("box", "fill"), bound_by("box", "stroke")];
        assert_eq!(count(&Rule, Some("background"), &two), 0);
        assert_eq!(count(&Rule, Some("content"), &two), 1);
    }

    #[test]
    fn a_selector_for_another_component_or_property_does_not_bind() {
        let other: Value = json!({"relationship": {"property": "gap", "part": "box"}});
        assert_eq!(count(&Rule, Some("border"), &[("box", "fill", other)]), 0);
    }
}
