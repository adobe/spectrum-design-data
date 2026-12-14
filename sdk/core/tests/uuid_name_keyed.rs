// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Optional `uuid` on name-keyed records and object-form mode-set `modes` items: schema
//! vectors, one test per reader site, and the write path.

use std::path::{Path, PathBuf};

use design_data_core::authoring::mode_set::{
    add_mode, remove_mode, rename_mode, AddModeInput, RemoveModeInput, RenameModeInput,
};
use design_data_core::graph::TokenGraph;
use design_data_core::schema::SchemaRegistry;
use serde_json::{json, Value};

const U_SET: &str = "7d0b8c2e-5a41-4f3b-9c6d-1e2f3a4b5c6d";
const U_MOBILE: &str = "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10";

fn spec_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data-spec")
}

fn mixed_mode_set() -> Value {
    json!({
        "name": "scale",
        "uuid": U_SET,
        "modes": ["desktop", {"name": "mobile", "uuid": U_MOBILE, "note": "kept"}],
        "default": "desktop"
    })
}

fn write(dir: &Path, file: &str, v: &Value) -> PathBuf {
    let p = dir.join(file);
    std::fs::write(&p, serde_json::to_string_pretty(v).unwrap()).unwrap();
    p
}

fn read(p: &Path) -> Value {
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

#[test]
fn schema_vectors_match_their_verdict() {
    let cases: Vec<Value> = serde_json::from_str(
        &std::fs::read_to_string(spec_dir().join("conformance/uuid-name-keyed/cases.json"))
            .unwrap(),
    )
    .unwrap();
    assert!(cases.len() >= 12);
    let mut failures = Vec::new();
    for c in &cases {
        let name = c["case"].as_str().unwrap();
        let schema = spec_dir()
            .join("schemas")
            .join(c["schema"].as_str().unwrap());
        let errs = SchemaRegistry::validate_value_against_schema_file(&c["doc"], &schema).unwrap();
        let want_valid = c["valid"].as_bool().unwrap();
        if errs.is_empty() != want_valid {
            failures.push(format!("{name}: valid={want_valid} but errors={errs:?}"));
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn catalog_reader_normalizes_object_modes_and_records_uuids() {
    let dir = tempfile::tempdir().unwrap();
    write(dir.path(), "scale.json", &mixed_mode_set());
    let (sets, side) = TokenGraph::load_spec_mode_sets_with_identity(dir.path()).unwrap();
    assert_eq!(sets[0].modes, vec!["desktop", "mobile"]);
    assert_eq!(side.mode_set_uuid("scale"), Some(U_SET));
    assert_eq!(side.mode_uuid("scale", "mobile"), Some(U_MOBILE));
    assert_eq!(side.mode_uuid("scale", "desktop"), None);
    // The plain loader gives the same records.
    let plain = TokenGraph::load_spec_mode_sets(dir.path()).unwrap();
    assert_eq!(plain[0].modes, sets[0].modes);
}

#[test]
fn object_mode_without_a_name_is_an_error_not_a_skip() {
    let dir = tempfile::tempdir().unwrap();
    let bad = json!({
        "name": "scale",
        "modes": ["desktop", {"uuid": U_MOBILE}],
        "default": "desktop"
    });
    write(dir.path(), "scale.json", &bad);
    let err = TokenGraph::load_spec_mode_sets(dir.path())
        .unwrap_err()
        .to_string();
    assert!(err.contains("modes[1]"), "{err}");
    let err = TokenGraph::from_json_dir(dir.path())
        .unwrap_err()
        .to_string();
    assert!(err.contains("modes[1]"), "{err}");
    let err = design_data_core::identity::mode_names(&[json!(42)]).unwrap_err();
    assert!(err.contains("modes[0]"), "{err}");
}

#[test]
fn inline_mode_set_doc_in_the_token_tree_is_normalized() {
    let dir = tempfile::tempdir().unwrap();
    write(dir.path(), "scale.json", &mixed_mode_set());
    let g = TokenGraph::from_json_dir(dir.path()).unwrap();
    assert_eq!(g.mode_sets[0].modes, vec!["desktop", "mobile"]);
    assert_eq!(g.identity.mode_uuid("scale", "mobile"), Some(U_MOBILE));
}

#[test]
fn catalog_graph_records_mode_set_and_field_uuids() {
    let root = tempfile::tempdir().unwrap();
    let sets = tempfile::tempdir().unwrap();
    let fields = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "t.json",
        &json!({"x": {"value": "1", "name": {"property": "p"}}}),
    );
    write(sets.path(), "scale.json", &mixed_mode_set());
    write(
        fields.path(),
        "component.json",
        &json!({"name": "component", "uuid": U_MOBILE}),
    );
    let g = TokenGraph::from_json_dir_with_all_catalogs(
        root.path(),
        Some(sets.path()),
        None,
        Some(fields.path()),
    )
    .unwrap();
    assert_eq!(g.mode_sets[0].modes, vec!["desktop", "mobile"]);
    assert_eq!(g.identity.mode_set_uuid("scale"), Some(U_SET));
    assert_eq!(g.identity.field_uuid("component"), Some(U_MOBILE));
    assert_eq!(g.fields[0].name, "component");
}

#[test]
fn duplicate_mode_name_across_forms_is_spec_005() {
    use design_data_core::validate::relational::diagnostics_for_rule;
    let dir = tempfile::tempdir().unwrap();
    let dup = json!({
        "name": "scale",
        "modes": ["desktop", {"name": "desktop", "uuid": U_MOBILE}],
        "default": "desktop"
    });
    let g = load_one(dir.path(), &dup);
    let d = diagnostics_for_rule(&g, "SPEC-005");
    assert!(
        d.iter().any(|x| x.message.contains("more than once")),
        "{d:?}"
    );
    // The mixed form with distinct names is clean.
    let g = load_one(dir.path(), &mixed_mode_set());
    assert!(diagnostics_for_rule(&g, "SPEC-005").is_empty());
}

fn load_one(dir: &Path, doc: &Value) -> TokenGraph {
    write(dir, "s.json", doc);
    let mut g = TokenGraph::default();
    g = g.with_mode_sets(TokenGraph::load_spec_mode_sets(dir).unwrap());
    g
}

#[test]
fn primer_modes_are_the_names_for_object_items() {
    let dir = tempfile::tempdir().unwrap();
    let g = load_one(dir.path(), &mixed_mode_set());
    let p = design_data_core::primer::build(&g, json!({}));
    let v = serde_json::to_value(&p).unwrap();
    let sets = v["mode_sets"]
        .as_array()
        .or(v["modeSets"].as_array())
        .expect("primer lists mode sets");
    assert_eq!(sets[0]["modes"], json!(["desktop", "mobile"]));
}

fn write_authoring_files() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let tokens = dir.path().join("tokens");
    std::fs::create_dir_all(&tokens).unwrap();
    let ms = write(dir.path(), "scale.json", &mixed_mode_set());
    (dir, ms, tokens)
}

#[test]
fn add_mode_keeps_object_modes_and_set_uuid() {
    let (_d, ms, tokens) = write_authoring_files();
    let _ = tokens;
    add_mode(AddModeInput {
        mode_set_file: ms.clone(),
        mode: "tv".into(),
        make_default: false,
    })
    .unwrap();
    let after = read(&ms);
    assert_eq!(after["uuid"], U_SET);
    assert_eq!(after["modes"][0], "desktop");
    assert_eq!(
        after["modes"][1],
        json!({"name": "mobile", "uuid": U_MOBILE, "note": "kept"})
    );
    assert_eq!(after["modes"][2], "tv");
}

#[test]
fn rename_mode_keeps_the_uuid_and_object_form() {
    let (_d, ms, tokens) = write_authoring_files();
    rename_mode(RenameModeInput {
        mode_set_file: ms.clone(),
        tokens_root: tokens,
        old: "mobile".into(),
        new: "handset".into(),
    })
    .unwrap();
    let after = read(&ms);
    assert_eq!(
        after["modes"][1],
        json!({"name": "handset", "uuid": U_MOBILE, "note": "kept"})
    );
    assert_eq!(after["modes"][0], "desktop");
}

#[test]
fn remove_mode_keeps_the_other_object_modes() {
    let (_d, ms, tokens) = write_authoring_files();
    add_mode(AddModeInput {
        mode_set_file: ms.clone(),
        mode: "tv".into(),
        make_default: false,
    })
    .unwrap();
    remove_mode(RemoveModeInput {
        mode_set_file: ms.clone(),
        tokens_root: tokens,
        mode: "desktop".into(),
    })
    .unwrap_err(); // default cannot be removed; the file is untouched
    let after = read(&ms);
    assert_eq!(after["modes"][1]["uuid"], U_MOBILE);
}

#[test]
fn remove_mode_of_a_string_mode_leaves_object_modes_as_objects() {
    let (_d, ms, tokens) = write_authoring_files();
    add_mode(AddModeInput {
        mode_set_file: ms.clone(),
        mode: "tv".into(),
        make_default: false,
    })
    .unwrap();
    remove_mode(RemoveModeInput {
        mode_set_file: ms.clone(),
        tokens_root: tokens,
        mode: "tv".into(),
    })
    .unwrap();
    let after = read(&ms);
    assert_eq!(after["modes"][1]["uuid"], U_MOBILE);
    assert_eq!(after["modes"].as_array().unwrap().len(), 2);
}
