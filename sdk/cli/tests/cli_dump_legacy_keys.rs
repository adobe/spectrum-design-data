// Copyright 2026 Adobe. All rights reserved.
//! `dump-legacy-keys` includes the `legacyKey` of relationship records (sibling
//! `relationships/` directory) next to token keys, tagged with `source` and `deprecated`.

use assert_cmd::Command;
use serde_json::{json, Value};
use std::fs;

fn fixture() -> tempfile::TempDir {
    let root = tempfile::tempdir().expect("tempdir");
    let tokens = root.path().join("tokens");
    let rels = root.path().join("relationships");
    fs::create_dir_all(&tokens).unwrap();
    fs::create_dir_all(&rels).unwrap();
    fs::write(
        tokens.join("a.tokens.json"),
        json!([
            {"name": {"property": "background-color", "component": "button", "legacyKey": "button-zz"},
             "value": "#aaa", "uuid": "u-token"}
        ])
        .to_string(),
    )
    .unwrap();
    fs::write(
        rels.join("button.json"),
        json!([
            {"scope": {"component": "button", "property": "height", "options": {"scale": "desktop"}},
             "value": "32px", "uuid": "u-ctr", "legacyKey": "button-height"},
            {"scope": {"component": "button", "property": "old"},
             "value": "1px", "uuid": "u-ctr-dep", "legacyKey": "button-old",
             "lifecycle": {"deprecatedIn": "15.8.0"}},
            {"scope": {"component": "button", "property": "none"}, "value": "1px", "uuid": "u-ctr-none"}
        ])
        .to_string(),
    )
    .unwrap();
    root
}

fn run(root: &tempfile::TempDir, extra: &[&str]) -> Vec<Value> {
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(root.path())
        .arg("dump-legacy-keys")
        .arg(root.path().join("tokens"))
        .args(extra)
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    serde_json::from_slice::<Value>(&out)
        .unwrap()
        .as_array()
        .unwrap()
        .clone()
}

#[test]
fn includes_relationship_keys_sorted_with_source_and_deprecated() {
    let root = fixture();
    let rows = run(&root, &[]);
    let got: Vec<(&str, &str, &str, bool)> = rows
        .iter()
        .map(|r| {
            (
                r["legacyKey"].as_str().unwrap(),
                r["uuid"].as_str().unwrap(),
                r["source"].as_str().unwrap(),
                r["deprecated"].as_bool().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        got,
        vec![
            ("button-height", "u-ctr", "relationship", false),
            ("button-old", "u-ctr-dep", "relationship", true),
            ("button-zz", "u-token", "token", false),
        ]
    );
    assert_eq!(rows[0]["scale"], "desktop");
}

#[test]
fn tokens_only_skips_relationship_keys() {
    let root = fixture();
    let rows = run(&root, &["--tokens-only"]);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["source"], "token");
}
