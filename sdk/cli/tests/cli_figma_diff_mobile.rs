// Copyright 2026 Adobe. All rights reserved.

//! `design-data figma diff --name-rule codesyntax-web --mode-map --contrast`, offline.

use std::fs;
use std::path::{Path, PathBuf};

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

// ── Fixture dataset: one token with a member per colorScheme and contrast ────

/// A project whose dataset is `accent-color-default` with light/dark members for
/// both contrast modes. The `high` members sort first by uuid, so a lookup that
/// does not pin contrast lands on them.
fn fixture_project() -> tempfile::TempDir {
    let project = tempfile::tempdir().unwrap();
    let root = project.path().join("data");
    let data = root.join("packages/design-data");
    fs::create_dir_all(data.join("tokens")).unwrap();
    let real = repo_root().join("packages");
    std::os::unix::fs::symlink(
        real.join("design-data-spec"),
        root.join("packages/design-data-spec"),
    )
    .unwrap();
    std::os::unix::fs::symlink(real.join("design-data/mode-sets"), data.join("mode-sets")).unwrap();
    fs::write(data.join("dataset.json"), "{}").unwrap();
    let member = |scheme: &str, contrast: &str, uuid: &str, value: &str| {
        json!({
            "$schema": "https://example.com/color.json",
            "name": {"colorRole": "accent", "colorScheme": scheme, "contrast": contrast,
                     "legacyKey": "accent-color-default"},
            "value": value,
            "uuid": uuid,
            "conceptId": "su-accent",
        })
    };
    fs::write(
        data.join("tokens/tokens.json"),
        json!([
            member("light", "high", "a-light-high", "#000000"),
            member("light", "regular", "b-light-regular", "#ff8000"),
            member("dark", "high", "a-dark-high", "#ffffff"),
            member("dark", "regular", "b-dark-regular", "#0000ff"),
        ])
        .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!("[source]\ntype = \"path\"\nroot = \"{}\"\n", root.display()),
    )
    .unwrap();
    project
}

/// `light` orange and `dark` blue match the regular members; `dark elevated` (white)
/// has no design-data counterpart.
fn write_ios_like_snapshot(dir: &Path, wrapped: bool) -> PathBuf {
    let path = dir.join("ios-like.json");
    let color = |r: f64, g: f64, b: f64| json!({"r": r, "g": g, "b": b, "a": 1.0});
    let meta = json!({
        "variableCollections": {"c1": {
            "id": "c1", "name": "SpiOS Color", "key": "c1", "defaultModeId": "m1",
            "modes": [{"modeId": "m1", "name": "light"}, {"modeId": "m2", "name": "dark"},
                      {"modeId": "m3", "name": "dark elevated"}],
            "variableIds": []}},
        "variables": {"v1": {
            "id": "v1", "name": "Alias/Hand Named", "key": "k1", "variableCollectionId": "c1",
            "resolvedType": "COLOR",
            "valuesByMode": {"m1": color(1.0, 0.5019607843137255, 0.0), "m2": color(0.0, 0.0, 1.0),
                             "m3": color(1.0, 1.0, 1.0)},
            "codeSyntax": {"WEB": "accent-color-default"}}}
    });
    let body = if wrapped {
        json!({"status": 200, "error": false, "meta": meta})
    } else {
        meta
    };
    fs::write(&path, body.to_string()).unwrap();
    path
}

fn run_in(project: &Path, snapshot: &Path, extra: &[&str]) -> std::process::Output {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(project)
        .args([
            "figma",
            "diff",
            "--format",
            "json",
            "--name-rule",
            "codesyntax-web",
            "--snapshot",
        ])
        .arg(snapshot)
        .args(extra)
        .output()
        .unwrap()
}

fn class_of(out: &std::process::Output) -> String {
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let report: Value = serde_json::from_slice(&out.stdout).unwrap();
    report["entries"][0]["class"].as_str().unwrap().to_string()
}

#[test]
fn contrast_and_mode_map_each_change_the_result() {
    let project = fixture_project();
    let snap = write_ios_like_snapshot(project.path(), false);
    let p = project.path();
    // Both flags: dark elevated left out, regular members chosen.
    assert_eq!(
        class_of(&run_in(
            p,
            &snap,
            &["--mode-map", "ios", "--contrast", "regular"]
        )),
        "match"
    );
    // Contrast dropped: the high members win the lookup.
    assert_ne!(class_of(&run_in(p, &snap, &["--mode-map", "ios"])), "match");
    // Mode map dropped: dark elevated is compared against a dataset with no such mode.
    assert_ne!(
        class_of(&run_in(p, &snap, &["--contrast", "regular"])),
        "match"
    );
    // A map file reaches the engine the same way as the preset.
    let map = p.join("modes.json");
    fs::write(&map, r#"{"dark elevated": null}"#).unwrap();
    assert_eq!(
        class_of(&run_in(
            p,
            &snap,
            &["--mode-map", map.to_str().unwrap(), "--contrast", "regular"]
        )),
        "match"
    );
}

#[test]
fn a_raw_variables_response_is_accepted_as_a_snapshot() {
    let project = fixture_project();
    let snap = write_ios_like_snapshot(project.path(), true);
    assert_eq!(
        class_of(&run_in(
            project.path(),
            &snap,
            &["--mode-map", "ios", "--contrast", "regular"]
        )),
        "match"
    );
}

#[test]
fn unknown_contrast_and_unknown_map_targets_are_refused() {
    let project = fixture_project();
    let snap = write_ios_like_snapshot(project.path(), false);
    let p = project.path();
    let bad = run_in(p, &snap, &["--mode-map", "ios", "--contrast", "nonsense"]);
    assert!(!bad.status.success());
    let err = String::from_utf8_lossy(&bad.stderr);
    assert!(
        err.contains("nonsense") && err.contains("regular") && err.contains("high"),
        "{err}"
    );

    let map = p.join("lite.json");
    fs::write(&map, r#"{"light": "lite"}"#).unwrap();
    let bad = run_in(p, &snap, &["--mode-map", map.to_str().unwrap()]);
    assert!(!bad.status.success());
    let err = String::from_utf8_lossy(&bad.stderr);
    assert!(
        err.contains("lite") && err.contains("light") && err.contains("dark"),
        "{err}"
    );
}

#[test]
fn uncovered_modes_are_reported_and_presets_ignore_case() {
    let project = fixture_project();
    let snap = write_ios_like_snapshot(project.path(), false);
    let p = project.path();
    // A map that does not mention `dark elevated`.
    let map = p.join("partial.json");
    fs::write(&map, r#"{"light": "light"}"#).unwrap();
    let out = run_in(p, &snap, &["--mode-map", map.to_str().unwrap()]);
    assert!(out.status.success());
    assert!(out.stderr.is_empty(), "JSON stderr stays clean");
    let report: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(report["unmapped_modes"], json!(["dark elevated"]));

    // Pretty output warns once on stderr.
    let pretty = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(p)
        .args([
            "figma",
            "diff",
            "--name-rule",
            "codesyntax-web",
            "--snapshot",
        ])
        .arg(&snap)
        .args(["--mode-map", map.to_str().unwrap()])
        .output()
        .unwrap();
    let stderr = String::from_utf8_lossy(&pretty.stderr);
    assert_eq!(stderr.matches("warning:").count(), 1, "{stderr}");

    // Keys that differ only in case are refused.
    let clash = p.join("clash.json");
    fs::write(&clash, r#"{"light": "light", "Light": "dark"}"#).unwrap();
    let bad = run_in(p, &snap, &["--mode-map", clash.to_str().unwrap()]);
    assert!(!bad.status.success());
    assert!(String::from_utf8_lossy(&bad.stderr).contains("same mode"));

    // The ios preset covers every mode in the file, in any case.
    let out = run_in(p, &snap, &["--mode-map", "IOS", "--contrast", "regular"]);
    let report: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert!(report.get("unmapped_modes").is_none(), "{report}");

    // Neither a preset nor path-like.
    let bad = run_in(p, &snap, &["--mode-map", "tvos"]);
    assert!(!bad.status.success());
    assert!(String::from_utf8_lossy(&bad.stderr).contains("not a preset"));
}
