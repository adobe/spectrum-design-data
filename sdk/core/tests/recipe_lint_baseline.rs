// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Ratchet for the visual recipe lints (SPEC-066..070, SPEC-083, SPEC-085, SPEC-086 and SPEC-087),
//! the relationship duplicate lints (SPEC-072 and SPEC-088) and the relationship context lints
//! (SPEC-090 is an error, SPEC-091 and SPEC-092 warnings), the color attribute lints (SPEC-128..131), the derived-context lint (SPEC-134), the endpoint-word lint (SPEC-135), counted per relationship file.
//!
//! The lints are warnings (SPEC-090 is an error and stays at zero), so `validate` stays green while the existing recipes
//! are migrated. This test keeps the debt from growing: each (rule, recipe)
//! count must equal the committed baseline, so a new warning or error fails the test and
//! an improvement must be locked in by lowering the baseline. A recipe that is
//! not in the baseline (a new recipe) must have no warnings.
//!
//! Regenerate after fixing recipes with:
//! `UPDATE_RECIPE_BASELINE=1 cargo test -p design-data-core --test recipe_lint_baseline`
//!
//! The baseline is the `lint` section (rule -> count) of
//! `tests/fixtures/components/<name>/baselines.json`.

mod common;

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;

use common::baselines;

use design_data_core::schema::SchemaRegistry;
use design_data_core::validate::validate_all_with_full_options;

const RULES: &[&str] = &[
    "SPEC-062", "SPEC-066", "SPEC-067", "SPEC-068", "SPEC-069", "SPEC-070", "SPEC-083", "SPEC-085",
    "SPEC-086", "SPEC-072", "SPEC-087", "SPEC-088", "SPEC-090", "SPEC-091", "SPEC-092", "SPEC-100",
    "SPEC-101", "SPEC-128", "SPEC-129", "SPEC-130", "SPEC-131", "SPEC-134", "SPEC-135",
];

type Counts = BTreeMap<String, BTreeMap<String, usize>>;

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data")
}

/// rule -> recipe -> count, from each component's `lint` section (recipe -> rule -> count).
fn read_baseline() -> Counts {
    let mut counts = Counts::new();
    for (recipe, rules) in baselines::read_section(baselines::LINT) {
        let rules = rules
            .as_object()
            .unwrap_or_else(|| panic!("{recipe}: lint baseline is not an object"));
        for (rule, n) in rules {
            let n = n
                .as_u64()
                .unwrap_or_else(|| panic!("{recipe} {rule}: lint baseline {n} is not a count"));
            counts
                .entry(rule.clone())
                .or_default()
                .insert(recipe.clone(), n as usize);
        }
    }
    counts
}

/// Writes rule -> recipe -> count as each recipe's `lint` section.
fn write_baseline(counts: &Counts) {
    let mut per_recipe: BTreeMap<String, BTreeMap<String, usize>> = BTreeMap::new();
    for (rule, recipes) in counts {
        for (recipe, n) in recipes {
            per_recipe
                .entry(recipe.clone())
                .or_default()
                .insert(rule.clone(), *n);
        }
    }
    let values = per_recipe
        .into_iter()
        .map(|(recipe, rules)| (recipe, serde_json::to_value(rules).unwrap()))
        .collect();
    baselines::write_section(baselines::LINT, &values);
}

fn actual_counts() -> Counts {
    let d = data_dir();
    let registry =
        SchemaRegistry::load_legacy_token_schemas(&d.join("../design-data-spec/schemas"))
            .expect("schemas");
    let report = validate_all_with_full_options(
        &d.join("tokens"),
        &registry,
        &HashSet::new(),
        Some(&d.join("mode-sets")),
        Some(&d.join("components")),
        None,
        None,
        Some(&d.join("relationships")),
        Some(&d.join("visuals")),
        Some(&d.join("icons")),
    )
    .expect("validate");
    let mut counts = Counts::new();
    for diag in report.errors.iter().chain(report.warnings.iter()) {
        let Some(rule) = diag.rule_id.as_deref().filter(|r| RULES.contains(r)) else {
            continue;
        };
        let recipe = diag
            .file
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("?")
            .to_string();
        *counts
            .entry(rule.to_string())
            .or_default()
            .entry(recipe)
            .or_default() += 1;
    }
    counts
}

#[test]
fn recipe_lint_warnings_match_the_baseline() {
    let actual = actual_counts();

    if std::env::var_os("UPDATE_RECIPE_BASELINE").is_some() {
        write_baseline(&actual);
        return;
    }

    let baseline = read_baseline();

    let mut problems = Vec::new();
    let rules: std::collections::BTreeSet<&String> = actual.keys().chain(baseline.keys()).collect();
    for rule in rules {
        let empty = BTreeMap::new();
        let (a, b) = (
            actual.get(rule).unwrap_or(&empty),
            baseline.get(rule).unwrap_or(&empty),
        );
        let recipes: std::collections::BTreeSet<&String> = a.keys().chain(b.keys()).collect();
        for recipe in recipes {
            let (have, allowed) = (
                a.get(recipe).copied().unwrap_or(0),
                b.get(recipe).copied().unwrap_or(0),
            );
            if have > allowed {
                problems.push(format!(
                    "{rule} {recipe}: {have} warnings, baseline allows {allowed}. Fix the new warnings."
                ));
            } else if have < allowed {
                problems.push(format!(
                    "{rule} {recipe}: {have} warnings, baseline is {allowed}. Lower the baseline (UPDATE_RECIPE_BASELINE=1) to keep the improvement."
                ));
            }
        }
    }
    assert!(problems.is_empty(), "\n{}\n", problems.join("\n"));
}
