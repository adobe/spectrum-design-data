// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-130: color-record-has-one-role
//!
//! Warning. A `color` relationship has one role: the recipe props that bind it do not need
//! different attributes (a record bound by both a `fill` and a `stroke` paints a background and a
//! border at once, and keeps two contexts under one identity). Held at a baseline by
//! `tests/recipe_lint_baseline.rs`. An attribute the recipe does not bind is skipped.

use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::color_util::{recipe_roles, warning};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-130"
    }

    fn name(&self) -> &'static str {
        "color-record-has-one-role"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let roles = recipe_roles(ctx.graph);
        let mut bound: Vec<_> = roles.iter().filter(|(_, e)| e.len() > 1).collect();
        bound.sort_by_key(|(i, _)| **i);
        bound
            .into_iter()
            .map(|(&i, expected)| {
                let r = &ctx.graph.relationships[i];
                warning(
                    self.id(),
                    r,
                    "scope",
                    format!(
                        "Color relationship record {} is bound by recipe props that need {} different attributes: {expected:?}",
                        r.index,
                        expected.len()
                    ),
                )
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use crate::validate::rules::color_util::test_util::{bound_by, count};

    use super::Rule;

    #[test]
    fn props_that_need_different_attributes_warn() {
        let two = [bound_by("box", "fill"), bound_by("box", "stroke")];
        assert_eq!(count(&Rule, Some("background"), &two), 1);
        let text = [bound_by("text", "color"), bound_by("box", "fill")];
        assert_eq!(count(&Rule, None, &text), 1);
    }

    #[test]
    fn props_that_need_the_same_attribute_pass() {
        let same = [bound_by("box", "fill"), bound_by("box", "patternFill")];
        assert_eq!(count(&Rule, Some("background"), &same), 0);
        let same = [bound_by("text", "color"), bound_by("icon", "color")];
        assert_eq!(count(&Rule, Some("content"), &same), 0);
    }

    #[test]
    fn one_prop_or_none_passes() {
        assert_eq!(
            count(&Rule, Some("background"), &[bound_by("box", "fill")]),
            0
        );
        assert_eq!(count(&Rule, Some("background"), &[]), 0);
    }

    #[test]
    fn a_prop_that_paints_nothing_is_not_a_role() {
        let gap = [bound_by("box", "fill"), bound_by("box", "gap")];
        assert_eq!(count(&Rule, Some("background"), &gap), 0);
    }
}
