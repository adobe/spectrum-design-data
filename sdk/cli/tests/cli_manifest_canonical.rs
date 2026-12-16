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
//! foundation: MANIFEST-008 (error), MANIFEST-010, MANIFEST-011, MANIFEST-012 and MANIFEST-016 (warnings).

use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::assert::Assert;
use assert_cmd::Command;
use predicates::prelude::*;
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

/// One valid term per data-carrying registry, with a field that can differ between manifests.
fn data_registry_term(registry: &str, variant: &str) -> Value {
    match registry {
        "facets" => json!({"id": "isHeld", "label": "Held", "source": "interaction",
            "values": ["true", "false"], "stateName": variant}),
        "environment" => json!({"id": "motion", "label": "Motion",
            "values": ["full", "reduced"], "initial": if variant == "a" { "full" } else { "reduced" }}),
        "relationship-contexts" => json!({"id": "halo", "label": variant}),
        _ => json!({"id": "my-banner", "label": "B", "reason": variant}),
    }
}

fn data_registry_project(registry: &str, mine: &str, theirs: &str) -> tempfile::TempDir {
    let file = |v: &str| json!({"values": [data_registry_term(registry, v)]});
    project(
        json!({}),
        &[
            (&format!("extensions/registry/{registry}.json"), file(mine)),
            (
                "peer/manifest.json",
                json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
                    "platform": "other"}),
            ),
            (
                &format!("peer/extensions/registry/{registry}.json"),
                file(theirs),
            ),
        ],
    )
}

const DATA_REGISTRIES: [&str; 4] = [
    "facets",
    "environment",
    "relationship-contexts",
    "behavior-exemptions",
];

#[test]
fn a_peer_with_different_content_is_an_error_for_the_data_registries() {
    for registry in DATA_REGISTRIES {
        let (mine, theirs) = match registry {
            "environment" => ("a", "b"),
            "behavior-exemptions" => ("static-text", "other"),
            _ => ("Held", "Grip"),
        };
        let dir = data_registry_project(registry, mine, theirs);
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
}

#[test]
fn a_peer_with_identical_content_is_an_info_for_the_data_registries() {
    for registry in DATA_REGISTRIES {
        let v = if registry == "environment" {
            "a"
        } else {
            "Held"
        };
        let dir = data_registry_project(registry, v, v);
        run(
            dir.path(),
            &["validate-manifest", "--peer", "peer/manifest.json"],
        )
        .success()
        .stderr(contains("note: MANIFEST-009 (validate-manifest)"))
        .stderr(contains("a candidate to share"));
    }
}

#[test]
fn a_data_registry_term_the_foundation_holds_warns_manifest_015() {
    for (registry, term) in [
        (
            "facets",
            json!({"id": "checked", "label": "X", "source": "interaction", "values": ["a"]}),
        ),
        (
            "environment",
            json!({"id": "direction", "label": "X", "values": ["a"], "initial": "a"}),
        ),
        (
            "relationship-contexts",
            json!({"id": "gap", "label": "Spacing"}),
        ),
        (
            "behavior-exemptions",
            json!({"id": "body", "label": "X", "reason": "static-text"}),
        ),
    ] {
        let dir = project(
            json!({}),
            &[(
                &format!("extensions/registry/{registry}.json"),
                json!({"values": [term]}),
            )],
        );
        run(dir.path(), &["validate-manifest"])
            .success()
            .stderr(contains("MANIFEST-015"));
    }
}

/// The foundation's `action-button` component, with a changed display name, as a manifest entry.
fn replacing_action_button(op: Option<&str>) -> Value {
    let path = repo_root().join("packages/design-data/components/action-button.json");
    let mut record: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
    record["displayName"] = json!("Studio action button");
    if let Some(op) = op {
        record["op"] = json!(op);
    }
    record
}

#[test]
fn replacing_a_foundation_component_without_op_warns_manifest_016() {
    let dir = project(
        json!({}),
        &[(
            "extensions/components/action-button.json",
            replacing_action_button(None),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-016 (validate-manifest)"))
        .stderr(contains("add \"op\": \"replace\""));
    run(dir.path(), &["platform", "doctor"])
        .stdout(contains("warn canonical"))
        .stdout(contains("MANIFEST-016"));
}

#[test]
fn replacing_a_foundation_component_with_op_replace_is_silent() {
    let dir = project(
        json!({}),
        &[(
            "extensions/components/action-button.json",
            replacing_action_button(Some("replace")),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(predicates::str::contains("MANIFEST-016").not());
    run(dir.path(), &["platform", "doctor"]).stdout(contains("ok   canonical"));
}

/// The foundation's `alignment` field with a changed description, as a manifest entry.
fn replacing_alignment(op: Option<&str>) -> Value {
    let path = repo_root().join("packages/design-data/fields/alignment.json");
    let mut record: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
    record["description"] = json!("Studio alignment");
    if let Some(op) = op {
        record["op"] = json!(op);
    }
    record
}

#[test]
fn replacing_a_real_foundation_field_without_op_warns_manifest_016() {
    let dir = project(
        json!({}),
        &[(
            "extensions/fields/alignment.json",
            replacing_alignment(None),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-016 (validate-manifest)"))
        .stderr(contains("fields entry 'alignment'"));
    run(dir.path(), &["platform", "doctor"]).stdout(contains("MANIFEST-016"));
}

#[test]
fn replacing_a_real_foundation_field_with_op_replace_is_silent() {
    let dir = project(
        json!({}),
        &[(
            "extensions/fields/alignment.json",
            replacing_alignment(Some("replace")),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(predicates::str::contains("MANIFEST-016").not());
    run(dir.path(), &["platform", "doctor"])
        .stdout(predicates::str::contains("MANIFEST-016").not());
}

const ACTION_BUTTON_UUID: &str = "53312f10-12fd-4d95-a70d-28a010d53474";

fn renaming_action_button(name: &str, uuid: &str) -> Value {
    json!({"op": "rename", "uuid": uuid, "name": name, "basis": {"name": "action-button"}})
}

#[test]
fn a_component_rename_is_valid_and_doctor_is_clean() {
    let dir = project(
        json!({}),
        &[(
            "extensions/components/action-button.json",
            renaming_action_button("studio-action-button", ACTION_BUTTON_UUID),
        )],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(predicates::str::contains("MANIFEST-01").not());
    run(dir.path(), &["platform", "doctor"]).stdout(contains("ok   canonical"));
}

#[test]
fn a_component_rename_that_cannot_apply_is_manifest_013() {
    for (name, uuid, needle) in [
        (
            "button",
            ACTION_BUTTON_UUID,
            "a name another component already has",
        ),
        (
            "studio-action-button",
            "00000000-0000-4000-8000-000000000000",
            "no foundation component has that uuid",
        ),
    ] {
        let dir = project(
            json!({}),
            &[(
                "extensions/components/action-button.json",
                renaming_action_button(name, uuid),
            )],
        );
        run(dir.path(), &["validate-manifest"])
            .failure()
            .stderr(contains("MANIFEST-013"))
            .stderr(contains(needle));
        run(dir.path(), &["platform", "doctor"])
            .failure()
            .stdout(contains("MANIFEST-013"));
    }
}

#[test]
fn a_component_rename_plus_a_replace_is_manifest_012() {
    let dir = project(
        json!({}),
        &[
            (
                "extensions/components/a-rename.json",
                renaming_action_button("studio-action-button", ACTION_BUTTON_UUID),
            ),
            (
                "extensions/components/b-replace.json",
                replacing_action_button(Some("replace")),
            ),
        ],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-012 (validate-manifest)"));
    run(dir.path(), &["platform", "doctor"]).stdout(contains("MANIFEST-012"));
}

#[test]
fn a_redundant_or_drifted_component_rename_warns() {
    let redundant = project(
        json!({}),
        &[(
            "extensions/components/action-button.json",
            renaming_action_button("action-button", ACTION_BUTTON_UUID),
        )],
    );
    run(redundant.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-010 (validate-manifest)"));
    let mut drifted = renaming_action_button("studio-action-button", ACTION_BUTTON_UUID);
    drifted["basis"] = json!({"name": "old-action-button"});
    let dir = project(
        json!({}),
        &[("extensions/components/action-button.json", drifted)],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-011 (validate-manifest)"));
}

/// `colorScheme`, `scale` and `contrast` are named by legacy output and routing: a platform
/// cannot rename them.
#[test]
fn renaming_a_foundation_mode_set_is_manifest_013() {
    for (uuid, name, old) in [
        (
            "b611028c-2f56-4ffd-9a56-38eefb60673d",
            "colorMode",
            "colorScheme",
        ),
        ("691d0ded-f4f3-4b3c-a32c-d402518d9180", "size", "scale"),
        ("cdd94e2e-dc48-4819-839a-b52a1ef737b0", "level", "contrast"),
    ] {
        let dir = project(
            json!({}),
            &[(
                "extensions/mode-sets/rename.json",
                json!({"op": "rename", "uuid": uuid, "name": name, "basis": {"name": old}}),
            )],
        );
        run(dir.path(), &["validate-manifest"])
            .failure()
            .stderr(contains("MANIFEST-013"))
            .stderr(contains("cannot be renamed"));
        run(dir.path(), &["platform", "doctor"])
            .failure()
            .stdout(contains("MANIFEST-013"));
    }
}

fn new_field(name: &str, position: u64) -> Value {
    json!({"name": name, "kind": "semantic", "registry": null, "validation": "none",
        "serialization": {"position": position}, "required": false})
}

#[test]
fn a_field_at_a_foundation_position_is_manifest_017_error() {
    // `property` holds position 9.
    let dir = project(
        json!({}),
        &[("extensions/fields/f.json", new_field("zzFeel", 9))],
    );
    run(dir.path(), &["validate-manifest"])
        .code(1)
        .stderr(contains("MANIFEST-017 (validate-manifest)"))
        .stderr(contains("foundation field 'property'"));
    run(dir.path(), &["platform", "doctor"])
        .failure()
        .stdout(contains("MANIFEST-017"));
}

#[test]
fn two_manifest_fields_at_one_position_warn_manifest_017() {
    let dir = project(
        json!({}),
        &[
            ("extensions/fields/a.json", new_field("zzFeel", 50)),
            ("extensions/fields/b.json", new_field("zzTone", 50)),
        ],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(contains("MANIFEST-017 (validate-manifest)"))
        .stderr(contains("manifest field 'zzFeel'"));
    run(dir.path(), &["platform", "doctor"]).stdout(contains("warn canonical"));
}

#[test]
fn a_field_with_a_free_position_and_no_tier_is_clean() {
    let dir = project(
        json!({}),
        &[("extensions/fields/f.json", new_field("zzFeel", 50))],
    );
    run(dir.path(), &["validate-manifest"])
        .success()
        .stderr(predicates::str::contains("MANIFEST-017").not());
    run(dir.path(), &["platform", "doctor"]).stdout(contains("ok   canonical"));
}

#[test]
fn a_field_without_a_name_or_position_is_manifest_018_not_a_raw_schema_error() {
    for (record, what) in [
        (
            json!({"kind": "semantic", "registry": null, "validation": "none",
                "serialization": {"position": 50}}),
            "`name`",
        ),
        (
            json!({"name": "zzFeel", "kind": "semantic", "registry": null, "validation": "none"}),
            "`serialization.position`",
        ),
        (
            json!({"name": "zzFeel", "kind": "semantic", "registry": null, "validation": "none",
                "serialization": {"position": 50}, "impliesTokenTier": "bogus"}),
            "`impliesTokenTier`",
        ),
    ] {
        let dir = project(json!({}), &[("extensions/fields/f.json", record)]);
        run(dir.path(), &["platform", "doctor"])
            .failure()
            .stdout(contains("MANIFEST-018"));
        run(dir.path(), &["validate-manifest"])
            .failure()
            .stderr(contains("MANIFEST-018 (validate-manifest)"))
            .stderr(contains(what));
    }
}
