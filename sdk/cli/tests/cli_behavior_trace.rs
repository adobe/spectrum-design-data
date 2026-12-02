// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `design-data behavior test --trace json` writes one trace object per vector.

use std::path::PathBuf;

use assert_cmd::Command;
use serde_json::Value;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn run(args: &[&str]) -> std::process::Output {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(root())
        .args(["behavior", "test", "checkbox"])
        .args(args)
        .output()
        .unwrap()
}

/// The suite's own vectors; `checkbox` also runs the web key vectors for its role.
fn vector_count() -> usize {
    let p = root().join("packages/design-data-spec/conformance/behavior/checkbox.json");
    let suite: Value = serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap();
    suite["vectors"].as_array().unwrap().len()
}

#[test]
fn trace_json_on_stdout_has_every_vector_and_the_report_moves_to_stderr() {
    let out = run(&["--trace", "json"]);
    assert!(out.status.success());
    let traces: Vec<Value> = serde_json::from_slice(&out.stdout).unwrap();
    assert!(traces.len() >= vector_count());
    for t in &traces {
        assert_eq!(t["suite"], "checkbox");
        assert_eq!(t["status"], "pass");
        assert!(!t["steps"].as_array().unwrap().is_empty());
        assert!(t["start"]["facets"].is_object());
    }
    assert!(String::from_utf8_lossy(&out.stderr).contains("passed"));
}

#[test]
fn trace_output_writes_a_file_and_keeps_the_report_on_stdout() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("trace.json");
    let out = run(&["--trace", "json", "--trace-output", file.to_str().unwrap()]);
    assert!(out.status.success());
    assert!(String::from_utf8_lossy(&out.stdout).contains("passed"));
    let traces: Vec<Value> = serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
    assert!(traces.len() >= vector_count());
}

#[test]
fn without_the_flag_the_output_is_the_plain_report() {
    let out = run(&[]);
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(
        text.trim_start().starts_with(|c: char| c.is_ascii_digit()),
        "{text}"
    );
}
