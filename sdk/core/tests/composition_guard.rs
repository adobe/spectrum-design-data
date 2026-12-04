// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Interim guard: the runner ignores `composes`, a step's `in` and an expectation's `composed`,
//! so a committed contract or suite that used them would pass without testing the composed
//! contract. Remove this file in the runner PR for composition (PR 2 of 3).

use std::path::{Path, PathBuf};

use serde_json::Value;

fn uses_composition(v: &Value) -> bool {
    match v {
        Value::Object(o) => {
            let step_in = (o.contains_key("intent") || o.contains_key("input"))
                && (o.contains_key("in") || o.get("input").is_some_and(|i| i.get("in").is_some()));
            step_in
                || o.iter().any(|(k, c)| {
                    matches!(k.as_str(), "composes" | "composed") || uses_composition(c)
                })
        }
        Value::Array(a) => a.iter().any(uses_composition),
        _ => false,
    }
}

fn offenders(dir: &Path) -> Vec<PathBuf> {
    walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter(|e| {
            serde_json::from_str::<Value>(&std::fs::read_to_string(e.path()).unwrap())
                .is_ok_and(|v| uses_composition(&v))
        })
        .map(|e| e.into_path())
        .collect()
}

#[test]
fn no_committed_contract_or_suite_composes_until_the_runner_does() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    for dir in [
        "packages/design-data/behaviors",
        "packages/design-data-spec/conformance/behavior",
        "packages/design-data-spec/conformance/behavior-overlay",
    ] {
        let found = offenders(&root.join(dir));
        assert!(
            found.is_empty(),
            "{dir} uses composition, which the runner ignores: {found:?}"
        );
    }
}

#[test]
fn the_guard_sees_each_form_of_composition() {
    let dir = tempfile::tempdir().unwrap();
    for (name, body) in [
        (
            "a.json",
            r#"{ "component": "x", "composes": { "c": { "component": "y" } } }"#,
        ),
        (
            "b.json",
            r#"{ "vectors": [{ "steps": [{ "intent": "activate", "in": "c" }] }] }"#,
        ),
        (
            "c.json",
            r#"{ "vectors": [{ "steps": [{ "input": { "key": "a", "phase": "down", "in": "c" } }] }] }"#,
        ),
        (
            "d.json",
            r#"{ "vectors": [{ "expect": [{ "after": 1, "composed": { "c": {} } }] }] }"#,
        ),
    ] {
        std::fs::write(dir.path().join(name), body).unwrap();
    }
    std::fs::write(
        dir.path().join("ok.json"),
        r#"{ "component": "x", "vectors": [{ "steps": [{ "intent": "activate" }] }] }"#,
    )
    .unwrap();
    assert_eq!(offenders(dir.path()).len(), 4);
}
