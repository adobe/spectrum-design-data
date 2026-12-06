// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

//! `sizeMapByComponent` is for a `slot` part: the recipe schema rejects it on a `component`
//! part and accepts it on a `slot` part.

use std::path::Path;

use design_data_core::schema::SchemaRegistry;
use serde_json::{json, Value};

fn errors(kind: &str, extra: Value) -> Vec<String> {
    let mut part = json!({ "kind": kind, "sizeMap": { "m": "m" } });
    part["sizeMapByComponent"] = extra;
    let recipe = json!({
        "component": "x", "root": "r", "sizeScale": { "m": 1 },
        "parts": { "r": { "kind": "box", "children": ["a"] }, "a": part }
    });
    let schema = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data-spec/schemas/component-visual.schema.json");
    SchemaRegistry::validate_value_against_schema_file(&recipe, &schema).expect("schema loads")
}

#[test]
fn a_component_part_may_not_carry_size_map_by_component() {
    let e = errors("component", json!({ "chip": { "m": "m" } }));
    assert!(
        !e.is_empty(),
        "a component part with the key must be rejected"
    );
}

#[test]
fn a_slot_part_may_carry_size_map_by_component() {
    let e = errors("slot", json!({ "chip": { "m": "m" } }));
    assert!(e.is_empty(), "{e:?}");
}

fn selector_errors(sel: Value) -> Vec<String> {
    let recipe = json!({
        "component": "x", "root": "r", "sizeScale": { "m": 1 },
        "parts": { "r": { "kind": "box", "props": { "fill": { "relationship": sel } } } }
    });
    let schema = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data-spec/schemas/component-visual.schema.json");
    SchemaRegistry::validate_value_against_schema_file(&recipe, &schema).expect("schema loads")
}

#[test]
fn a_selector_attribute_may_be_null_and_no_other_key_may() {
    let ok = selector_errors(json!({ "property": "color", "attribute": null, "part": "box" }));
    assert!(ok.is_empty(), "{ok:?}");
    let named =
        selector_errors(json!({ "property": "color", "attribute": "border", "part": "box" }));
    assert!(named.is_empty(), "{named:?}");
    for bad in [
        json!({ "property": "color", "part": null }),
        json!({ "property": "color", "attribute": null }),
        json!({ "property": "color", "attribute": null, "context": "Fill" }),
        json!({ "property": "color", "attribute": "", "part": "box" }),
    ] {
        assert!(!selector_errors(bad.clone()).is_empty(), "{bad}");
    }
}

#[test]
fn with_icon_is_true_or_a_kebab_case_name() {
    let errs = |icon: Value| {
        let part =
            json!({ "kind": "component", "sizeMap": { "m": "m" }, "with": { "icon": icon } });
        let recipe = json!({
            "component": "x", "root": "r", "sizeScale": { "m": 1 },
            "parts": { "r": { "kind": "box", "children": ["a"] }, "a": part }
        });
        let schema = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data-spec/schemas/component-visual.schema.json");
        SchemaRegistry::validate_value_against_schema_file(&recipe, &schema).expect("schema loads")
    };
    for ok in [
        json!(true),
        json!("chevron"),
        json!("chevron-left"),
        json!("a1-b2"),
    ] {
        assert!(errs(ok.clone()).is_empty(), "{ok}");
    }
    for bad in [
        json!(""),
        json!("A"),
        json!("a b"),
        json!("a/b"),
        json!("ui:chevron"),
        json!("a--b"),
        json!("-a"),
        json!("a-"),
        json!(1),
        json!(false),
    ] {
        assert!(!errs(bad.clone()).is_empty(), "{bad}");
    }
}

#[test]
fn with_icon_rotation_is_a_quarter_turn() {
    let errs = |rotation: Value| {
        let part = json!({ "kind": "component", "sizeMap": { "m": "m" },
            "with": { "icon": true, "iconRotation": rotation } });
        let recipe = json!({
            "component": "x", "root": "r", "sizeScale": { "m": 1 },
            "parts": { "r": { "kind": "box", "children": ["a"] }, "a": part }
        });
        let schema = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data-spec/schemas/component-visual.schema.json");
        SchemaRegistry::validate_value_against_schema_file(&recipe, &schema).expect("schema loads")
    };
    for ok in [0, 90, 180, 270] {
        assert!(errs(json!(ok)).is_empty(), "{ok}");
    }
    for bad in [
        json!(45),
        json!(-90),
        json!(360),
        json!("90"),
        json!(true),
        json!(90.5),
        json!(null),
        json!({ "option": "x" }),
    ] {
        assert!(!errs(bad.clone()).is_empty(), "{bad}");
    }
}
