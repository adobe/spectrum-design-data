// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The report for SPEC-135: how many live relationship records name an endpoint word that is not a
//! declared anatomy part of their component, and which words, per component. It is the ratchet's
//! reference: the report's record total must equal the SPEC-135 baseline in
//! `tests/fixtures/components/*/baselines.json`, and the test fails when the data and the committed
//! report (`tests/fixtures/endpoint-words-report.json`) disagree. The words are mostly legacy
//! category words (`text`, `visual`), child component or host names (`avatar`, `swatch`) and layout
//! frames (`content`, `header`); the anatomy layout-group audit
//! (`docs/audits/anatomy-layout-group-audit-2026-12.md`) classifies them, and none is changed here.
//!
//! Regenerate with:
//! `UPDATE_ENDPOINT_WORDS_REPORT=1 cargo test -p design-data-core --test endpoint_words_report`

mod common;

use std::path::PathBuf;

use common::baselines;
use design_data_core::endpoint_words::check;
use design_data_core::graph::TokenGraph;
use design_data_core::registry::RegistryData;
use serde_json::{json, Value};

fn report() -> Value {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data");
    let records = TokenGraph::load_spec_relationships(&dir.join("relationships"))
        .expect("relationships load");
    let components =
        TokenGraph::load_spec_components(&dir.join("components")).expect("components load");
    let r = check(RegistryData::embedded(), &components, &records);
    json!({
        "checked": r.checked,
        "flaggedRecords": r.records.len(),
        "flaggedComponents": r.per_component().len(),
        "perComponent": r.per_component(),
        "wordsPerComponent": r.words_per_component(),
    })
}

#[test]
fn the_endpoint_word_report_matches_the_data_and_the_baseline() {
    let actual = report();
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/endpoint-words-report.json");
    if std::env::var_os("UPDATE_ENDPOINT_WORDS_REPORT").is_some() {
        std::fs::write(&path, serde_json::to_string_pretty(&actual).unwrap() + "\n").unwrap();
        return;
    }
    let committed: Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("report")).unwrap();
    assert_eq!(
        committed, actual,
        "the SPEC-135 report is stale: regenerate it (UPDATE_ENDPOINT_WORDS_REPORT=1)"
    );

    let baseline: u64 = baselines::read_section(baselines::LINT)
        .values()
        .filter_map(|rules| rules.get("SPEC-135").and_then(Value::as_u64))
        .sum();
    assert_eq!(
        actual["flaggedRecords"].as_u64().unwrap(),
        baseline,
        "the report total and the SPEC-135 baseline disagree"
    );
}
