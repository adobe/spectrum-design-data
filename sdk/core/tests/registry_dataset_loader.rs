// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The dataset-first registry loader: per-registry fallback to the embedded copy.

use design_data_core::graph::TokenGraph;
use design_data_core::registry::RegistryData;
use design_data_core::validate::relational::diagnostics_for_rule;
use std::path::{Path, PathBuf};

fn repo_registry() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/registry")
}

/// A temp dataset: `registry/` copied from the repo, plus an empty `tokens/`.
fn temp_dataset() -> tempfile::TempDir {
    let tmp = tempfile::tempdir().unwrap();
    let reg = tmp.path().join("registry");
    std::fs::create_dir_all(&reg).unwrap();
    std::fs::create_dir_all(tmp.path().join("tokens")).unwrap();
    for e in std::fs::read_dir(repo_registry()).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), reg.join(e.file_name())).unwrap();
    }
    tmp
}

fn add_size(reg: &Path, id: &str) {
    let p = reg.join("sizes.json");
    let mut v: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
    v["values"]
        .as_array_mut()
        .unwrap()
        .push(serde_json::json!({ "id": id }));
    std::fs::write(&p, serde_json::to_string(&v).unwrap()).unwrap();
}

#[test]
fn repo_dataset_loads_identically_to_embedded_with_no_warnings() {
    let (loaded, warnings) = RegistryData::from_dataset_dir(&repo_registry());
    assert!(warnings.is_empty(), "{warnings:?}");
    assert!(loaded.golden_dump() == RegistryData::embedded().golden_dump());
    let fixture =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/registry_golden.txt");
    assert!(loaded.golden_dump() == std::fs::read_to_string(fixture).unwrap());
}

#[test]
fn missing_file_falls_back_for_that_registry_only_with_one_warning() {
    let tmp = temp_dataset();
    let reg = tmp.path().join("registry");
    add_size(&reg, "zz-new");
    std::fs::remove_file(reg.join("states.json")).unwrap();
    let (loaded, warnings) = RegistryData::from_dataset_dir(&reg);
    assert_eq!(warnings.len(), 1, "{warnings:?}");
    assert!(warnings[0].contains("`states`"));
    assert!(loaded.for_field("size").unwrap().contains("zz-new"));
    assert!(loaded.for_field("state").unwrap().contains("hover"));
}

#[test]
fn unparseable_file_falls_back_with_one_warning() {
    let tmp = temp_dataset();
    let reg = tmp.path().join("registry");
    std::fs::write(reg.join("roles.json"), "{ not json").unwrap();
    std::fs::write(reg.join("shapes.json"), r#"{"values": [{"no": "id"}]}"#).unwrap();
    let (loaded, warnings) = RegistryData::from_dataset_dir(&reg);
    assert_eq!(warnings.len(), 2, "{warnings:?}");
    assert!(warnings.iter().any(|w| w.contains("`roles`")));
    assert!(warnings.iter().any(|w| w.contains("`shapes`")));
    assert!(loaded.golden_dump() == RegistryData::embedded().golden_dump());
}

#[test]
fn unknown_extra_file_is_ignored() {
    let tmp = temp_dataset();
    let reg = tmp.path().join("registry");
    std::fs::write(reg.join("not-a-registry.json"), "{ not json").unwrap();
    let (loaded, warnings) = RegistryData::from_dataset_dir(&reg);
    assert!(warnings.is_empty(), "{warnings:?}");
    assert!(loaded.golden_dump() == RegistryData::embedded().golden_dump());
}

fn graph_with_size_token(tmp: &Path) -> TokenGraph {
    std::fs::write(
        tmp.join("tokens/t.json"),
        r#"[{"uuid":"11111111-1111-4111-8111-111111111111","name":{"property":"width","size":"zz-new"},"value":"1px"}]"#,
    )
    .unwrap();
    TokenGraph::from_json_dir(&tmp.join("tokens")).unwrap()
}

fn spec009_size_hits(g: &TokenGraph) -> usize {
    diagnostics_for_rule(g, "SPEC-009")
        .iter()
        .filter(|d| d.message.contains("zz-new"))
        .count()
}

#[test]
fn dataset_added_term_is_seen_by_a_rule_through_the_loaded_graph() {
    let tmp = temp_dataset();
    assert_eq!(spec009_size_hits(&graph_with_size_token(tmp.path())), 1);
    add_size(&tmp.path().join("registry"), "zz-new");
    let g = graph_with_size_token(tmp.path());
    assert!(g.registry().for_field("size").unwrap().contains("zz-new"));
    assert!(g.registry_warnings.is_empty());
    assert_eq!(spec009_size_hits(&g), 0);
}

#[test]
fn graph_without_a_registry_folder_keeps_the_embedded_vocabulary() {
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("tokens")).unwrap();
    let g = graph_with_size_token(tmp.path());
    assert!(g.registry_warnings.is_empty());
    assert!(!g.registry().for_field("size").unwrap().contains("zz-new"));
}
