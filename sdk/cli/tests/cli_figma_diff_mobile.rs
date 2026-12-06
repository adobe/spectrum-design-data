// Copyright 2026 Adobe. All rights reserved.

//! `design-data figma diff --name-rule codesyntax-web --mode-map --contrast`, offline.

use std::path::PathBuf;

use assert_cmd::Command;
use serde_json::{json, Value};

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// One hand-named COLOR variable with codeSyntax.WEB, in a collection whose
/// modes are named like the iOS file's.
fn write_snapshot(dir: &std::path::Path) -> PathBuf {
    let path = dir.join("variables.json");
    let rgb = json!({"r": 1.0, "g": 0.5, "b": 0.0, "a": 1.0});
    std::fs::write(
        &path,
        json!({
            "variableCollections": {"c1": {
                "id": "c1", "name": "SpiOS Color", "key": "c1", "defaultModeId": "m1",
                "modes": [{"modeId": "m1", "name": "light"}, {"modeId": "m2", "name": "dark elevated"}],
                "variableIds": []}},
            "variables": {"v1": {
                "id": "v1", "name": "Alias/Hand Named", "key": "k1", "variableCollectionId": "c1",
                "resolvedType": "COLOR", "valuesByMode": {"m1": rgb, "m2": rgb},
                "codeSyntax": {"WEB": "no-such-token-color"}}}
        })
        .to_string(),
    )
    .unwrap();
    path
}

fn diff(snapshot: &std::path::Path, extra: &[&str]) -> std::process::Output {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(repo_root())
        .args(["figma", "diff", "--format", "json", "--snapshot"])
        .arg(snapshot)
        .args(extra)
        .output()
        .unwrap()
}

#[test]
fn name_rule_reads_code_syntax_and_default_rule_does_not() {
    let dir = tempfile::tempdir().unwrap();
    let snapshot = write_snapshot(dir.path());

    let web: Value = serde_json::from_slice(&diff(&snapshot, &[]).stdout).unwrap();
    assert_ne!(web["entries"][0]["legacy_key"], "no-such-token-color");

    let out = diff(
        &snapshot,
        &[
            "--name-rule",
            "codesyntax-web",
            "--mode-map",
            "ios",
            "--contrast",
            "regular",
        ],
    );
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let mobile: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(mobile["entries"][0]["legacy_key"], "no-such-token-color");
    assert_eq!(mobile["entries"][0]["class"], "figma-only");
}

#[test]
fn mode_map_accepts_a_json_file_and_rejects_an_unknown_name() {
    let dir = tempfile::tempdir().unwrap();
    let snapshot = write_snapshot(dir.path());
    let map = dir.path().join("modes.json");
    std::fs::write(&map, r#"{"dark elevated": null}"#).unwrap();
    let ok = diff(&snapshot, &["--mode-map", map.to_str().unwrap()]);
    assert!(
        ok.status.success(),
        "{}",
        String::from_utf8_lossy(&ok.stderr)
    );

    let bad = diff(&snapshot, &["--mode-map", "tvos"]);
    assert!(!bad.status.success());
    assert!(String::from_utf8_lossy(&bad.stderr).contains("not a preset"));
}
