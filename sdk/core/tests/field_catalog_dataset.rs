// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The dataset-first field catalog: every site that reads it must see a dataset's own field
//! (`zzrole`, `zzcount`), which the embedded copy lacks. Each `non_embedded_*` test fails if its
//! site group goes back to reading the embedded catalog.

use design_data_core::authoring::draft::{build_name_object, NameFieldDto};
use design_data_core::graph::TokenGraph;
use design_data_core::registry::{FieldCatalog, RegistryData};
use design_data_core::validate::relational::diagnostics_for_rule;
use design_data_core::{naming, primer, query, specificity, token_tier};
use serde_json::json;
use std::path::{Path, PathBuf};

fn repo_fields() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/fields")
}

fn write_field(fields: &Path, file: &str, v: serde_json::Value) {
    std::fs::write(fields.join(file), serde_json::to_string(&v).unwrap()).unwrap();
}

/// A temp dataset: the repo's `fields/` plus `zzrole` (semantic, primitive-only) and `zzcount`
/// (integer), and one token using both.
fn temp_dataset(token_tier: Option<&str>) -> tempfile::TempDir {
    let tmp = tempfile::tempdir().unwrap();
    let fields = tmp.path().join("fields");
    std::fs::create_dir_all(&fields).unwrap();
    std::fs::create_dir_all(tmp.path().join("tokens")).unwrap();
    for e in std::fs::read_dir(repo_fields()).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), fields.join(e.file_name())).unwrap();
    }
    write_field(
        &fields,
        "zzrole.json",
        json!({"name": "zzrole", "validation": "none", "serialization": {"position": 50},
               "impliesTokenTier": "semantic", "allowedTokenTiers": ["primitive"]}),
    );
    write_field(
        &fields,
        "zzcount.json",
        json!({"name": "zzcount", "validation": "none", "serialization": {"position": 51},
               "valueType": "integer", "impliesTokenTier": "none"}),
    );
    let mut token = json!({"uuid": "11111111-1111-4111-8111-111111111111",
        "name": {"property": "gap", "zzrole": "hero"}, "value": "1px"});
    if let Some(t) = token_tier {
        token["tokenTier"] = json!(t);
    }
    std::fs::write(
        tmp.path().join("tokens/t.json"),
        serde_json::to_string(&json!([token])).unwrap(),
    )
    .unwrap();
    tmp
}

fn load(tmp: &Path) -> TokenGraph {
    TokenGraph::from_json_dir(&tmp.join("tokens")).unwrap()
}

fn only(g: &TokenGraph) -> &design_data_core::graph::TokenRecord {
    g.tokens.values().next().unwrap()
}

#[test]
fn repo_fields_load_identically_to_embedded_with_no_warnings() {
    let (loaded, warnings) = FieldCatalog::from_dataset_dir(&repo_fields());
    assert!(warnings.is_empty(), "{warnings:?}");
    assert!(&loaded == FieldCatalog::embedded());
}

#[test]
fn dataset_without_a_fields_folder_keeps_the_embedded_catalog_silently() {
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("tokens")).unwrap();
    let (reg, warnings) = RegistryData::for_dataset(tmp.path());
    assert!(warnings.is_empty());
    assert!(reg.fields() == FieldCatalog::embedded());
}

#[test]
fn missing_field_falls_back_to_embedded_with_one_warning() {
    let tmp = temp_dataset(None);
    let fields = tmp.path().join("fields");
    std::fs::remove_file(fields.join("size.json")).unwrap();
    let (cat, warnings) = FieldCatalog::from_dataset_dir(&fields);
    assert_eq!(warnings.len(), 1, "{warnings:?}");
    assert!(warnings[0].contains("`size`"), "{warnings:?}");
    assert!(cat.get("size").is_some() && cat.get("zzrole").is_some());
}

#[test]
fn bad_field_file_is_skipped_and_its_embedded_field_used() {
    let tmp = temp_dataset(None);
    let fields = tmp.path().join("fields");
    std::fs::write(fields.join("shape.json"), "{ not json").unwrap();
    let (cat, warnings) = FieldCatalog::from_dataset_dir(&fields);
    assert!(
        warnings.iter().any(|w| w.contains("shape.json")),
        "{warnings:?}"
    );
    assert!(
        warnings.iter().any(|w| w.contains("field `shape`")),
        "{warnings:?}"
    );
    assert!(cat.get("shape").is_some());
}

#[test]
fn load_warnings_reach_the_graph() {
    let tmp = temp_dataset(None);
    std::fs::remove_file(tmp.path().join("fields/size.json")).unwrap();
    let g = load(tmp.path());
    assert!(g
        .registry_warnings
        .iter()
        .any(|w| w.contains("field `size`")));
}

#[test]
fn duplicate_position_uses_the_embedded_catalog() {
    let tmp = temp_dataset(None);
    write_field(
        &tmp.path().join("fields"),
        "zzcount.json",
        json!({"name": "zzcount", "serialization": {"position": 50}, "impliesTokenTier": "none"}),
    );
    let (cat, warnings) = FieldCatalog::from_dataset_dir(&tmp.path().join("fields"));
    assert_eq!(warnings.len(), 1, "{warnings:?}");
    assert!(&cat == FieldCatalog::embedded());
}

#[test]
fn non_embedded_tier_and_query_sites() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    assert!(FieldCatalog::embedded().get("zzrole").is_none());
    assert_eq!(
        token_tier::effective(g.registry().fields(), only(&g)),
        "semantic"
    );
    let hits = query::filter(&g, &query::parse("tier=semantic").unwrap());
    assert_eq!(hits.len(), 1);
    let by_tier = query::build_index(&g, "tier");
    assert_eq!(by_tier.keys().collect::<Vec<_>>(), ["semantic"]);
}

#[test]
fn non_embedded_specificity_site() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    let s = specificity::specificity(g.registry().fields(), only(&g));
    assert!(s.purpose_fields.iter().any(|f| f == "zzrole"), "{s:?}");
    let embedded = specificity::specificity(FieldCatalog::embedded(), only(&g));
    assert!(embedded.purpose_fields.is_empty());
}

#[test]
fn non_embedded_spec102_and_spec103_sites() {
    let tmp = temp_dataset(Some("component"));
    let g = load(tmp.path());
    let d102 = diagnostics_for_rule(&g, "SPEC-102");
    assert_eq!(d102.len(), 1, "{d102:?}");
    assert!(d102[0].message.contains("zzrole"));
    let d103 = diagnostics_for_rule(&g, "SPEC-103");
    assert_eq!(d103.len(), 1, "{d103:?}");
    assert!(d103[0].message.contains("'semantic'"), "{d103:?}");
}

#[test]
fn non_embedded_naming_sites() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    let name = &only(&g).raw["name"];
    let from_dataset = naming::format_structured_name_in(g.registry(), name).unwrap();
    assert!(from_dataset.contains("hero"), "{from_dataset}");
    assert!(!naming::format_structured_name(name)
        .unwrap()
        .contains("hero"));
    let legacy = naming::extract_legacy_key_in(g.registry(), name).unwrap();
    assert!(legacy.contains("hero"), "{legacy}");
    assert!(!naming::extract_legacy_key(name).unwrap().contains("hero"));
}

#[test]
fn non_embedded_space_between_legacy_key() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    let name =
        json!({"property": "space-between", "from": "bottom", "to": "handle", "zzrole": "hero"});
    let key = naming::extract_legacy_key_in(g.registry(), &name).unwrap();
    assert!(key.contains("hero"), "{key}");
    assert!(!naming::extract_legacy_key(&name).unwrap().contains("hero"));
}

#[test]
fn non_embedded_authoring_site() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    let fields = [
        NameFieldDto {
            key: "zzcount".into(),
            value: "7".into(),
        },
        NameFieldDto {
            key: "zzrole".into(),
            value: "hero".into(),
        },
    ];
    let name = build_name_object(g.registry().fields(), "gap", &fields);
    assert_eq!(name["zzcount"], json!(7));
    let embedded = build_name_object(FieldCatalog::embedded(), "gap", &fields);
    assert_eq!(embedded["zzcount"], json!("7"));
}

#[test]
fn non_embedded_primer_site() {
    let tmp = temp_dataset(None);
    let mut g = load(tmp.path());
    g.fields.push(design_data_core::graph::FieldRecord {
        name: "zzrole".into(),
        required: false,
        description: None,
    });
    let p = primer::build(&g, json!({}));
    let f = p
        .taxonomy_fields
        .iter()
        .find(|f| f.name == "zzrole")
        .unwrap();
    assert_eq!(f.implies_token_tier.as_deref(), Some("semantic"));
}

#[test]
fn non_embedded_facet_counts_site() {
    let tmp = temp_dataset(None);
    let g = load(tmp.path());
    let idx = query::TokenIndex::build(&g);
    let all = query::parse("").unwrap();
    assert_eq!(
        query::facet_counts(&g, &idx, &all, "tier"),
        vec![("semantic".to_string(), 1)]
    );
}

#[test]
fn non_embedded_refinements_site() {
    let tmp = temp_dataset(None);
    let tokens = tmp.path().join("tokens");
    std::fs::write(
        tokens.join("t.json"),
        serde_json::to_string(&json!([
            {"uuid": "11111111-1111-4111-8111-111111111111",
             "name": {"property": "gap"}, "value": "1px"},
            {"uuid": "22222222-2222-4222-8222-222222222222",
             "name": {"property": "gap", "zzrole": "hero"}, "value": "1px"}
        ]))
        .unwrap(),
    )
    .unwrap();
    let g = load(tmp.path());
    let base = g
        .tokens
        .values()
        .find(|r| r.raw["name"].get("zzrole").is_none())
        .unwrap();
    let r = specificity::refinements(&g, base, 10);
    assert_eq!(r.narrower_total, 1, "{r:?}");
    assert!(r.narrower[0].fields.contains_key("zzrole"));
    let wide = g
        .tokens
        .values()
        .find(|r| r.raw["name"].get("zzrole").is_some())
        .unwrap();
    let r = specificity::refinements(&g, wide, 10);
    assert_eq!(r.broader_total, 1, "{r:?}");
    assert!(r.specificity.purpose_fields.iter().any(|f| f == "zzrole"));
}
