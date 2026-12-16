// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A platform manifest's `extensions.registry` terms reach `behavior test` and
//! `validate-dataset`, and `validate` loads the foundation `fields/` catalog for MANIFEST-016.

use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::Command;
use predicates::prelude::*;
use predicates::str::contains;
use serde_json::{json, Value};

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for e in fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        if e.file_type().unwrap().is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            fs::copy(e.path(), to.join(e.file_name())).unwrap();
        }
    }
}

/// A copy of the repo dataset plus a `zz-held` contract whose facet `held` is in no registry.
fn dataset() -> tempfile::TempDir {
    let root = tempfile::tempdir().unwrap();
    let src = repo().join("packages/design-data");
    for d in [
        "tokens",
        "components",
        "mode-sets",
        "relationships",
        "visuals",
        "behaviors",
        "fields",
        "guidelines",
        "icons",
        "registry",
    ] {
        copy_dir(&src.join(d), &root.path().join(d));
    }
    fs::copy(src.join("dataset.json"), root.path().join("dataset.json")).unwrap();
    let contract = json!({
        "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/behavior.schema.json",
        "component": "zz-held",
        "extends": ["press"],
        "state": ["isDisabled", "isHeld"],
        "facets": {"held": {"from": "isHeld", "values": {"false": false, "true": true}}},
        "parts": {"container": {"role": "button", "focus": "tab-stop", "press": "activate"}}
    });
    fs::write(
        root.path().join("behaviors/zz-held.json"),
        contract.to_string(),
    )
    .unwrap();
    root
}

fn suite() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let suite = json!({"component": "zz-held",
        "pins": {"state": ["isDisabled", "isHeld"],
            "parts": {"container": {"role": "button", "focus": "tab-stop", "press": "activate"}}},
        "vectors": [{
        "name": "a held control ignores activation",
        "start": {"isHeld": true},
        "steps": [{"intent": "activate"}],
        "expect": [{"after": 1, "emit": []}]
    }]});
    fs::write(dir.path().join("zz-held.json"), suite.to_string()).unwrap();
    dir
}

/// A project whose manifest adds the `held` facet (when `adds`), blocking `activate`.
fn project(adds: bool) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let manifest = json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
        "platform": "fixture"});
    fs::write(dir.path().join("manifest.json"), manifest.to_string()).unwrap();
    fs::write(
        dir.path().join(".design-data.toml"),
        format!(
            "[platforms]\nfixture = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo().display()
        ),
    )
    .unwrap();
    if adds {
        let term = json!({"id": "held", "label": "Held", "source": "state-group",
            "values": ["false", "true"], "from": ["isHeld"], "blocksInteraction": ["activate"]});
        let path = dir.path().join("extensions/registry/facets.json");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, json!({"values": [term]}).to_string()).unwrap();
    }
    dir
}

fn run(dir: &Path, args: &[&str]) -> std::process::Output {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(dir)
        .args(args)
        .output()
        .unwrap()
}

fn behavior(project: &Path, ds: &Path, suites: &Path, extra: &[&str]) -> String {
    let out = run(
        project,
        &[
            "behavior",
            "test",
            "zz-held",
            "--behaviors-path",
            ds.join("behaviors").to_str().unwrap(),
            "--suites-path",
            suites.to_str().unwrap(),
        ]
        .into_iter()
        .chain(extra.iter().copied())
        .collect::<Vec<_>>(),
    );
    String::from_utf8_lossy(&out.stdout).to_string()
}

#[test]
fn behavior_test_applies_the_selected_manifests_registry_terms() {
    let (ds, suites) = (dataset(), suite());
    let without = behavior(project(false).path(), ds.path(), suites.path(), &[]);
    assert!(without.contains("FAIL"), "{without}");
    // The selected platform comes from the environment: `behavior test --platform` is the
    // key-binding platform.
    let with = project(true);
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(with.path())
        .env("DESIGN_DATA_PLATFORM", "fixture")
        .args([
            "behavior",
            "test",
            "zz-held",
            "--behaviors-path",
            ds.path().join("behaviors").to_str().unwrap(),
            "--suites-path",
            suites.path().to_str().unwrap(),
        ])
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(text.contains("1 passed, 0 failed"), "{text}");
}

fn dataset_report(project: &Path, ds: &Path, platform: Option<&str>) -> Value {
    let mut args = vec!["validate-dataset", ds.to_str().unwrap(), "--format", "json"];
    if let Some(p) = platform {
        args.extend(["--platform", p]);
    }
    let out = run(project, &args);
    serde_json::from_slice(&out.stdout).unwrap_or_else(|_| {
        panic!(
            "not json: {}{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        )
    })
}

fn flags_held(report: &Value) -> bool {
    report.to_string().contains("declares facet 'held'")
}

#[test]
fn validate_dataset_platform_applies_the_manifests_registry_terms() {
    let ds = dataset();
    let with = project(true);
    assert!(flags_held(&dataset_report(with.path(), ds.path(), None)));
    assert!(flags_held(&dataset_report(
        project(false).path(),
        ds.path(),
        Some("fixture")
    )));
    assert!(!flags_held(&dataset_report(
        with.path(),
        ds.path(),
        Some("fixture")
    )));
}

#[test]
fn validate_platform_loads_the_fields_catalog_for_manifest_016() {
    let dir = tempfile::tempdir().unwrap();
    let mut field: Value = serde_json::from_str(
        &fs::read_to_string(repo().join("packages/design-data/fields/alignment.json")).unwrap(),
    )
    .unwrap();
    field["description"] = json!("Studio alignment");
    let path = dir.path().join("extensions/fields/alignment.json");
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, field.to_string()).unwrap();
    fs::write(
        dir.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        dir.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo().display()
        ),
    )
    .unwrap();
    let out = run(dir.path(), &["validate", "--format", "json"]);
    assert!(
        contains("MANIFEST-016").eval(&String::from_utf8_lossy(&out.stdout)),
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn behavior_test_fails_loudly_on_an_unknown_platform_or_a_missing_source_root() {
    let (ds, suites) = (dataset(), suite());
    let behaviors = ds.path().join("behaviors");
    let args = [
        "behavior",
        "test",
        "zz-held",
        "--behaviors-path",
        behaviors.to_str().unwrap(),
        "--suites-path",
        suites.path().to_str().unwrap(),
    ];
    let with = project(true);
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(with.path())
        .env("DESIGN_DATA_PLATFORM", "nope")
        .args(args)
        .output()
        .unwrap();
    assert!(!out.status.success());
    assert!(String::from_utf8_lossy(&out.stderr).contains("no platform"));

    let broken = tempfile::tempdir().unwrap();
    fs::write(
        broken.path().join(".design-data.toml"),
        "[source]\ntype = \"path\"\nroot = \"/nonexistent/source/root\"\n",
    )
    .unwrap();
    let out = run(broken.path(), &args);
    assert!(!out.status.success());
    assert!(String::from_utf8_lossy(&out.stderr).contains("source.root"));
}

#[test]
fn behavior_test_runs_on_a_bare_behaviors_path_with_no_project_config() {
    let (ds, suites) = (dataset(), suite());
    let bare = tempfile::tempdir().unwrap();
    let text = behavior(bare.path(), ds.path(), suites.path(), &[]);
    assert!(text.contains("FAIL zz-held"), "{text}");
    assert!(!text.contains("Error"), "{text}");
}

/// A project with one platform per `(name, facet id, facet label)`, each adding that facet.
fn two_platforms(platforms: &[(&str, &str, &str)]) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let mut toml = String::from("[platforms]\n");
    for (name, id, label) in platforms {
        let p = dir.path().join(name);
        fs::create_dir_all(p.join("extensions/registry")).unwrap();
        fs::write(
            p.join("manifest.json"),
            json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": name})
                .to_string(),
        )
        .unwrap();
        let term = json!({"id": id, "label": label, "source": "state-group",
            "values": ["false", "true"], "from": ["isHeld"]});
        fs::write(
            p.join("extensions/registry/facets.json"),
            json!({"values": [term]}).to_string(),
        )
        .unwrap();
        toml.push_str(&format!("{name} = \"{name}/manifest.json\"\n"));
    }
    toml.push_str(&format!(
        "[source]\ntype = \"path\"\nroot = \"{}\"\n",
        repo().display()
    ));
    fs::write(dir.path().join(".design-data.toml"), toml).unwrap();
    dir
}

/// `validate --platform` over the scratch dataset, as JSON text.
fn validate_text(project: &Path, ds: &Path, platform: &str) -> String {
    // No component catalog, so the zz-held contract is checked as validate-dataset checks it.
    let empty = tempfile::tempdir().unwrap();
    let out = run(
        project,
        &[
            "validate",
            ds.join("tokens").to_str().unwrap(),
            "--format",
            "json",
            "--platform",
            platform,
            "--visuals-path",
            ds.join("visuals").to_str().unwrap(),
            "--components-path",
            empty.path().to_str().unwrap(),
            "--mode-sets-path",
            ds.join("mode-sets").to_str().unwrap(),
        ],
    );
    String::from_utf8_lossy(&out.stdout).to_string()
}

fn held_unknown(text: &str) -> bool {
    text.contains("declares facet 'held'")
}

#[test]
fn validate_platform_applies_each_platforms_own_registry_terms() {
    let ds = dataset();
    let proj = two_platforms(&[("ios", "held", "Held"), ("android", "other", "Other")]);
    // The platform that adds `held` validates clean of it; the other one does not know it.
    let ios = validate_text(proj.path(), ds.path(), "ios");
    assert!(!held_unknown(&ios), "{ios}");
    let android = validate_text(proj.path(), ds.path(), "android");
    assert!(held_unknown(&android), "{android}");
    // The merged registry is not read as the foundation: a new term is not skipped.
    assert!(!ios.contains("MANIFEST-015"), "{ios}");
}

#[test]
fn validate_platform_reports_a_term_the_foundation_already_holds_as_skipped() {
    let ds = dataset();
    // `checked` is a foundation facet: a manifest copy of it is skipped, first record wins.
    let proj = two_platforms(&[("ios", "checked", "Checked")]);
    let text = validate_text(proj.path(), ds.path(), "ios");
    assert!(text.contains("MANIFEST-015"), "{text}");
}

#[test]
fn validate_manifest_peer_reports_two_platforms_adding_one_id_differently() {
    let proj = two_platforms(&[
        ("ios", "held", "Held iOS"),
        ("android", "held", "Held Android"),
    ]);
    let out = run(
        proj.path(),
        &[
            "validate-manifest",
            "--platform",
            "ios",
            "--peer",
            "android/manifest.json",
            "--format",
            "json",
        ],
    );
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(
        text.contains("MANIFEST-009"),
        "{text}{}",
        String::from_utf8_lossy(&out.stderr)
    );
}
