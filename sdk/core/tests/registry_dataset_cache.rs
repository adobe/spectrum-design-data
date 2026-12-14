// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A graph served from the derived cache still carries the dataset's registry vocabulary.
//! One test only: it sets `DESIGN_DATA_CACHE_DIR`, which is process-wide.

#![cfg(feature = "cache")]

use design_data_core::graph::TokenGraph;

#[test]
fn cache_hit_carries_the_dataset_registry() {
    let tmp = tempfile::tempdir().unwrap();
    let cache = tempfile::tempdir().unwrap();
    std::env::set_var("DESIGN_DATA_CACHE_DIR", cache.path());
    let tokens = tmp.path().join("tokens");
    std::fs::create_dir_all(&tokens).unwrap();
    std::fs::write(
        tokens.join("t.json"),
        r#"[{"uuid":"11111111-1111-4111-8111-111111111111","name":{"property":"width","size":"zz-new"},"value":"1px"},{"uuid":"22222222-2222-4222-8222-222222222222","name":{"icon":"add","property":"size-100"},"value":"1px"}]"#,
    )
    .unwrap();
    let reg = tmp.path().join("registry");
    std::fs::create_dir_all(&reg).unwrap();
    let repo = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data/registry");
    for e in std::fs::read_dir(repo).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), reg.join(e.file_name())).unwrap();
    }
    let fields = tmp.path().join("fields");
    std::fs::create_dir_all(&fields).unwrap();
    let repo_fields = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data/fields");
    for e in std::fs::read_dir(repo_fields).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), fields.join(e.file_name())).unwrap();
    }
    // Miss: builds from JSON and writes the cache.
    let first = TokenGraph::open_cached(&tokens).unwrap();
    assert!(!first
        .registry()
        .for_field("size")
        .unwrap()
        .contains("zz-new"));
    assert!(first.resolve_alias_key("add-icon-size-100").is_some());
    // The cache key covers tokens, not registry/: the next load is a hit.
    let p = reg.join("sizes.json");
    let mut v: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
    v["values"]
        .as_array_mut()
        .unwrap()
        .push(serde_json::json!({"id": "zz-new"}));
    std::fs::write(&p, serde_json::to_string(&v).unwrap()).unwrap();
    let p = reg.join("icon-terms.json");
    let mut v: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
    for e in v["values"].as_array_mut().unwrap() {
        if e["id"] == "add" {
            e["tokenName"] = serde_json::json!("add-ZZ");
        }
    }
    std::fs::write(&p, serde_json::to_string(&v).unwrap()).unwrap();
    // Likewise for fields/: a field added after the cache was built is read on the hit.
    assert!(first.registry().fields().get("zzrole").is_none());
    std::fs::write(
        fields.join("zzrole.json"),
        r#"{"name":"zzrole","validation":"none","serialization":{"position":50},"impliesTokenTier":"semantic"}"#,
    )
    .unwrap();
    let hit = TokenGraph::open_cached(&tokens).unwrap();
    std::env::remove_var("DESIGN_DATA_CACHE_DIR");
    assert!(hit.registry().for_field("size").unwrap().contains("zz-new"));
    assert!(hit.registry().fields().get("zzrole").is_some());
    // The legacy-name index follows the dataset registry on a hit, as it does on a cold load.
    assert!(hit.resolve_alias_key("add-ZZ-size-100").is_some());
    assert!(hit.resolve_alias_key("add-icon-size-100").is_none());
}
