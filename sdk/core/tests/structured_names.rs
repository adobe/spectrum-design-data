// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Collision guarantee for `naming::format_structured_name`: no two LIVE tokens
//! (`lifecycle.deprecatedIn` absent) format to the same string within the same mode
//! context (color scheme, scale, contrast), across every `*.tokens.json` file.
//!
//! Deprecated records are a frozen archive and are excluded from identity checks. Six of
//! them are known twins of a live token (same structured name, told apart only by a
//! pinned `legacyKey`); `deprecated_twins_are_the_known_six` pins that list so a new one
//! cannot appear unnoticed.

use std::collections::BTreeMap;
use std::path::PathBuf;

use design_data_core::naming::format_structured_name;
use serde_json::{json, Value};

fn tokens_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/tokens")
}

fn dataset_names() -> Vec<(String, Value)> {
    dataset(false)
}

fn dataset(deprecated: bool) -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(tokens_dir()).unwrap() {
        let path = entry.unwrap().path();
        if !path.to_string_lossy().ends_with(".tokens.json") {
            continue;
        }
        let tokens: Vec<Value> =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        for t in tokens {
            if t["lifecycle"]["deprecatedIn"].is_string() != deprecated {
                continue;
            }
            let id = format!(
                "{}:{}",
                path.file_name().unwrap().to_string_lossy(),
                t["uuid"].as_str().unwrap_or("?")
            );
            out.push((id, t["name"].clone()));
        }
    }
    assert!(
        out.len() > if deprecated { 100 } else { 2000 },
        "dataset looks empty: {}",
        out.len()
    );
    out
}

fn context(name: &Value) -> String {
    ["colorScheme", "scale", "contrast"]
        .iter()
        .map(|k| name[*k].as_str().unwrap_or("-"))
        .collect::<Vec<_>>()
        .join("/")
}

fn selectors(name: &Value) -> String {
    ["colorScheme", "scale", "contrast"]
        .iter()
        .filter(|k| name.get(**k).is_some())
        .copied()
        .collect::<Vec<_>>()
        .join("+")
}

fn collisions(names: &[(String, Value)]) -> Vec<(String, Vec<String>)> {
    let mut seen: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (id, name) in names {
        let formatted = format_structured_name(name).unwrap_or_else(|| panic!("{id}: no name"));
        seen.entry(format!("{} [{}]", formatted, context(name)))
            .or_default()
            .push(id.clone());
    }
    let mut out: Vec<(String, Vec<String>)> = seen
        .iter()
        .filter(|(_, ids)| ids.len() > 1)
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    // A sheet lists a token by its name alone: the same name under different selector
    // sets (a scale-less token beside a per-scale one) is also a collision.
    let mut by_name: BTreeMap<String, BTreeMap<String, Vec<String>>> = BTreeMap::new();
    for (id, name) in names {
        let formatted = format_structured_name(name).unwrap();
        by_name
            .entry(formatted)
            .or_default()
            .entry(selectors(name))
            .or_default()
            .push(id.clone());
    }
    for (formatted, sets) in by_name.into_iter().filter(|(_, s)| s.len() > 1) {
        out.push((
            format!(
                "{formatted} (mixed selector sets {:?})",
                sets.keys().collect::<Vec<_>>()
            ),
            sets.into_values().flatten().collect(),
        ));
    }
    out
}

#[test]
fn no_two_live_tokens_share_a_structured_name() {
    let dup = collisions(&dataset_names());
    assert!(
        dup.is_empty(),
        "structured-name collisions among live tokens: {dup:#?}"
    );
}

#[test]
fn deprecated_twins_are_the_known_six() {
    let live = dataset_names();
    let mut twins: Vec<String> = dataset(true)
        .iter()
        .filter_map(|(_, n)| {
            let f = format_structured_name(n)?;
            let key = format!("{f} [{}]", context(n));
            live.iter()
                .any(|(_, ln)| {
                    format_structured_name(ln).map(|x| format!("{x} [{}]", context(ln)))
                        == Some(key.clone())
                })
                .then_some(f)
        })
        .collect();
    twins.sort();
    assert_eq!(
        twins,
        [
            "banner-gap-horizontal",
            "banner-gap-vertical",
            "banner-padding-horizontal",
            "banner-padding-vertical",
            "focus-indicator-gap",
            "list-gap-regular",
        ]
    );
}

#[test]
fn collision_check_detects_a_duplicate() {
    let mut names = dataset_names();
    let (_, name) = names[0].clone();
    names.push(("copy".into(), name));
    assert_eq!(collisions(&names).len(), 1);
}

#[test]
fn collision_check_detects_mixed_selector_sets() {
    let plain = json!({"property": "line-height-100"});
    let scaled = json!({"property": "line-height-100", "scale": "desktop"});
    let names = vec![("a".to_string(), plain), ("b".to_string(), scaled)];
    assert_eq!(collisions(&names).len(), 1);
}

#[test]
fn mode_context_distinguishes_otherwise_equal_names() {
    let a = json!({"property": "font-size-100", "scale": "desktop"});
    let b = json!({"property": "font-size-100", "scale": "mobile"});
    assert_eq!(format_structured_name(&a), format_structured_name(&b));
    assert_ne!(context(&a), context(&b));
}

#[test]
fn formats_every_field_in_catalog_order() {
    let n = json!({
        "property": "space-between", "component": "accordion", "from": "bottom",
        "to": "handle", "size": "xl", "state": ["hover"], "legacyKey": "pinned"
    });
    assert_eq!(
        format_structured_name(&n).unwrap(),
        "accordion-space-between-extra-large-hover-bottom-handle"
    );
    let c = json!({"property": "color", "colorFamily": "blue", "scaleIndex": 100});
    assert_eq!(format_structured_name(&c).unwrap(), "color-blue-100");
    let f = json!({"property": "font-size-100", "scaleIndex": 100, "legacyKey": "font-size-100"});
    assert_eq!(format_structured_name(&f).unwrap(), "font-size-100");
    let l = json!({"property": "line-height", "referenceScaleIndex": 100});
    assert_eq!(
        format_structured_name(&l).unwrap(),
        "line-height-reference-100"
    );
    assert_eq!(format_structured_name(&json!({"scale": "mobile"})), None);
}
