// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `validate-manifest` and `platform doctor` check a manifest's canonical form against the real
//! foundation: MANIFEST-008 (error), MANIFEST-010, MANIFEST-011 and MANIFEST-012 (warnings).

use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::assert::Assert;
use assert_cmd::Command;
use predicates::str::contains;
use serde_json::{json, Value};

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

/// `corner-radius` at scale 100: a literal `4px` in the foundation.
const RADIUS: &str = "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30";
/// A foundation relationship on `action-button`.
const FOUNDATION_REL: &str = "072d31fc-09bd-5653-9fb9-a7441f287709";

fn project(extra: Value, files: &[(&str, Value)]) -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("temp project dir");
    let mut manifest = json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
        "platform": "fixture"});
    manifest
        .as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    fs::write(dir.path().join("manifest.json"), manifest.to_string()).unwrap();
    fs::write(
        dir.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    for (rel, body) in files {
        let path = dir.path().join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, body.to_string()).unwrap();
    }
    dir
}

fn run(dir: &Path, args: &[&str]) -> Assert {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(dir)
        .args(args)
        .assert()
}

#[test]
fn a_token_that_reuses_a_foundation_uuid_is_an_error() {
    let dir = project(
        json!({}),
        &[(
            "extensions/tokens/t.tokens.json",
            json!([{"name": {"property": "elevation", "component": "card"}, "value": "4px",
                "uuid": RADIUS, "reason": "x"}]),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .code(1)
        .stderr(contains("MANIFEST-008 (validate-manifest)"));
    run(dir.path(), &["platform", "doctor"]).stdout(contains("FAIL canonical"));
}

#[test]
fn a_relationship_that_reuses_a_foundation_uuid_is_an_error() {
    let dir = project(
        json!({}),
        &[(
            "extensions/relationships/r.json",
            json!({"uuid": FOUNDATION_REL, "scope": {"component": "action-button",
                "property": "component-height-50", "options": {"size": "m"}},
                "context": "Height", "contextRole": ["height"],
                "$ref": "053e6718-fedb-4944-8e17-ea49f263dd25"}),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .code(1)
        .stderr(contains("MANIFEST-008"));
}

#[test]
fn a_clean_canonical_entry_passes_and_doctor_says_ok() {
    let dir = project(
        json!({"overrides": [{"target": RADIUS, "value": "8px",
            "basis": {"value": "4px"}, "reason": "brand direction"}]}),
        &[],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stdout(contains("is valid"));
    run(dir.path(), &["platform", "doctor"]).stdout(contains("ok   canonical"));
}

#[test]
fn redundant_drifted_and_duplicate_entries_warn_and_do_not_fail() {
    let cases = [
        (
            json!([{"target": RADIUS, "value": "4px", "reason": "x"}]),
            "MANIFEST-010",
        ),
        (
            json!([{"target": RADIUS, "value": "8px", "basis": {"value": "3px"}}]),
            "MANIFEST-011",
        ),
        (
            json!([{"target": RADIUS, "value": "8px"}, {"target": RADIUS, "value": "9px"}]),
            "MANIFEST-012",
        ),
    ];
    for (overrides, id) in cases {
        let dir = project(json!({ "overrides": overrides }), &[]);
        run(dir.path(), &["validate-manifest"])
            .success()
            .stderr(contains(id));
        run(dir.path(), &["platform", "doctor"]).stdout(contains("warn canonical"));
    }
}

fn registry_project(label: &str) -> tempfile::TempDir {
    let term = |l: &str| json!({"values": [{"id": "long-pressed", "label": l, "precedence": 77}]});
    project(
        json!({}),
        &[
            ("extensions/registry/states.json", term(label)),
            (
                "peer/manifest.json",
                json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
                    "platform": "other"}),
            ),
            ("peer/extensions/registry/states.json", term("Long pressed")),
        ],
    )
}

#[test]
fn a_peer_with_different_registry_content_is_an_error() {
    let dir = registry_project("Held");
    run(
        dir.path(),
        &["validate-manifest", "--peer", "peer/manifest.json"],
    )
    .code(1)
    .stderr(contains("MANIFEST-009 (validate-manifest)"))
    .stderr(contains("with different content"));
    run(dir.path(), &["validate-manifest"])
        .success()
        .stdout(contains("is valid"));
}

#[test]
fn a_peer_with_identical_registry_content_is_reported_as_an_info() {
    let dir = registry_project("Long pressed");
    run(
        dir.path(),
        &["validate-manifest", "--peer", "peer/manifest.json"],
    )
    .success()
    .stderr(contains("note: MANIFEST-009 (validate-manifest)"))
    .stderr(contains("a candidate to share"));
    let out = run(
        dir.path(),
        &[
            "validate-manifest",
            "--peer",
            "peer/manifest.json",
            "--format",
            "json",
        ],
    )
    .success()
    .get_output()
    .stdout
    .clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert_eq!(v["infos"].as_array().unwrap().len(), 1, "{v}");
}
