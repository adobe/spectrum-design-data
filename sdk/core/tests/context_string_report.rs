// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The mismatch report for SPEC-134: how many live relationship records carry a `context`
//! that differs from the one derived from `contextRole` and `scope.between`, per component and
//! per kind, with a sample. It sizes the migration that would make the strings follow the
//! derivation. The mismatches are not bugs: the derived string is sometimes worse than the stored
//! one (`value to alert icon` derives as `segment to error icon`, `vertically, between tree view
//! items` as `row to row`), so each one is a review item for the migration. `fieldEqualsStoredBracket`
//! counts the mismatches whose `contextQualifier` or `contextPart` repeats the stored bracket: for
//! those the string and that field change together. The committed copy is `tests/fixtures/context-string-report.json`; the test fails
//! when the data and the report disagree, and the report's total must equal the SPEC-134 baseline
//! in `tests/fixtures/components/*/baselines.json`.
//!
//! Regenerate with:
//! `UPDATE_CONTEXT_REPORT=1 cargo test -p design-data-core --test context_string_report`

mod common;

use std::path::PathBuf;

use common::baselines;
use design_data_core::context_string::check;
use design_data_core::graph::TokenGraph;
use design_data_core::registry::RegistryData;
use serde_json::{json, Value};

fn report() -> Value {
    let dir =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/relationships");
    let records = TokenGraph::load_spec_relationships(&dir).expect("relationships load");
    let r = check(RegistryData::embedded(), &records);
    let sample: Vec<Value> = r
        .mismatches
        .iter()
        .step_by((r.mismatches.len() / 25).max(1))
        .take(25)
        .map(|(file, m)| {
            json!({
                "file": file.file_name().and_then(|f| f.to_str()),
                "index": m.index,
                "kind": m.kind.as_str(),
                "stored": m.stored,
                "derived": m.derived,
            })
        })
        .collect();
    json!({
        "liveWithContext": r.live_with_context,
        "noLabel": r.no_label,
        "matched": r.matched,
        "mismatched": r.mismatches.len(),
        "fieldEqualsStoredBracket": r.field_equals_bracket,
        "perKind": r.per_kind(),
        "perComponent": r.per_component(),
        "sample": sample,
    })
}

#[test]
fn the_mismatch_report_matches_the_data_and_the_baseline() {
    let actual = report();
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/context-string-report.json");
    if std::env::var_os("UPDATE_CONTEXT_REPORT").is_some() {
        std::fs::write(&path, serde_json::to_string_pretty(&actual).unwrap() + "\n").unwrap();
        return;
    }
    let committed: Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("report")).unwrap();
    assert_eq!(
        committed, actual,
        "the SPEC-134 mismatch report is stale: regenerate it (UPDATE_CONTEXT_REPORT=1)"
    );

    let baseline: u64 = baselines::read_section(baselines::LINT)
        .values()
        .filter_map(|rules| rules.get("SPEC-134").and_then(Value::as_u64))
        .sum();
    assert_eq!(
        actual["mismatched"].as_u64().unwrap(),
        baseline,
        "the report total and the SPEC-134 baseline disagree"
    );
}
