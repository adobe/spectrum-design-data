// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Ratchet for the per-component status levels (`design-data status`, `design_data_core::status`).
//!
//! A component's computed level may not drop below the committed baseline. When it rises, the
//! test also fails until the baseline is regenerated, so the gain is locked in:
//! `UPDATE_COMPONENT_STATUS_BASELINE=1 cargo test -p design-data-core --test component_status_baseline`
//!
//! The baseline is the `status` section of `tests/fixtures/components/<name>/baselines.json`.

mod common;

use std::collections::BTreeMap;
use std::path::PathBuf;

use common::baselines;

use design_data_core::graph::TokenGraph;
use design_data_core::status::{levels, status_report};

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data")
}

fn actual_levels() -> BTreeMap<String, u8> {
    let d = data_dir();
    let graph = TokenGraph::from_json_dir_with_catalogs(
        &d.join("tokens"),
        Some(&d.join("mode-sets")),
        Some(&d.join("components")),
    )
    .expect("tokens")
    .with_relationships(
        TokenGraph::load_spec_relationships(&d.join("relationships")).expect("relationships"),
    )
    .with_behaviors_dir(&d.join("behaviors"))
    .expect("behaviors");
    let mut graph = graph;
    graph.visuals = TokenGraph::load_spec_visuals(&d.join("visuals")).expect("visuals");
    levels(&status_report(&graph))
}

#[test]
fn component_levels_match_the_baseline() {
    let actual = actual_levels();

    if std::env::var_os("UPDATE_COMPONENT_STATUS_BASELINE").is_some() {
        let values = actual
            .iter()
            .map(|(name, level)| (name.clone(), serde_json::json!(level)))
            .collect();
        baselines::write_section(baselines::STATUS, &values);
        return;
    }

    let baseline: BTreeMap<String, u8> = baselines::read_section(baselines::STATUS)
        .into_iter()
        .map(|(name, v)| {
            let level = v.as_u64().and_then(|n| u8::try_from(n).ok());
            (
                name.clone(),
                level.unwrap_or_else(|| panic!("{name}: status {v} is not a level")),
            )
        })
        .collect();

    let mut dropped = Vec::new();
    let mut stale = Vec::new();
    for (name, have) in &actual {
        match baseline.get(name) {
            Some(allowed) if have < allowed => {
                dropped.push(format!("{name}: level {have}, baseline is {allowed}"))
            }
            Some(allowed) if have > allowed => {
                stale.push(format!("{name}: level {have}, baseline is {allowed}"))
            }
            None if *have > 0 => stale.push(format!("{name}: new, level {have}")),
            _ => {}
        }
    }
    for name in baseline.keys().filter(|n| !actual.contains_key(*n)) {
        stale.push(format!("{name}: removed"));
    }
    assert!(
        dropped.is_empty(),
        "\nA component dropped a level (run `design-data status <component>` to see why):\n{}\n",
        dropped.join("\n")
    );
    assert!(
        stale.is_empty(),
        "\nThe baseline is out of date:\n{}\nRegenerate it with UPDATE_COMPONENT_STATUS_BASELINE=1 cargo test -p design-data-core --test component_status_baseline\n",
        stale.join("\n")
    );
}

/// Live records with `background-color` or `border-color` are held for PR 1454, which replaces
/// them with `color` plus `attribute`. The count may only fall; lower it when it does.
const HELD_COLOR_PROPERTY_RECORDS: usize = 36;

#[test]
fn background_and_border_color_records_do_not_grow() {
    let d = data_dir();
    let graph = TokenGraph::from_json_dir_with_catalogs(&d.join("tokens"), None, None)
        .expect("tokens")
        .with_relationships(
            TokenGraph::load_spec_relationships(&d.join("relationships")).expect("relationships"),
        );
    let count = graph
        .relationships
        .iter()
        .filter(|r| {
            r.raw
                .pointer("/lifecycle/deprecatedIn")
                .is_none_or(|v| v.is_null())
        })
        .filter(|r| {
            matches!(
                r.raw.pointer("/scope/property").and_then(|p| p.as_str()),
                Some("background-color" | "border-color")
            )
        })
        .count();
    assert_eq!(
        count, HELD_COLOR_PROPERTY_RECORDS,
        "live background-color/border-color records: {count}, held at {HELD_COLOR_PROPERTY_RECORDS}. Use `color` with an attribute (PR 1454); lower the constant when the count falls."
    );
}
