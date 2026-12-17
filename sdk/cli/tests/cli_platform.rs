// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! CLI-level regression tests for spectrum-design-data-h890.27.4 (the global
//! `--platform <id>` flag) and h890.27.6 (`platform list`/`platform show`).
//! `--platform` must select a named `[platforms.<id>]` manifest entry from
//! `.design-data.toml` regardless of which subcommand it's paired with, and
//! must error clearly on an unknown id. `DESIGN_DATA_PLATFORM` precedence is
//! already covered at the `data_source` unit-test layer (h890.27.3); this file
//! only checks the CLI plumbing. `platform list`/`show` tests here stick to
//! local `[platforms.<id>]` entries (no network) — remote-entry `show` is
//! covered by a `#[ignore]`d network test at the `data_source` unit-test layer
//! (h890.27.5).

use std::fs;
use std::path::PathBuf;

use assert_cmd::Command;
use predicates::prelude::PredicateBooleanExt;
use predicates::str::contains;
use serde_json::json;

/// Absolute path to the repo root (so the resolver can locate the spec schemas).
fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

/// Temp project with a `[platforms]` table naming one manifest entry, `rsp`.
fn setup_project_with_named_platform() -> tempfile::TempDir {
    let project = tempfile::tempdir().expect("temp project dir");
    let tokens_dir = project.path().join("tokens");
    fs::create_dir_all(&tokens_dir).expect("create tokens dir");
    fs::write(
        tokens_dir.join("tokens.json"),
        json!({
            "btn-bg": {"name": {"property": "background-color", "component": "button"}, "value": "#aaa", "uuid": "u-btn-bg"},
        })
        .to_string(),
    )
    .expect("write tokens");

    fs::write(
        project.path().join("rsp.manifest.json"),
        json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "react-spectrum",
        })
        .to_string(),
    )
    .expect("write manifest");

    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[platforms]\nrsp = \"rsp.manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .expect("write config");

    project
}

#[test]
fn ios_repo_profile_validates_real_manifest() {
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(repo_root())
        .args(["validate-manifest", "--platform", "ios", "--format", "json"])
        .assert()
        .success()
        .stdout(contains("\"valid\":true"));
}

#[test]
fn platform_flag_selects_named_manifest_entry() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["validate-manifest", "--platform", "rsp", "--format", "json"])
        .assert()
        .success()
        .stdout(contains("\"valid\":true"));
}

#[test]
fn platform_flag_unknown_id_errors_listing_available_ids() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["validate-manifest", "--platform", "nope"])
        .assert()
        .failure()
        .stderr(contains("no platform \"nope\" configured"))
        .stderr(contains("rsp"));
}

#[test]
fn platform_flag_works_after_subcommand() {
    let project = setup_project_with_named_platform();

    // The global flag must be accepted whether it appears before or after the
    // subcommand token, since `--manifest` (its per-subcommand sibling) is only
    // valid after the subcommand.
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["validate-manifest", "--format", "json", "--platform", "rsp"])
        .assert()
        .success()
        .stdout(contains("\"valid\":true"));
}

#[test]
fn platform_list_reports_named_entry_and_default() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "list", "--format", "json"])
        .assert()
        .success()
        .stdout(contains("\"id\":\"rsp\""))
        .stdout(contains("\"location\":\"local\""));
}

#[test]
fn platform_list_reports_nothing_configured_when_no_config() {
    let project = tempfile::tempdir().expect("temp project dir");

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "list"])
        .assert()
        .success()
        .stdout(contains("no platform manifests configured"));
}

#[test]
fn platform_show_reports_identity_and_drift() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "show", "rsp", "--format", "json"])
        .assert()
        .success()
        .stdout(contains("\"platform\":\"react-spectrum\""))
        .stdout(contains("\"drift\""));
}

#[test]
fn platform_show_unknown_id_errors_listing_available_ids() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "show", "nope"])
        .assert()
        .failure()
        .stderr(contains("no platform \"nope\" configured"))
        .stderr(contains("rsp"));
}

/// spectrum-design-data-h890.27.11: `platform eject` packages a local
/// `[platforms.<id>]` entry (manifest, sibling `extensions/`, README) as a
/// standalone repo, plus a generated `.design-data.toml`/CI workflow/LICENSE.
#[test]
fn platform_eject_local_entry_creates_standalone_repo() {
    let project = setup_project_with_named_platform();
    // Give `rsp` a README and an extensions/ dir to confirm both get copied.
    fs::write(project.path().join("README.md"), "# RSP manifest\n").expect("write readme");
    let ext_dir = project
        .path()
        .join("extensions")
        .join("platform-extensions");
    fs::create_dir_all(&ext_dir).expect("create extensions dir");
    fs::write(
        ext_dir.join("foo.json"),
        json!({
            "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/platform-extension.json",
            "platform": "React Spectrum",
            "extends": "states",
            "extensions": []
        })
        .to_string(),
    )
    .expect("write extension fragment");

    let out_dir = project.path().join("ejected");
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "eject", "rsp", "--out"])
        .arg(&out_dir)
        .assert()
        .success()
        .stdout(contains("ejected \"rsp\""))
        .stdout(contains("git subtree split --prefix=platforms/rsp"));

    assert!(out_dir.join("manifest.json").is_file());
    assert!(out_dir.join("README.md").is_file());
    assert!(out_dir
        .join("extensions/platform-extensions/foo.json")
        .is_file());
    assert!(out_dir.join(".github/workflows/validate.yml").is_file());
    let drift = std::fs::read_to_string(out_dir.join(".github/workflows/foundation-drift.yml"))
        .expect("foundation-drift.yml written");
    assert!(drift.contains("open-pr: true"));
    assert!(drift.contains("cron:"), "{drift}");
    assert!(drift.contains("workflow_dispatch:"), "{drift}");
    assert!(drift.contains("contents: write"), "{drift}");
    assert!(drift.contains("pull-requests: write"), "{drift}");
    assert!(
        drift.contains("adobe/spectrum-design-data/.github/actions/validate@"),
        "{drift}"
    );
    assert!(drift.contains("skip-dataset-validation: true"), "{drift}");

    // Every emitted workflow must be valid YAML, and the smoke workflow is
    // opt-in.
    for name in ["validate.yml", "foundation-drift.yml"] {
        let text = fs::read_to_string(out_dir.join(".github/workflows").join(name))
            .expect("workflow written");
        serde_norway::from_str::<serde_norway::Value>(&text)
            .unwrap_or_else(|e| panic!("{name} is not valid YAML: {e}\n{text}"));
    }
    assert!(!out_dir
        .join(".github/workflows/consumer-smoke.yml")
        .exists());

    let config = fs::read_to_string(out_dir.join(".design-data.toml")).expect("read config");
    assert!(config.contains("manifest = \"manifest.json\""));
    assert!(config.contains("type = \"github\""));
    assert!(config.contains("tag = \"1.0.0\""));

    // The generated config must itself be valid TOML with `manifest` correctly
    // ordered before `[source]` (a root key after a table header is a parse
    // error in TOML).
    config
        .parse::<toml::Value>()
        .expect("ejected .design-data.toml must be valid TOML");
}

/// `--with-consumer-smoke` opts into a language-agnostic workflow that runs the
/// repo's own `consumer/smoke.sh` (h890.7.3). It must parse as YAML, install
/// the CLI via the validate action's `install-only` mode, guard on the script
/// existing, and hardcode no UUIDs.
#[test]
fn platform_eject_with_consumer_smoke_writes_workflow() {
    let project = setup_project_with_named_platform();
    let out_dir = project.path().join("ejected");
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "eject", "rsp", "--with-consumer-smoke", "--out"])
        .arg(&out_dir)
        .assert()
        .success()
        .stdout(contains("consumer/smoke.sh"));

    let text = fs::read_to_string(out_dir.join(".github/workflows/consumer-smoke.yml"))
        .expect("consumer-smoke.yml written");
    let doc: serde_norway::Value =
        serde_norway::from_str(&text).unwrap_or_else(|e| panic!("invalid YAML: {e}\n{text}"));

    let on = doc.get("on").expect("on trigger");
    assert!(on.get("workflow_dispatch").is_some(), "{text}");
    let paths: Vec<&str> = on["pull_request"]["paths"]
        .as_sequence()
        .expect("pull_request.paths")
        .iter()
        .filter_map(|p| p.as_str())
        .collect();
    for want in [
        "manifest.json",
        "extensions/**",
        ".design-data.toml",
        "consumer/**",
    ] {
        assert!(paths.contains(&want), "missing path {want}: {paths:?}");
    }
    assert_eq!(doc["permissions"]["contents"].as_str(), Some("read"));

    let steps = doc["jobs"]["smoke"]["steps"]
        .as_sequence()
        .expect("smoke steps");
    let install = steps
        .iter()
        .find(|s| {
            s.get("uses")
                .and_then(|u| u.as_str())
                .is_some_and(|u| u.contains(".github/actions/validate@"))
        })
        .expect("validate action step");
    assert_eq!(install["with"]["install-only"].as_bool(), Some(true));

    let run = steps
        .iter()
        .find(|s| s.get("run").and_then(|r| r.as_str()) == Some("bash consumer/smoke.sh"))
        .expect("smoke.sh step");
    assert_eq!(
        run["if"].as_str(),
        Some("hashFiles('consumer/smoke.sh') != ''")
    );
    assert_eq!(run["env"]["DESIGN_DATA_BIN"].as_str(), Some("design-data"));

    let uuid_like = text
        .split(|c: char| !(c.is_ascii_hexdigit() || c == '-'))
        .any(|w| w.len() == 36 && w.matches('-').count() == 4);
    assert!(!uuid_like, "no hardcoded UUIDs expected:\n{text}");
}

/// An `--out` nested inside the platform's own `extensions/` dir must be
/// rejected up front, rather than letting `copy_dir_all` walk into a
/// destination it's actively creating inside its own source tree.
#[test]
fn platform_eject_rejects_out_nested_inside_extensions_dir() {
    let project = setup_project_with_named_platform();
    let ext_dir = project
        .path()
        .join("extensions")
        .join("platform-extensions");
    fs::create_dir_all(&ext_dir).expect("create extensions dir");
    fs::write(
        ext_dir.join("foo.json"),
        json!({
            "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/platform-extension.json",
            "platform": "React Spectrum",
            "extends": "states",
            "extensions": []
        })
        .to_string(),
    )
    .expect("write extension fragment");

    // Nested inside the source extensions/ dir being copied.
    let out_dir = project.path().join("extensions").join("nested-out");

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "eject", "rsp", "--out"])
        .arg(&out_dir)
        .assert()
        .failure()
        .stderr(contains("is inside platform \"rsp\"'s extensions/ dir"));

    // Must fail before creating anything, and must not have recursed.
    assert!(!out_dir.exists());
}

#[test]
fn platform_eject_remote_entry_errors_clearly() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join(".design-data.toml"),
        "[platforms.remote-x]\nrepo = \"adobe/spectrum-ios-design-data\"\ntag = \"v1.0.0\"\n",
    )
    .expect("write config");

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "eject", "remote-x"])
        .assert()
        .failure()
        .stderr(contains("already external"));
}

#[test]
fn platform_eject_unknown_id_errors_listing_available_ids() {
    let project = setup_project_with_named_platform();

    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project.path())
        .args(["platform", "eject", "nope"])
        .assert()
        .failure()
        .stderr(contains("unknown platform id \"nope\""))
        .stderr(contains("rsp"));
}

// --- component / catalog reads through the platform cascade (h890.30) ---

fn design_data(dir: &std::path::Path, args: &[&str]) -> assert_cmd::assert::Assert {
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(dir)
        .args(args)
        .assert()
}

/// Write an extension fragment into the temp project's `extensions/<category>/`.
fn write_extension(project: &std::path::Path, category: &str, file: &str, body: &str) {
    let dir = project.join("extensions").join(category);
    fs::create_dir_all(&dir).expect("create extensions dir");
    fs::write(dir.join(file), body).expect("write extension");
}

/// The real iOS tab-bar-ios component, renamed, for replacement fixtures.
fn ios_component_as(name: &str, description: &str) -> String {
    let path = repo_root().join("platforms/ios/extensions/components/tab-bar-ios.json");
    let mut doc: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(path).expect("read ios component")).unwrap();
    doc["name"] = json!(name);
    doc["description"] = json!(description);
    doc.to_string()
}

#[test]
fn component_with_ios_platform_returns_extension_component() {
    design_data(
        repo_root().as_path(),
        &["component", "tab-bar-ios", "--platform", "ios"],
    )
    .success()
    .stdout(contains("\"name\": \"tab-bar-ios\""));
}

#[test]
fn component_without_platform_does_not_see_ios_extension() {
    design_data(repo_root().as_path(), &["component", "tab-bar-ios"])
        .failure()
        .stderr(contains("Component 'tab-bar-ios' not found."));
}

#[test]
fn component_platform_profiles_are_isolated_from_ios() {
    for platform in ["react-spectrum", "web-components"] {
        design_data(
            repo_root().as_path(),
            &["component", "tab-bar-ios", "--platform", platform],
        )
        .failure()
        .stderr(contains("Component 'tab-bar-ios' not found."));
    }
}

/// The hub builds one explorer per platform; every recipe must compile at every size on each.
#[test]
fn site_builds_for_every_configured_platform() {
    for platform in ["ios", "react-spectrum", "web-components"] {
        let out = tempfile::tempdir().expect("temp site dir");
        let out_arg = out.path().to_str().expect("utf-8 temp path");
        design_data(
            repo_root().as_path(),
            &[
                "site",
                "--platform",
                platform,
                "--data-only",
                "--out",
                out_arg,
            ],
        )
        .success();
    }
}

#[test]
fn component_foundation_output_matches_with_platform_that_does_not_touch_it() {
    let plain = design_data(repo_root().as_path(), &["component", "accordion"]).success();
    let with_platform = design_data(
        repo_root().as_path(),
        &["component", "accordion", "--platform", "ios"],
    )
    .success();
    assert_eq!(
        plain.get_output().stdout,
        with_platform.get_output().stdout,
        "ios does not extend accordion, so cascade output must equal raw output"
    );
}

#[test]
fn component_platform_merges_implementation_rows_and_replacements() {
    let project = setup_project_with_named_platform();
    write_extension(
        project.path(),
        "implementations",
        "button.json",
        &json!({
            "component": "button",
            "implementations": [{"platform": "web", "componentName": "RspOnlyButton", "package": "rsp-test"}]
        })
        .to_string(),
    );
    write_extension(
        project.path(),
        "components",
        "accordion.json",
        &ios_component_as("accordion", "Replaced by platform"),
    );

    design_data(
        project.path(),
        &["component", "button", "--platform", "rsp"],
    )
    .success()
    .stdout(contains("RspOnlyButton"));
    design_data(
        project.path(),
        &["component", "accordion", "--platform", "rsp"],
    )
    .success()
    .stdout(contains("Replaced by platform"));
    design_data(project.path(), &["component", "button"])
        .success()
        .stdout(contains("RspOnlyButton").not());
}

#[test]
fn component_with_unknown_platform_errors() {
    design_data(
        repo_root().as_path(),
        &["component", "button", "--platform", "nope"],
    )
    .failure()
    .stderr(contains("no platform \"nope\" configured"));
}

#[test]
fn component_with_malformed_extension_errors() {
    let project = setup_project_with_named_platform();
    write_extension(project.path(), "components", "broken.json", "{ not json");

    design_data(
        project.path(),
        &["component", "button", "--platform", "rsp"],
    )
    .failure()
    .stderr(contains("broken.json"));
}

#[test]
fn component_missing_with_platform_lists_merged_components() {
    design_data(
        repo_root().as_path(),
        &["component", "nope-xyz", "--platform", "ios"],
    )
    .failure()
    .stderr(contains("Component 'nope-xyz' not found."))
    .stderr(contains("tab-bar-ios"));
}

#[test]
fn catalog_export_with_ios_writes_extension_component_and_guideline() {
    let out = tempfile::tempdir().expect("out dir");
    design_data(
        repo_root().as_path(),
        &[
            "catalog",
            "export",
            "--platform",
            "ios",
            "--out",
            out.path().to_str().unwrap(),
        ],
    )
    .success();
    assert!(out.path().join("components/tab-bar-ios.json").is_file());
    assert!(out.path().join("components/accordion.json").is_file());
    assert!(out.path().join("guidelines/tab-bar-ios.json").is_file());
    let manifest = fs::read_to_string(out.path().join("guidelines/manifest.json")).unwrap();
    assert!(manifest.contains("\"slug\": \"tab-bar-ios\""));
    assert!(
        manifest.contains("ai-resource-guide"),
        "foundation entries preserved"
    );
}

#[test]
fn catalog_export_without_platform_omits_ios_extension() {
    let out = tempfile::tempdir().expect("out dir");
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out.path().to_str().unwrap()],
    )
    .success();
    assert!(!out.path().join("components/tab-bar-ios.json").exists());
    assert!(out.path().join("components/accordion.json").is_file());
}

#[test]
fn catalog_export_writes_icon_sets() {
    let out = tempfile::tempdir().expect("out dir");
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out.path().to_str().unwrap()],
    )
    .success();
    let ui = fs::read_to_string(out.path().join("icons/ui.json")).unwrap();
    assert_eq!(
        ui,
        fs::read_to_string(repo_root().join("packages/design-data/icons/ui.json")).unwrap()
    );
    assert!(out.path().join("icons/workflow.json").is_file());
    assert!(!out.path().join("icons/icon-set.schema.json").exists());
}

#[test]
fn catalog_export_writes_visual_recipes() {
    let out = tempfile::tempdir().expect("out dir");
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out.path().to_str().unwrap()],
    )
    .success();
    let recipe: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.path().join("visuals/button.json")).unwrap())
            .unwrap();
    let source: serde_json::Value = serde_json::from_str(
        &fs::read_to_string(repo_root().join("packages/design-data/visuals/button.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(recipe["component"], "button");
    assert!(recipe["sizeScale"].is_object());
    assert_eq!(recipe["sizeScale"], source["sizeScale"]);
    assert!(!out.path().join("visuals/button-ios.json").exists());
}

#[test]
fn catalog_export_with_platform_merges_platform_recipes() {
    let out = tempfile::tempdir().expect("out dir");
    let out_arg = out.path().to_str().unwrap();
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--platform", "ios", "--out", out_arg],
    )
    .success();
    assert!(out.path().join("visuals/button-ios.json").is_file());
    assert!(out.path().join("visuals/button.json").is_file());

    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out_arg],
    )
    .success();
    assert!(!out.path().join("visuals/button-ios.json").exists());
}

/// A platform recipe with a foundation component's name replaces the foundation recipe.
#[test]
fn catalog_export_platform_recipe_replaces_foundation_recipe() {
    let project = tempfile::tempdir().expect("temp project dir");
    let root = repo_root();
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            root.display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("button.json"),
        json!({"component": "button", "root": "container", "sizeScale": {"zz": 1},
            "parts": {"container": {"kind": "box", "props": {}}}})
        .to_string(),
    )
    .unwrap();
    let out = tempfile::tempdir().expect("out dir");
    design_data(
        project.path(),
        &["catalog", "export", "--out", out.path().to_str().unwrap()],
    )
    .success();
    let recipe: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.path().join("visuals/button.json")).unwrap())
            .unwrap();
    assert_eq!(recipe["sizeScale"], json!({"zz": 1}));
}

/// h890.36.8 (GH #1866): `validate-manifest` reports a platform-owned recipe that binds a
/// relationship the data does not have (MANIFEST-001), where it used to print "is valid".
#[test]
fn validate_manifest_reports_a_platform_recipe_binding_a_missing_attribute() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    let write_recipe = |attribute: &str| {
        fs::write(
            dir.join("action-button.json"),
            json!({"component": "action-button", "root": "container", "sizeScale": {"m": 100},
                "parts": {"container": {"kind": "box", "props": {
                    "fill": {"relationship": {
                        "property": "color", "part": "container", "attribute": attribute}}}}}})
            .to_string(),
        )
        .unwrap();
    };

    // An attribute the data has passes.
    write_recipe("background");
    design_data(project.path(), &["validate-manifest"])
        .success()
        .stdout(contains("is valid"));

    // An attribute it does not have fails.
    write_recipe("bogus-attribute");
    design_data(project.path(), &["validate-manifest"])
        .code(1)
        .stderr(contains("MANIFEST-001 (validate-manifest)"))
        .stderr(contains("bogus-attribute"));
    let out = design_data(project.path(), &["validate-manifest", "--format", "json"])
        .code(1)
        .get_output()
        .stdout
        .clone();
    let report: serde_json::Value = serde_json::from_slice(&out).expect("json report");
    assert_eq!(report["valid"], false);
    assert_eq!(report["bindings"][0]["component"], "action-button");
}

/// A platform recipe that nests a foundation component (a `component` part whose anatomy part
/// names it, as the text-field's field-label) must still be checked, not reported as uncompilable:
/// `validate-manifest` has to load the foundation recipes the nested part resolves to.
#[test]
fn validate_manifest_resolves_a_nested_foundation_component_recipe() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("text-field.json"),
        json!({"component": "text-field", "root": "container", "sizeScale": {"m": 100},
            "parts": {
                "container": {"kind": "box", "children": ["field-label"], "props": {}},
                "field-label": {"kind": "component",
                    "sizeMap": {"m": "m"}}}})
        .to_string(),
    )
    .unwrap();
    design_data(project.path(), &["validate-manifest"])
        .success()
        .stdout(contains("is valid"));
}

/// With the foundation recipes loaded, a `component` part whose anatomy part names no
/// component is still reported.
#[test]
fn validate_manifest_reports_a_nested_part_the_anatomy_does_not_link() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("radio-group.json"),
        json!({"component": "radio-group", "root": "container", "sizeScale": {"m": 100},
            "parts": {
                "container": {"kind": "box", "children": ["item"], "props": {}},
                "item": {"kind": "component",
                    "sizeMap": {"m": "m"}}}})
        .to_string(),
    )
    .unwrap();
    design_data(project.path(), &["validate-manifest"])
        .code(1)
        .stderr(contains("MANIFEST-001 (validate-manifest)"))
        .stderr(contains("has no anatomy part 'item' with a `component`"));
}

/// A selector with neither `part` nor `between` is refused by the visual schema (its `anyOf`).
#[test]
fn an_extension_selector_naming_neither_part_nor_between_fails_schema_validation() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("action-button.json"),
        json!({"component": "action-button", "root": "container", "sizeScale": {"m": 100},
            "parts": {"container": {"kind": "box", "props": {
                "fill": {"relationship": {"property": "color", "attribute": "background"}}}}}})
        .to_string(),
    )
    .unwrap();
    design_data(project.path(), &["validate-manifest"])
        .failure()
        .stderr(contains("failed schema validation"));
}

/// `platform impact` still refuses a range that is not ordered. Context selectors in an
/// extension recipe are retired, so the schema refuses one before impact reads it.
#[test]
fn platform_impact_refuses_an_unordered_range_and_a_context_selector() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "3.14.0", "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let dir = project.path().join("extensions/visuals");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("action-button.json"),
        json!({"component": "action-button", "root": "container", "sizeScale": {"m": 100},
            "parts": {"container": {"kind": "box", "props": {
                "fill": {"relationship": {"property": "color", "context": "Background"}}}}}})
        .to_string(),
    )
    .unwrap();
    let changelog = repo_root().join("packages/design-data/changelog");
    design_data(
        project.path(),
        &[
            "platform",
            "impact",
            "--to",
            "3.15.1",
            "--changelog-dir",
            changelog.to_str().unwrap(),
        ],
    )
    .failure()
    .stderr(contains("failed schema validation"));
    design_data(
        project.path(),
        &[
            "platform",
            "impact",
            "--from",
            "3.15.1",
            "--to",
            "3.14.0",
            "--changelog-dir",
            changelog.to_str().unwrap(),
        ],
    )
    .failure()
    .stderr(contains("must be older"));
}

/// `platform impact` prints the tokens the manifest deprecates and their replacements, and a
/// deprecation alone is not a break (exit 0).
#[test]
fn platform_impact_lists_the_tokens_the_manifest_deprecates() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "3.14.0", "platform": "fixture",
            "overrides": [{"target": "60f6e8c5-35be-4c2f-846d-82ef16550cfb",
                "deprecatedIn": "3.2.0", "deprecatedComment": "merged for this platform",
                "replacedBy": "daa213d5-de2d-4738-b324-be4bdd92d937"}]})
        .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let changelog = repo_root().join("packages/design-data/changelog");
    design_data(
        project.path(),
        &[
            "platform",
            "impact",
            "--to",
            "3.15.1",
            "--changelog-dir",
            changelog.to_str().unwrap(),
        ],
    )
    .success()
    .stdout(contains("DEPRECATED by this platform (1)"))
    .stdout(contains("since 3.2.0, replaced by"))
    .stdout(contains("merged for this platform"))
    .stdout(contains("(/overrides/0)"));
}

#[cfg(unix)]
/// A project whose `[source]` is a github tag, served from a pre-filled cache (a symlink to this
/// checkout's `packages/`) so no test touches the network, and a manifest with `foundation`.
fn pinned_project(foundation: &str, source_tag: &str) -> (tempfile::TempDir, tempfile::TempDir) {
    let cache = tempfile::tempdir().expect("cache dir");
    let segment = source_tag.replace(['/', '@'], "-");
    // `<repo>@tag-<tag with / and @ as ->`: the tag already starts with `-`, so this is `tag--`
    // in the directory name and not `tag---`.
    let root = cache.path().join(format!(
        "sources/github/adobe-spectrum-design-data@tag-{segment}"
    ));
    fs::create_dir_all(&root).unwrap();
    std::os::unix::fs::symlink(repo_root().join("packages"), root.join("packages")).unwrap();
    fs::write(root.join(".complete"), "3").unwrap();
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": foundation, "platform": "fixture"})
            .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[source]\ntype = \"github\"\nrepo = \"adobe/spectrum-design-data\"\ntag = \"{source_tag}\"\n\n[platforms]\nfixture = \"manifest.json\"\n"
        ),
    )
    .unwrap();
    (project, cache)
}

#[cfg(unix)]
fn with_cache(
    project: &std::path::Path,
    cache: &std::path::Path,
    args: &[&str],
) -> assert_cmd::assert::Assert {
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .current_dir(project)
        .env("DESIGN_DATA_CACHE_DIR", cache)
        // A cache miss must fail loudly, not quietly download the tag: nothing is listening.
        .env("HTTPS_PROXY", "http://127.0.0.1:9")
        .env("https_proxy", "http://127.0.0.1:9")
        .args(args)
        .assert()
}

/// h890.36.4 (GH #1741): the pin is written twice, in the manifest and in `[source]`.
#[cfg(unix)]
#[test]
fn validate_manifest_and_show_report_a_foundation_pin_mismatch() {
    let (project, cache) = pinned_project(
        "@adobe/spectrum-design-data@3.9.0",
        "@adobe/spectrum-design-data@3.10.0",
    );
    with_cache(
        project.path(),
        cache.path(),
        &["validate-manifest", "--platform", "fixture"],
    )
    .code(1)
    .stderr(contains("MANIFEST-002 (validate-manifest)"))
    .stderr(contains("'3.9.0'"))
    .stderr(contains("'3.10.0'"));
    let out = with_cache(
        project.path(),
        cache.path(),
        &[
            "validate-manifest",
            "--platform",
            "fixture",
            "--format",
            "json",
        ],
    )
    .code(1)
    .get_output()
    .stdout
    .clone();
    let report: serde_json::Value = serde_json::from_slice(&out).expect("json report");
    assert_eq!(report["pin"]["status"], "mismatch");
    // `platform show` compares with the source, not the embedded build, and does not fail.
    with_cache(
        project.path(),
        cache.path(),
        &["platform", "show", "fixture"],
    )
    .success()
    .stdout(contains("MISMATCH"))
    .stdout(contains("3.10.0"))
    .stdout(contains("embedded").not());
}

/// `platform doctor` reports the two pins disagreeing as a failed `pin` check (MANIFEST-002), next
/// to the other checks. The github source is served from a pre-filled cache; the network is
/// blocked, so a cache miss fails loudly.
#[cfg(unix)]
#[test]
fn platform_doctor_reports_a_foundation_pin_mismatch() {
    let (project, cache) = pinned_project(
        "@adobe/spectrum-design-data@3.9.0",
        "@adobe/spectrum-design-data@3.10.0",
    );
    with_cache(
        project.path(),
        cache.path(),
        &["platform", "doctor", "fixture"],
    )
    .code(1)
    .stdout(contains("FAIL pin"))
    .stdout(contains("3.9.0"))
    .stdout(contains("3.10.0"))
    .stdout(contains("MANIFEST-002"));
    let (ok, ok_cache) = pinned_project(
        "@adobe/spectrum-design-data@3.10.0",
        "@adobe/spectrum-design-data@3.10.0",
    );
    with_cache(
        ok.path(),
        ok_cache.path(),
        &["platform", "doctor", "fixture"],
    )
    .stdout(contains("ok   pin"));
}

#[cfg(unix)]
#[test]
fn matching_pins_pass_with_or_without_the_package_prefix() {
    let (project, cache) = pinned_project("3.10.0", "@adobe/spectrum-design-data@3.10.0");
    with_cache(
        project.path(),
        cache.path(),
        &["validate-manifest", "--platform", "fixture"],
    )
    .success()
    .stdout(contains("is valid"));
    with_cache(
        project.path(),
        cache.path(),
        &["platform", "show", "fixture"],
    )
    .success()
    .stdout(contains("pins agree"))
    .stdout(contains("may be drifted").not());
}

/// A manifest from outside the project (`--manifest`, or a remote platform entry fetched into
/// the cache) pins its own foundation: it is not compared with this project's `[source]`.
#[cfg(unix)]
#[test]
fn a_manifest_from_outside_the_project_is_not_compared_with_its_source() {
    let (project, cache) = pinned_project(
        "@adobe/spectrum-design-data@3.10.0",
        "@adobe/spectrum-design-data@3.10.0",
    );
    let elsewhere = tempfile::tempdir().expect("other repo");
    fs::write(
        elsewhere.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "platform": "fixture",
            "foundationVersion": "@adobe/spectrum-design-data@3.9.0"})
        .to_string(),
    )
    .unwrap();
    let foreign = elsewhere.path().join("manifest.json");
    let out = with_cache(
        project.path(),
        cache.path(),
        &[
            "validate-manifest",
            "--manifest",
            foreign.to_str().unwrap(),
            "--format",
            "json",
        ],
    )
    .success()
    .get_output()
    .stdout
    .clone();
    let report: serde_json::Value = serde_json::from_slice(&out).expect("json report");
    assert_eq!(report["pin"]["status"], "skipped", "{report}");
    assert!(
        report["pin"]["reason"]
            .as_str()
            .unwrap()
            .contains("not in this project"),
        "{report}"
    );
    // The project's own manifest, with the same different pin, is still compared.
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "platform": "fixture",
            "foundationVersion": "@adobe/spectrum-design-data@3.9.0"})
        .to_string(),
    )
    .unwrap();
    with_cache(
        project.path(),
        cache.path(),
        &["validate-manifest", "--platform", "fixture"],
    )
    .code(1)
    .stderr(contains("MANIFEST-002"));
}

#[test]
fn a_path_source_is_not_compared_with_the_manifest_pin() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({"specVersion": "1.0.0-draft", "foundationVersion": "@adobe/spectrum-design-data@3.9.0",
            "platform": "fixture"})
        .to_string(),
    )
    .unwrap();
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[source]\ntype = \"path\"\nroot = \"{}\"\n\n[platforms]\nfixture = \"manifest.json\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    design_data(
        project.path(),
        &["validate-manifest", "--platform", "fixture"],
    )
    .success()
    .stdout(contains("is valid"));
    design_data(project.path(), &["platform", "show", "fixture"])
        .success()
        .stdout(contains("not compared"));
}

#[test]
fn catalog_export_into_reused_dir_removes_stale_files() {
    let out = tempfile::tempdir().expect("out dir");
    let out_arg = out.path().to_str().unwrap();
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--platform", "ios", "--out", out_arg],
    )
    .success();
    assert!(out.path().join("components/tab-bar-ios.json").is_file());

    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out_arg],
    )
    .success();
    assert!(!out.path().join("components/tab-bar-ios.json").exists());
    assert!(!out.path().join("guidelines/tab-bar-ios.json").exists());
    assert!(out.path().join("components/accordion.json").is_file());
}

#[test]
fn catalog_export_removes_stale_icon_sets() {
    let out = tempfile::tempdir().expect("out dir");
    fs::create_dir_all(out.path().join("icons")).unwrap();
    fs::write(out.path().join("icons/old.json"), "{}").unwrap();
    design_data(
        repo_root().as_path(),
        &["catalog", "export", "--out", out.path().to_str().unwrap()],
    )
    .success();
    assert!(!out.path().join("icons/old.json").exists());
}

/// p6ga.8.1: `render` applies the platform cascade. A fixture platform that drops a token
/// the button recipe binds makes the render name the platform in a warning; the real iOS
/// manifest (p6ga.8.2) and no platform both stay silent.
#[test]
fn render_applies_the_selected_platform_and_names_it_in_diagnostics() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "fixture-drop",
            "exclude": ["property=height"]
        })
        .to_string(),
    )
    .expect("write manifest");
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[source]\ntype = \"path\"\nroot = \"{}\"\n[platforms]\nfixture-drop = \"manifest.json\"\n",
            repo_root().display()
        ),
    )
    .expect("write config");
    Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(project.path())
        .args([
            "render",
            "button",
            "--platform",
            "fixture-drop",
            "--format",
            "scene",
        ])
        .assert()
        .success()
        .stderr(contains(
            "warning: platform 'fixture-drop': minHeight: no relationship 'minimum-height'",
        ));

    for args in [
        &["render", "button", "--platform", "ios", "--format", "scene"][..],
        &["render", "button", "--format", "scene"][..],
    ] {
        Command::cargo_bin("design-data")
            .expect("design-data binary")
            .current_dir(repo_root())
            .args(args)
            .assert()
            .success()
            .stderr(contains("warning").not());
    }
}

/// h890.36.5: `render --strict` turns an unresolved binding into exit 1 (output is still
/// written); without it the same render exits 0, and a clean render passes `--strict`.
#[test]
fn render_strict_fails_on_an_unresolved_binding() {
    let project = tempfile::tempdir().expect("temp project dir");
    fs::write(
        project.path().join("manifest.json"),
        json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "fixture-drop",
            "exclude": ["property=height"]
        })
        .to_string(),
    )
    .expect("write manifest");
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[source]\ntype = \"path\"\nroot = \"{}\"\n[platforms]\nfixture-drop = \"manifest.json\"\n",
            repo_root().display()
        ),
    )
    .expect("write config");
    let render = |strict: bool| {
        let mut cmd = Command::cargo_bin("design-data").expect("design-data binary");
        cmd.current_dir(project.path()).args([
            "render",
            "button",
            "--platform",
            "fixture-drop",
            "--format",
            "scene",
        ]);
        if strict {
            cmd.arg("--strict");
        }
        cmd.assert()
    };
    render(false).success();
    render(true)
        .code(1)
        .stderr(contains("--strict:"))
        .stdout(contains("\"nodes\""));
    Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(repo_root())
        .args(["render", "button", "--format", "scene", "--strict"])
        .assert()
        .success();
}

/// p6ga.8.37: a platform with `componentAliases` (button -> button-ios) and its own recipe.
/// The data is a fixture so the test does not depend on the real iOS button data.
fn alias_fixture_project() -> tempfile::TempDir {
    let project = tempfile::tempdir().expect("temp project dir");
    let root = project.path();
    let ext = root.join("extensions");
    fs::create_dir_all(ext.join("components")).expect("components dir");
    fs::create_dir_all(ext.join("visuals")).expect("visuals dir");
    fs::write(
        root.join("manifest.json"),
        json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "fixture-alias",
            "componentAliases": { "button": "button-ios" }
        })
        .to_string(),
    )
    .expect("write manifest");
    fs::write(
        ext.join("components/button-ios.json"),
        json!({
            "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/component.schema.json",
            "$id": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/components/button-ios.json",
            "specVersion": "1.0.0-draft",
            "name": "button-ios",
            "displayName": "Button (iOS)",
            "meta": {
                "category": "actions",
                "documentationUrl": "https://spectrum.adobe.com/page/button/"
            },
            "options": {}
        })
        .to_string(),
    )
    .expect("write component");
    fs::write(
        ext.join("visuals/button-ios.json"),
        json!({
            "component": "button-ios",
            "root": "box",
            "sizeScale": { "m": 100 },
            "parts": { "box": { "kind": "box", "props": {
                "height": { "value": 33 },
                "fill": { "value": "rgb(1, 2, 3)" }
            } } }
        })
        .to_string(),
    )
    .expect("write recipe");
    fs::create_dir_all(ext.join("implementations")).expect("implementations dir");
    fs::write(
        ext.join("implementations/button-ios.json"),
        json!({
            "component": "button-ios",
            "implementations": [
                { "platform": "ios", "componentName": "SPButton", "package": "spectrum-ios" }
            ]
        })
        .to_string(),
    )
    .expect("write implementation");
    fs::write(
        root.join(".design-data.toml"),
        format!(
            "[source]\ntype = \"path\"\nroot = \"{}\"\n[platforms]\nfixture-alias = \"manifest.json\"\n",
            repo_root().display()
        ),
    )
    .expect("write config");
    project
}

fn render_scene(project: &std::path::Path, args: &[&str]) -> serde_json::Value {
    let out = Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(project)
        .arg("render")
        .args(args)
        .args(["--format", "scene"])
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    serde_json::from_slice(&out).expect("scene json")
}

#[test]
fn render_follows_a_component_alias_to_the_platform_recipe() {
    let project = alias_fixture_project();
    let via_alias = render_scene(project.path(), &["button", "--platform", "fixture-alias"]);
    let root = &via_alias["nodes"][0];
    assert_eq!(root["fill"], "rgb(1, 2, 3)", "{via_alias}");
    assert_eq!(root["h"], 33.0, "{via_alias}");
    // The alias target is still renderable by name, with the same scene.
    let direct = render_scene(
        project.path(),
        &["button-ios", "--platform", "fixture-alias"],
    );
    assert_eq!(via_alias, direct);
    // Without the platform, `button` is the foundation recipe and `button-ios` has none.
    let foundation = render_scene(project.path(), &["button"]);
    assert_ne!(foundation["nodes"][0]["fill"], "rgb(1, 2, 3)");
    Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(project.path())
        .args(["render", "button-ios"])
        .assert()
        .failure()
        .stderr(contains("no visual recipe for 'button-ios'"));
}

/// p6ga.8.40: the real iOS manifest aliases `button` to `button-ios`, so `render button
/// --platform ios` draws the iOS recipe (its own size and Primary fill) and plain `render
/// button` stays the foundation recipe.
#[test]
fn ios_render_button_draws_button_ios_and_foundation_is_unchanged() {
    let root = repo_root();
    let ios = render_scene(&root, &["button", "--platform", "ios"]);
    assert_eq!(ios["component"], "button-ios", "{ios}");
    let container = &ios["nodes"][0];
    // The radius comes from the size token (20 for m) and is clamped to half the 39.04 high
    // container, so the corner is a pill: radius == min(token value, height / 2).
    let radius_token = container["tokens"]
        .as_array()
        .and_then(|t| t.iter().find(|t| t["prop"] == "cornerRadius"))
        .unwrap_or_else(|| panic!("no cornerRadius token in {ios}"));
    assert_eq!(radius_token["token"], "button-md-radius-capsule", "{ios}");
    let token_value: f64 = radius_token["value"]
        .as_str()
        .and_then(|v| v.strip_suffix("px"))
        .and_then(|v| v.parse().ok())
        .unwrap_or_else(|| panic!("unexpected radius value in {ios}"));
    assert_eq!(token_value, 20.0, "{ios}");
    assert_eq!(
        container["radius"].as_f64().unwrap(),
        token_value.min(container["h"].as_f64().unwrap() / 2.0),
        "{ios}"
    );
    // Figma m: 95 x 39 (icon 19.33 + gap 6 + label 18px, 14 + 8 padding); the label line height is the bound 23.04.
    // The label is measured with the committed Source Sans 3 table ("Label" at 600: 42.828 px), 1.4 px wider than Figma's Adobe Clean.
    let near = |v: &serde_json::Value, want: f64| (v.as_f64().unwrap() - want).abs() < 1e-6;
    assert!(near(&container["w"], 96.158), "{ios}");
    assert!(near(&container["h"], 39.04), "{ios}");
    let label = ios["nodes"]
        .as_array()
        .and_then(|n| n.iter().find(|n| n["part"] == "label"))
        .unwrap_or_else(|| panic!("no label node in {ios}"));
    assert_eq!(label["font_size"], 18.0, "{ios}");
    assert_eq!(label["font_weight"], "600", "{ios}");
    assert!(near(&label["h"], 23.04), "{ios}");
    assert_eq!(label["font_family"], "Adobe Clean Spectrum VF", "{ios}");
    let direct = render_scene(&root, &["button-ios", "--platform", "ios"]);
    assert_eq!(ios, direct);
    let primary = render_scene(
        &root,
        &["button", "--platform", "ios", "--option", "style=primary"],
    );
    assert_eq!(
        primary["nodes"][0]["fill"], "rgba(0, 0, 0, 0.84)",
        "{primary}"
    );

    let foundation = render_scene(&root, &["button"]);
    assert_eq!(foundation["component"], "button", "{foundation}");
    assert_eq!(foundation["nodes"][0]["radius"], 16.0, "{foundation}");
    assert_ne!(foundation["nodes"][0]["w"], container["w"]);
    design_data(root.as_path(), &["render", "button-ios"])
        .failure()
        .stderr(contains("no visual recipe for 'button-ios'"));
}

/// p6ga.8.20: the iOS manifest aliases `switch` to `switch-ios`, the native UISwitch in a list
/// row (Figma .Switch 11368:7089): a 51x31 capsule, a 27 knob inset 2, the accent fill when on,
/// and the whole component at 0.6 opacity when disabled.
#[test]
fn ios_render_switch_draws_the_native_switch_row() {
    let root = repo_root();
    let part = |scene: &serde_json::Value, name: &str| -> serde_json::Value {
        scene["nodes"]
            .as_array()
            .and_then(|n| n.iter().find(|n| n["part"] == name).cloned())
            .unwrap_or_else(|| panic!("no {name} in {scene}"))
    };
    let off = render_scene(&root, &["switch", "--platform", "ios"]);
    assert_eq!(off["component"], "switch-ios", "{off}");
    assert!(off.get("opacity").is_none(), "{off}");
    assert_eq!(part(&off, "container")["h"], 45.0, "{off}");
    let (track, knob) = (part(&off, "track"), part(&off, "handle"));
    assert_eq!(
        (track["w"].as_f64(), track["h"].as_f64()),
        (Some(51.0), Some(31.0))
    );
    assert_eq!(track["radius"], 15.5, "{off}");
    assert_eq!(track["fill"], "rgba(0, 0, 0, 0.09)", "{off}");
    assert_eq!(knob["w"], 27.0, "{off}");
    assert_eq!(
        knob["x"].as_f64().unwrap() - track["x"].as_f64().unwrap(),
        2.0
    );

    let on = render_scene(
        &root,
        &["switch", "--platform", "ios", "--option", "isSelected=true"],
    );
    let (track, knob) = (part(&on, "track"), part(&on, "handle"));
    assert_eq!(track["fill"], "rgb(59, 99, 251)", "{on}");
    let knob_end = knob["x"].as_f64().unwrap() + 27.0;
    assert_eq!(track["x"].as_f64().unwrap() + 51.0 - knob_end, 2.0, "{on}");

    let disabled = render_scene(
        &root,
        &["switch", "--platform", "ios", "--option", "isDisabled=true"],
    );
    assert_eq!(disabled["opacity"], 0.6, "{disabled}");

    let foundation = render_scene(&root, &["switch"]);
    assert_eq!(foundation["component"], "switch", "{foundation}");
}

#[test]
fn site_lists_the_alias_key_with_the_target_data_and_hides_the_target() {
    let project = alias_fixture_project();
    let site = |platform: &[&str], out: &str| -> serde_json::Value {
        let dir = project.path().join(out);
        Command::cargo_bin("design-data")
            .expect("design-data binary")
            .current_dir(project.path())
            .args([
                "site",
                "--data-only",
                "--components",
                "button,button-ios",
                "--out",
            ])
            .arg(&dir)
            .args(platform)
            .assert()
            .success();
        serde_json::from_str(&fs::read_to_string(dir.join("data.json")).expect("data.json"))
            .expect("data.json parses")
    };
    let with = site(&["--platform", "fixture-alias"], "with");
    let list = with["components"].as_array().expect("components");
    assert_eq!(list.len(), 1, "alias target is hidden: {list:?}");
    assert_eq!(list[0]["name"], "button");
    assert_eq!(list[0]["aliasOf"], "button-ios");
    assert_eq!(list[0]["source"], "platform");
    assert_eq!(list[0]["hasVisual"], true);
    assert_eq!(with["byName"]["button"]["name"], "button-ios");

    let without = site(&[], "without");
    assert!(without["components"][0].get("source").is_none());
    assert!(without["components"][0].get("aliasOf").is_none());
}

/// p6ga.8.72: under a platform the site lists only components that platform implements.
#[test]
fn site_under_a_platform_lists_only_implemented_components() {
    let project = alias_fixture_project();
    let names = |platform: &[&str], out: &str| -> Vec<String> {
        let dir = project.path().join(out);
        Command::cargo_bin("design-data")
            .expect("design-data binary")
            .current_dir(project.path())
            .args([
                "site",
                "--data-only",
                "--components",
                "badge,button,button-ios",
                "--out",
            ])
            .arg(&dir)
            .args(platform)
            .assert()
            .success();
        let data: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(dir.join("data.json")).expect("data.json"))
                .expect("data.json parses");
        data["components"]
            .as_array()
            .expect("components")
            .iter()
            .map(|c| c["name"].as_str().unwrap().to_string())
            .collect()
    };
    // badge has no fixture-alias implementation row, so it is hidden under the platform.
    assert_eq!(names(&["--platform", "fixture-alias"], "with"), ["button"]);
    assert_eq!(names(&[], "without"), ["badge", "button"]);
}

#[test]
fn a_malformed_recipe_names_its_file() {
    let project = tempfile::tempdir().expect("temp dir");
    let visuals = project.path().join("visuals");
    fs::create_dir_all(&visuals).expect("visuals dir");
    fs::write(visuals.join("broken.json"), "{ not json").expect("write recipe");
    Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(repo_root())
        .args(["render", "button", "--visuals-path"])
        .arg(&visuals)
        .assert()
        .failure()
        .stderr(contains("broken.json"));
}

#[test]
fn platform_names_converts_an_exclude_manifest_with_the_same_applied_names() {
    let project = setup_project_with_named_platform();
    let manifest = project.path().join("rsp.manifest.json");
    let names = |c: &mut Command| -> String {
        let out = c
            .current_dir(project.path())
            .args(["platform", "names", "rsp"])
            .assert()
            .success()
            .get_output()
            .stdout
            .clone();
        String::from_utf8(out).expect("utf8")
    };
    // The platform adds its own token and relationship: neither is a name to include.
    let ext = project.path().join("extensions");
    fs::create_dir_all(ext.join("tokens")).expect("tokens dir");
    fs::create_dir_all(ext.join("relationships")).expect("relationships dir");
    fs::write(
        ext.join("tokens/own.tokens.json"),
        json!([{ "name": { "property": "elevation", "component": "zz-fixture" },
                 "value": "4px", "uuid": "9c858f9c-1d90-4f1a-8c1a-1f1a1f1a1f11" }])
        .to_string(),
    )
    .expect("write extension token");
    fs::write(
        ext.join("relationships/own.json"),
        json!({ "scope": { "component": "zz-fixture", "property": "elevation" },
                "value": "4px", "uuid": "9c858f9c-1d90-4f1a-8c1a-1f1a1f1a1f12" })
        .to_string(),
    )
    .expect("write extension relationship");
    let base = json!({
        "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "react-spectrum",
        "exclude": ["component=button"],
    });
    fs::write(&manifest, base.to_string()).expect("write exclude manifest");
    let before = names(&mut Command::cargo_bin("design-data").expect("binary"));
    assert!(before.contains("\"tokens\""));
    assert!(!before.contains("\"button-"));
    assert!(!before.contains("zz-fixture") && !before.contains("1f1a1f12"));

    fs::write(project.path().join("names.json"), &before).expect("write names");
    let converted = json!({
        "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": "react-spectrum",
        "includeNames": "names.json",
    });
    fs::write(&manifest, converted.to_string()).expect("write includeNames manifest");
    let after = names(&mut Command::cargo_bin("design-data").expect("binary"));
    assert_eq!(before, after);

    fs::write(
        project.path().join("names.json"),
        json!({ "tokens": ["no-such-token-name"] }).to_string(),
    )
    .expect("write bad names");
    Command::cargo_bin("design-data")
        .expect("binary")
        .current_dir(project.path())
        .args(["platform", "names", "rsp"])
        .assert()
        .failure();
}

/// Copy `platforms/<id>` into `dst`, and write a names-form twin of its manifest next to it:
/// the `exclude` entries that name tokens and the relationship `remove` ops are replaced by the
/// `platform names` output; mode-level excludes (`colorScheme=`, `scale=`, `contrast=`) stay.
fn real_platform_parity(id: &str) {
    fn copy_all(from: &std::path::Path, to: &std::path::Path) {
        fs::create_dir_all(to).expect("mkdir");
        for e in fs::read_dir(from).expect("read dir").flatten() {
            let (p, t) = (e.path(), to.join(e.file_name()));
            if p.is_dir() {
                copy_all(&p, &t);
            } else {
                fs::copy(&p, &t).expect("copy");
            }
        }
    }
    let project = tempfile::tempdir().expect("temp project");
    let (orig, conv) = (project.path().join("orig"), project.path().join("conv"));
    copy_all(&repo_root().join("platforms").join(id), &orig);
    copy_all(&orig, &conv);
    fs::write(
        project.path().join(".design-data.toml"),
        format!(
            "[platforms]\norig = \"orig/manifest.json\"\nconv = \"conv/manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .expect("write config");
    let run = |args: &[&str]| -> String {
        let out = Command::cargo_bin("design-data")
            .expect("binary")
            .current_dir(project.path())
            .args(args)
            .assert()
            .success()
            .get_output()
            .stdout
            .clone();
        String::from_utf8(out).expect("utf8")
    };
    let names = run(&["platform", "names", "orig"]);
    fs::write(conv.join("names.json"), &names).expect("write names");

    let mut manifest: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(conv.join("manifest.json")).expect("read"))
            .expect("parse");
    let kept: Vec<serde_json::Value> = manifest["exclude"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|q| {
            let q = q.as_str().unwrap_or("");
            ["colorScheme=", "scale=", "contrast="]
                .iter()
                .any(|p| q.starts_with(p))
        })
        .collect();
    let obj = manifest.as_object_mut().expect("object");
    obj.remove("exclude");
    if !kept.is_empty() {
        obj.insert("exclude".into(), kept.into());
    }
    obj.insert("includeNames".into(), json!("names.json"));
    fs::write(conv.join("manifest.json"), manifest.to_string()).expect("write manifest");
    let rel_dir = conv.join("extensions/relationships");
    if rel_dir.is_dir() {
        for e in fs::read_dir(&rel_dir).expect("read").flatten() {
            let mut v: serde_json::Value =
                serde_json::from_str(&fs::read_to_string(e.path()).expect("read")).expect("json");
            if let Some(a) = v.as_array_mut() {
                a.retain(|r| r.get("op").and_then(|o| o.as_str()) != Some("remove"));
                fs::write(e.path(), v.to_string()).expect("write");
            }
        }
    }

    assert_eq!(
        names,
        run(&["platform", "names", "conv"]),
        "{id}: applied names differ"
    );
    let uuids = |platform: &str| -> Vec<String> {
        let out = run(&[
            "query",
            "--platform",
            platform,
            "--filter",
            "property!=zz-no-such-property",
            "--format",
            "json",
        ]);
        let mut u: Vec<String> = serde_json::from_str::<Vec<serde_json::Value>>(&out)
            .expect("records")
            .iter()
            .filter_map(|r| r["uuid"].as_str().map(str::to_string))
            .collect();
        u.sort();
        u
    };
    let (a, b) = (uuids("orig"), uuids("conv"));
    assert!(!a.is_empty());
    assert_eq!(a, b, "{id}: query --platform records differ");
}

#[test]
fn ios_names_form_is_identical_to_its_exclude_form() {
    real_platform_parity("ios");
}

#[test]
fn web_components_names_form_is_identical_to_its_exclude_form() {
    real_platform_parity("web-components");
}

#[test]
fn react_spectrum_names_form_is_identical_to_its_exclude_form() {
    real_platform_parity("react-spectrum");
}
