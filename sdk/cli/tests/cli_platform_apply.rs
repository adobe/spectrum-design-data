// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `design-data platform diff` and `design-data platform apply`.

use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::Command;
use predicates::prelude::PredicateBooleanExt;
use predicates::str::contains;
use serde_json::{json, Value};

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

/// A project over this checkout's data with platform `fixture` (`manifest`) and, when given,
/// platform `other` (`other_manifest`).
fn project(manifest: Value, other_manifest: Option<Value>) -> tempfile::TempDir {
    let p = tempfile::tempdir().expect("temp project dir");
    let mut platforms = String::from("fixture = \"manifest.json\"\n");
    fs::write(p.path().join("manifest.json"), manifest.to_string()).unwrap();
    if let Some(m) = other_manifest {
        fs::create_dir_all(p.path().join("other")).unwrap();
        fs::write(p.path().join("other/manifest.json"), m.to_string()).unwrap();
        platforms.push_str("other = \"other/manifest.json\"\n");
    }
    fs::write(
        p.path().join(".design-data.toml"),
        format!(
            "[source]\ntype = \"path\"\nroot = \"{}\"\n\n[platforms]\n{platforms}",
            repo_root().display()
        ),
    )
    .unwrap();
    p
}

fn base_manifest(platform: &str) -> Value {
    json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "platform": platform})
}

/// Write `extensions/` fragments for the `fixture` platform: a token, a mode set, a field and
/// a registry term.
fn add_extensions(p: &Path) {
    let write = |rel: &str, v: Value| {
        let path = p.join("extensions").join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, v.to_string()).unwrap();
    };
    write(
        "tokens/fixture.tokens.json",
        json!([{
            "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
            "name": {"property": "fixture-gap"},
            "value": "7px",
            "uuid": "11111111-2222-4333-8444-555555555555"
        }]),
    );
    write(
        "mode-sets/fixture-axis.json",
        json!({"name": "fixture-axis", "modes": ["a", "b"], "default": "a"}),
    );
    write(
        "fields/fixture-field.json",
        json!({"name": "fixture-field", "kind": "semantic", "validation": "advisory",
               "serialization": {"position": 90}, "description": "added by the manifest"}),
    );
    write(
        "registry/states.json",
        json!({"values": [{"id": "fixture-state", "label": "Fixture state"}]}),
    );
}

fn extended_project() -> tempfile::TempDir {
    let p = project(base_manifest("fixture"), None);
    add_extensions(p.path());
    p
}

fn cli(p: &Path, args: &[&str]) -> assert_cmd::assert::Assert {
    Command::cargo_bin("design-data")
        .expect("design-data binary")
        .current_dir(p)
        .args(args)
        .assert()
}

fn read_json(path: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn diff_prints_a_table_with_provenance() {
    let p = extended_project();
    cli(p.path(), &["platform", "diff", "fixture"])
        .success()
        .stdout(contains("platform diff: foundation -> fixture"))
        .stdout(contains("PROVENANCE"))
        .stdout(contains("fixture-gap"))
        .stdout(contains("head:/extensions/tokens/0"));
}

#[test]
fn diff_json_carries_each_changes_provenance() {
    let p = extended_project();
    let out = cli(p.path(), &["platform", "diff", "fixture", "--json"])
        .success()
        .get_output()
        .stdout
        .clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert_eq!(v["base"], "foundation");
    assert_eq!(v["head"], "fixture");
    let change = v["diff"]["changes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| {
            c["name"]
                .as_str()
                .is_some_and(|n| n.contains("fixture-gap"))
        })
        .expect("the added token is a change");
    assert_eq!(change["change"], "added");
    assert_eq!(change["provenance"][0]["side"], "head");
    assert_eq!(change["provenance"][0]["entry"], "/extensions/tokens/0");
}

#[test]
fn diff_reports_a_component_rename_once_with_its_cascade_rolled_up() {
    let p = project(base_manifest("fixture"), None);
    let dir = p.path().join("extensions/components");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("rename.json"),
        json!({"op": "rename", "uuid": "0b67ab36-5674-4aea-95f6-953758d5d9d3", "name": "push-button"})
            .to_string(),
    )
    .unwrap();
    cli(p.path(), &["platform", "diff", "fixture"])
        .success()
        .stdout(contains("1 change(s)"))
        .stdout(contains("button -> push-button"))
        .stdout(contains("rolled up"))
        .stdout(contains("head:/extensions/components/0"));
    let out = cli(p.path(), &["platform", "diff", "fixture", "--json"])
        .success()
        .get_output()
        .stdout
        .clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    let changes = v["diff"]["changes"].as_array().unwrap();
    assert_eq!(changes.len(), 1, "{changes:#?}");
    assert_eq!(changes[0]["change"], "renamed");
    assert_eq!(changes[0]["before"], "button");
    assert!(changes[0]["cascade"].as_array().unwrap().len() > 10);
}

#[test]
fn diff_against_compares_two_platforms() {
    let p = {
        let p = project(base_manifest("fixture"), Some(base_manifest("other")));
        add_extensions(p.path());
        p
    };
    cli(
        p.path(),
        &["platform", "diff", "fixture", "--against", "other"],
    )
    .success()
    .stdout(contains("platform diff: other -> fixture"))
    .stdout(contains("fixture-gap"));
    cli(
        p.path(),
        &["platform", "diff", "other", "--against", "other"],
    )
    .success()
    .stdout(contains("0 change(s)"));
}

#[test]
fn apply_writes_every_record_kind() {
    let p = extended_project();
    let out = p.path().join("out");
    cli(
        p.path(),
        &[
            "platform",
            "apply",
            "fixture",
            "--out",
            out.to_str().unwrap(),
        ],
    )
    .success()
    .stdout(contains("wrote platform `fixture`"));
    for d in [
        "tokens",
        "relationships",
        "components",
        "mode-sets",
        "visuals",
        "fields",
        "registry",
    ] {
        assert!(
            fs::read_dir(out.join(d)).unwrap().next().is_some(),
            "{d} is empty"
        );
    }
    let tokens = read_json(&out.join("tokens/platform.tokens.json"));
    assert_eq!(tokens[0]["uuid"], "11111111-2222-4333-8444-555555555555");
    let modes = read_json(&out.join("mode-sets/fixture-axis.json"));
    assert_eq!(modes["default"], "a");
    assert_eq!(
        read_json(&out.join("fields/fixture-field.json"))["description"],
        "added by the manifest"
    );
    let states = read_json(&out.join("registry/states.json"));
    assert!(states["values"]
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["id"] == "fixture-state"));
}

#[test]
fn apply_keeps_object_form_modes_and_their_uuids() {
    let p = extended_project();
    fs::write(
        p.path().join("extensions/mode-sets/fixture-axis.json"),
        json!({
            "name": "fixture-axis",
            "uuid": "7d0b8c2e-5a41-4f3b-9c6d-1e2f3a4b5c6d",
            "modes": ["a", {"name": "b", "uuid": "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10"}],
            "default": "a"
        })
        .to_string(),
    )
    .unwrap();
    let out = p.path().join("out");
    cli(
        p.path(),
        &[
            "platform",
            "apply",
            "fixture",
            "--out",
            out.to_str().unwrap(),
        ],
    )
    .success();
    let modes = read_json(&out.join("mode-sets/fixture-axis.json"));
    assert_eq!(modes["uuid"], "7d0b8c2e-5a41-4f3b-9c6d-1e2f3a4b5c6d");
    assert_eq!(modes["modes"][0], "a");
    assert_eq!(
        modes["modes"][1],
        json!({"name": "b", "uuid": "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10"})
    );
}

#[test]
fn apply_does_not_write_a_removed_modes_uuid_back() {
    let p = extended_project();
    let dir = p.path().join("extensions/mode-sets");
    let w = |f: &str, v: Value| fs::write(dir.join(f), v.to_string()).unwrap();
    w(
        "fixture-axis.json",
        json!({
            "name": "fixture-axis",
            "modes": ["a", {"name": "b", "uuid": "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10"}],
            "default": "a"
        }),
    );
    w(
        "fixture-axis-remove.json",
        json!({"op": "removeMode", "name": "fixture-axis", "mode": "b"}),
    );
    w(
        "fixture-axis-zadd.json",
        json!({"op": "addMode", "name": "fixture-axis", "mode": "b"}),
    );
    let out = p.path().join("out");
    cli(
        p.path(),
        &[
            "platform",
            "apply",
            "fixture",
            "--out",
            out.to_str().unwrap(),
        ],
    )
    .success();
    let modes = read_json(&out.join("mode-sets/fixture-axis.json"));
    assert_eq!(modes["modes"], json!(["a", "b"]));
}

#[test]
fn apply_refuses_a_non_empty_out_unless_forced() {
    let p = project(base_manifest("fixture"), None);
    let out = p.path().join("out");
    fs::create_dir_all(&out).unwrap();
    fs::write(out.join("keep.txt"), "x").unwrap();
    let args = [
        "platform",
        "apply",
        "fixture",
        "--out",
        out.to_str().unwrap(),
    ];
    cli(p.path(), &args)
        .failure()
        .stderr(contains("not").and(contains("--force")));
    assert!(
        !out.join("tokens").exists(),
        "nothing is written on refusal"
    );
    let mut forced = args.to_vec();
    forced.push("--force");
    cli(p.path(), &forced).success();
    assert!(out.join("tokens").is_dir());
    assert!(
        out.join("keep.txt").exists(),
        "unmanaged files are left alone"
    );
}

#[test]
fn apply_refuses_an_out_that_is_or_contains_or_sits_inside_the_dataset() {
    let p = project(base_manifest("fixture"), None);
    let dataset = repo_root().join("packages/design-data");
    let marker = dataset.join("tokens");
    let before = fs::read_dir(&marker).unwrap().count();
    let link = p.path().join("link");
    std::os::unix::fs::symlink(&dataset, &link).unwrap();
    for out in [
        dataset.clone(),
        dataset.join("scratch"),
        repo_root(),
        link.clone(),
        link.join("scratch"),
    ] {
        cli(
            p.path(),
            &[
                "platform",
                "apply",
                "fixture",
                "--out",
                out.to_str().unwrap(),
                "--force",
            ],
        )
        .failure()
        .stderr(contains("unsafe --out"));
    }
    assert_eq!(
        fs::read_dir(&marker).unwrap().count(),
        before,
        "dataset untouched"
    );
    assert!(!dataset.join("scratch").exists());
}

#[test]
fn apply_skips_a_registry_term_the_foundation_already_holds() {
    let p = project(base_manifest("fixture"), None);
    let dir = p.path().join("extensions/registry");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("states.json"),
        json!({"values": [{"id": "hover", "label": "Dup"}, {"id": "fixture-state", "label": "F"}]})
            .to_string(),
    )
    .unwrap();
    let out = p.path().join("out");
    cli(
        p.path(),
        &[
            "platform",
            "apply",
            "fixture",
            "--out",
            out.to_str().unwrap(),
        ],
    )
    .success();
    let states = read_json(&out.join("registry/states.json"));
    let ids: Vec<&str> = states["values"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids.iter().filter(|i| **i == "hover").count(), 1, "{ids:?}");
    assert!(ids.contains(&"fixture-state"));
}

#[test]
fn force_removes_stale_files_in_the_managed_directories() {
    let p = project(base_manifest("fixture"), None);
    let out = p.path().join("out");
    let args = [
        "platform",
        "apply",
        "fixture",
        "--out",
        out.to_str().unwrap(),
        "--force",
    ];
    for d in [
        "tokens",
        "relationships",
        "components",
        "mode-sets",
        "visuals",
        "fields",
        "registry",
    ] {
        fs::create_dir_all(out.join(d)).unwrap();
        fs::write(out.join(d).join("stale.json"), "[]").unwrap();
    }
    cli(p.path(), &args).success();
    for d in [
        "tokens",
        "relationships",
        "components",
        "mode-sets",
        "visuals",
        "fields",
        "registry",
    ] {
        assert!(
            !out.join(d).join("stale.json").exists(),
            "{d}/stale.json survived"
        );
    }
}

/// A manifest field with `valueType: "integer"` and a token using it: `platform apply` writes the
/// field without hand edits, and `validate` on the output reports a wrong-typed value (SPEC-137).
fn integer_field_project(level: Value) -> tempfile::TempDir {
    let p = project(base_manifest("fixture"), None);
    let write = |rel: &str, v: Value| {
        let path = p.path().join("extensions").join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, v.to_string()).unwrap();
    };
    write(
        "fields/elevation-level.json",
        json!({"name": "elevationLevel", "kind": "semantic", "registry": null,
               "validation": "none", "serialization": {"position": 91},
               "valueType": "integer", "excludeFromLegacyKey": true}),
    );
    write(
        "tokens/level.tokens.json",
        json!([{
            "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
            "name": {"property": "elevation", "component": "card", "elevationLevel": level},
            "value": "4px",
            "uuid": "9c858f9c-1d90-4f1a-8c1a-1f1a1f1a2f22",
            "excludeFromLegacy": true
        }]),
    );
    p
}

#[test]
fn applied_output_reports_a_wrong_typed_integer_field_value() {
    for (level, errors) in [(json!(2), false), (json!("2"), true)] {
        let p = integer_field_project(level);
        let out = p.path().join("out");
        cli(
            p.path(),
            &[
                "platform",
                "apply",
                "fixture",
                "--out",
                out.to_str().unwrap(),
            ],
        )
        .success();
        assert!(out.join("fields/elevationLevel.json").exists());
        let tokens = out.join("tokens");
        let assert = cli(
            p.path(),
            &["validate", tokens.to_str().unwrap(), "--format", "json"],
        );
        let stdout = String::from_utf8_lossy(&assert.get_output().stdout).to_string();
        assert_eq!(
            stdout.contains("name.elevationLevel must be an integer"),
            errors,
            "{stdout}"
        );
    }
}

/// The tokens a manifest adds are checked against the applied catalog by the manifest commands:
/// a wrong-typed value is SPEC-137 (an error), a name key no catalog declares is MANIFEST-019.
#[test]
fn manifest_commands_check_the_tokens_the_manifest_adds() {
    let good = integer_field_project(json!(2));
    cli(good.path(), &["validate-manifest", "--platform", "fixture"])
        .success()
        .stderr(
            contains("MANIFEST-019")
                .not()
                .and(contains("SPEC-137").not()),
        );

    let bad = integer_field_project(json!("2"));
    cli(bad.path(), &["validate-manifest", "--platform", "fixture"])
        .code(1)
        .stderr(contains("name.elevationLevel must be an integer"));
    cli(bad.path(), &["platform", "doctor", "fixture"])
        .code(1)
        .stdout(contains("FAIL tokens"))
        .stdout(contains("name.elevationLevel must be an integer"));

    // The same token with the field's declaration removed: the catalog lacks the key.
    let lacking = integer_field_project(json!(2));
    fs::remove_file(
        lacking
            .path()
            .join("extensions/fields/elevation-level.json"),
    )
    .unwrap();
    cli(
        lacking.path(),
        &["validate-manifest", "--platform", "fixture"],
    )
    .success()
    .stderr(contains("MANIFEST-019").and(contains("elevationLevel")));
    cli(lacking.path(), &["platform", "doctor", "fixture"])
        .success()
        .stdout(contains("warn tokens"))
        .stdout(contains("MANIFEST-019"));
}
