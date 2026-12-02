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
