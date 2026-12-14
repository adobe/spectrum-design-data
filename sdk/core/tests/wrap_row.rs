// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The conformance recipe `valid/wrap-direction` (a root with `direction: wrap`, width 50,
//! `gap` 4, children 20, 30 and 16 wide) renders on two lines, the second filled exactly, and its SVG matches the golden
//! `tests/fixtures/wrap-row/wrap-direction.svg`. Regenerate after an intended change with
//! `VISUAL_PARITY_UPDATE=1 cargo test -p design-data-core --test wrap_row`.

use std::path::PathBuf;

use design_data_core::graph::TokenGraph;
use design_data_core::visual::{build_scene, scene_to_svg, RenderRequest};
use serde_json::Value;

fn recipe() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data-spec/conformance/valid/wrap-direction/dataset.json");
    let dataset: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    dataset["visuals"][0].clone()
}

#[test]
fn the_conformance_recipe_wraps_and_matches_its_golden() {
    let req = RenderRequest {
        component: "tag-row".into(),
        size: "m".into(),
        ..Default::default()
    };
    let s = build_scene(&TokenGraph::default(), &recipe(), &req).expect("scene");
    assert!(s.diagnostics.is_empty(), "{:?}", s.diagnostics);
    let at = |id: &str| {
        let n = s.nodes.iter().find(|n| n.part == id).unwrap();
        (n.x - s.nodes[0].x, n.y - s.nodes[0].y)
    };
    // 20 + 4 + 30 = 54 passes the width 50, so `b` starts line 2; `c` then fits exactly
    // (30 + 4 + 16 = 50).
    assert_eq!(
        (at("a"), at("b"), at("c")),
        ((0.0, 0.0), (0.0, 14.0), (34.0, 14.0))
    );
    assert_eq!((s.nodes[0].w, s.nodes[0].h), (50.0, 24.0));

    let svg = scene_to_svg(&s);
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/wrap-row/wrap-direction.svg");
    if std::env::var("VISUAL_PARITY_UPDATE").is_ok_and(|v| v == "1") {
        std::fs::write(&path, &svg).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("golden; run with VISUAL_PARITY_UPDATE=1");
    assert_eq!(svg, want);
}
