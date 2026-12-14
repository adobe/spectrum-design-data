// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

use std::path::PathBuf;

use design_data_site::{behavior_files, BehaviorSource};
use serde_json::Value;

fn files(key_platform: Option<&str>, names: &[&str]) -> Vec<(String, Value)> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let behaviors = root.join("packages/design-data/behaviors");
    let suites = root.join("packages/design-data-spec/conformance/behavior");
    let wanted: Vec<_> = names
        .iter()
        .map(|n| (n.to_string(), n.to_string()))
        .collect();
    let src = BehaviorSource {
        behaviors: &behaviors,
        suites: &suites,
        key_platform,
    };
    behavior_files(&src, &wanted)
        .unwrap()
        .into_iter()
        .map(|(f, b)| {
            let v = if f.ends_with(".svg") {
                Value::String(b)
            } else {
                serde_json::from_str(&b).unwrap()
            };
            (f, v)
        })
        .collect()
}

#[test]
fn checkbox_vectors_carry_the_trace_and_the_registry_state_names() {
    let out = files(Some("web"), &["checkbox", "no-such-component"]);
    let (name, doc) = &out[0];
    assert!(
        out.iter().all(|(n, _)| !n.contains("no-such-component")),
        "a component with no contract gets no file"
    );
    assert_eq!(name, "behavior/checkbox.json");
    assert_eq!(doc["stateNames"]["focusVisible"], "keyboard-focus");
    assert_eq!(doc["stateNames"]["hovered"], "hover");
    assert_eq!(doc["stateNames"]["pressed"], "down");
    let v = doc["vectors"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["name"] == "activate turns it on")
        .unwrap();
    assert_eq!(v["status"], "pass");
    assert_eq!(v["steps"][0]["facets"]["checked"], "checked");
    assert_eq!(v["steps"][0]["expect"][0]["facets"]["checked"], "checked");
    assert_eq!(v["steps"][0]["aria"]["box"]["aria-checked"], "true");
}

#[test]
fn key_vectors_only_with_a_key_platform() {
    let has_keys = |d: &Value| {
        d["vectors"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["platform"] == "web")
    };
    assert!(has_keys(&files(Some("web"), &["checkbox"])[0].1));
    assert!(!has_keys(&files(None, &["checkbox"])[0].1));
}

#[test]
fn needs_is_written_only_when_the_vector_has_it() {
    let doc = &files(Some("web"), &["checkbox"])[0].1;
    for v in doc["vectors"].as_array().unwrap() {
        assert!(
            v.get("needs").is_none_or(|n| !n.is_null()),
            "{}: `needs` must be absent, not null",
            v["name"]
        );
    }
    assert!(doc["vectors"][0].get("needs").is_none());
}

#[test]
fn the_runner_inputs_are_written_once_and_per_component() {
    let out = files(
        Some("web"),
        &["checkbox", "radio-group", "tabs", "accordion"],
    );
    let by = |n: &str| &out.iter().find(|(f, _)| f == n).unwrap().1;
    let checkbox = by("behavior/checkbox.json");
    assert_eq!(checkbox["keyPlatform"], "web");
    assert_eq!(checkbox["runner"]["contract"]["component"], "checkbox");
    assert!(checkbox["runner"]["start"].is_object());
    // Flags a pattern publishes are named even when no vector's trace shows them (an
    // accordion's vectors only record its items).
    assert_eq!(
        by("behavior/accordion.json")["stateNames"]["hovered"],
        "hover"
    );
    let group = by("behavior/radio-group.json");
    assert_eq!(group["runner"]["items"][0]["component"], "radio-button");
    assert!(by("behavior/patterns.json")
        .as_array()
        .unwrap()
        .iter()
        .any(|p| p["pattern"] == "toggle"));
    // A collection starts with items: an inline `item` needs no contract file.
    assert!(group["runner"]["start"]["items"].is_array());
    assert!(by("behavior/tabs.json")["runner"]["start"]["items"].is_array());
    assert_eq!(by("behavior/bindings.json")["platform"], "web");
    let none = files(None, &["checkbox"]);
    assert!(none.iter().all(|(f, _)| f != "behavior/bindings.json"));
    assert!(none[0].1.get("keyPlatform").is_none());
}

#[test]
fn each_contract_gets_its_state_graph_at_the_playground_limits() {
    let out = files(Some("web"), &["checkbox", "radio-group"]);
    let get = |name: &str| out.iter().find(|(n, _)| n == name).map(|(_, v)| v);
    let graph = get("behavior/checkbox.graph.json").expect("checkbox graph json");
    let ids: Vec<&str> = graph["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["id"].as_str().unwrap())
        .collect();
    assert!(ids.contains(&"unchecked") && ids.contains(&"checked"));
    assert!(!graph["edges"].as_array().unwrap().is_empty());
    let svg = get("behavior/checkbox.graph.svg")
        .unwrap()
        .as_str()
        .unwrap();
    assert!(svg.starts_with("<svg") && svg.contains("data-node=\"unchecked\""));
    assert!(get("behavior/radio-group.graph.json").is_some());
    assert!(get("behavior/radio-group.graph.svg").is_some());
}

fn copy_dir(from: &std::path::Path, to: &std::path::Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        if e.file_type().unwrap().is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).unwrap();
        }
    }
}

/// The behavior pages run the vectors with the capabilities of the dataset registry next to
/// `behaviors/`: a dataset that lists no `keyboard` capability makes the keyboard vectors not apply.
#[test]
fn vectors_follow_the_dataset_registry_capabilities() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let data = std::env::temp_dir().join(format!("sdd-site-caps-{}", std::process::id()));
    copy_dir(
        &root.join("packages/design-data/behaviors"),
        &data.join("behaviors"),
    );
    copy_dir(
        &root.join("packages/design-data/registry"),
        &data.join("registry"),
    );
    let caps = data.join("registry/capabilities.json");
    let mut v: Value = serde_json::from_str(&std::fs::read_to_string(&caps).unwrap()).unwrap();
    v["values"]
        .as_array_mut()
        .unwrap()
        .retain(|c| c["id"] != "keyboard");
    std::fs::write(&caps, serde_json::to_string(&v).unwrap()).unwrap();
    let suites = root.join("packages/design-data-spec/conformance/behavior");
    let statuses = |behaviors: &std::path::Path| -> String {
        let src = BehaviorSource {
            behaviors,
            suites: &suites,
            key_platform: None,
        };
        let out = behavior_files(&src, &[("checkbox".into(), "checkbox".into())]).unwrap();
        let doc: Value = serde_json::from_str(&out[0].1).unwrap();
        doc["vectors"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| format!("{}={}", v["name"], v["status"]))
            .collect::<Vec<_>>()
            .join(";")
    };
    let full = statuses(&root.join("packages/design-data/behaviors"));
    let reduced = statuses(&data.join("behaviors"));
    std::fs::remove_dir_all(&data).unwrap();
    assert_ne!(full, reduced);
}
