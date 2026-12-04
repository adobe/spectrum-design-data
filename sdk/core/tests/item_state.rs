// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Per-item interaction state: an entry of a collection's `items` option, or a slot fill, with a
//! `state` is drawn in that state while its siblings keep the default one. A keyboard-focus item
//! draws its own focus ring.

use std::path::PathBuf;

use design_data_core::graph::TokenGraph;
use design_data_core::visual::{build_scene, RenderRequest, Scene, SlotFill};
use serde_json::{json, Value};

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data")
}

fn draw(component: &str, items: Option<Value>, fills: Vec<SlotFill>) -> Scene {
    draw_in(component, items, fills, &[])
}

fn draw_in(component: &str, items: Option<Value>, fills: Vec<SlotFill>, states: &[&str]) -> Scene {
    let d = data_dir();
    let graph = TokenGraph::from_json_dir_with_catalogs(
        &d.join("tokens"),
        Some(&d.join("mode-sets")),
        Some(&d.join("components")),
    )
    .expect("graph")
    .with_relationships(
        TokenGraph::load_spec_relationships(&d.join("relationships")).expect("rels"),
    )
    .with_icons(TokenGraph::load_spec_icons(&d.join("icons")).expect("icons"))
    .with_visuals(TokenGraph::load_spec_visuals(&d.join("visuals")).expect("visuals"))
    .with_behaviors_dir(&d.join("behaviors"))
    .expect("behaviors");
    let recipe: Value = serde_json::from_str(
        &std::fs::read_to_string(d.join(format!("visuals/{component}.json"))).unwrap(),
    )
    .unwrap();
    let mut req = RenderRequest {
        component: component.into(),
        size: "m".into(),
        label: "Label".into(),
        states: states.iter().map(|s| s.to_string()).collect(),
        ..Default::default()
    };
    if let Some(items) = items {
        req.options.insert("items".into(), items);
    }
    if !fills.is_empty() {
        req.slots.insert("default".into(), fills);
    }
    build_scene(&graph, &recipe, &req).expect("scene")
}

fn rings(s: &Scene) -> Vec<&str> {
    s.nodes
        .iter()
        .filter(|n| n.part.ends_with("focus-indicator"))
        .map(|n| n.part.as_str())
        .collect()
}

fn same_except(a: &Scene, b: &Scene, prefix: &str) -> bool {
    let keep = |s: &Scene| {
        s.nodes
            .iter()
            .filter(|n| !n.part.starts_with(prefix))
            .map(|n| (n.part.clone(), n.fill.clone(), n.stroke.clone()))
            .collect::<Vec<_>>()
    };
    keep(a) == keep(b)
}

#[test]
fn a_collection_item_draws_its_own_state_and_focus_ring() {
    for (c, first, item2) in [
        ("tabs", "tab-item-2", "tab-item-2."),
        ("side-navigation", "item-2", "item-2."),
        ("segmented-control", "item-2", "item-2."),
        ("accordion", "accordion-item-2", "accordion-item-2"),
    ] {
        let items = |state: Option<&str>| {
            let mut v: Vec<Value> = ["One", "Two", "Three"]
                .iter()
                .map(|l| json!({ "label": l, "content": "Body" }))
                .collect();
            if let Some(s) = state {
                v[1]["state"] = json!(s);
            }
            json!(v)
        };
        let plain = draw(c, Some(items(None)), vec![]);
        let focus = draw(c, Some(items(Some("keyboard-focus"))), vec![]);
        assert!(rings(&plain).is_empty(), "{c}");
        assert_eq!(
            rings(&focus),
            vec![format!("{first}.focus-indicator")],
            "{c}"
        );
        assert!(same_except(&plain, &focus, item2), "{c}: siblings changed");
        // The request's own keyboard-focus draws no item ring.
        let all = draw_in(c, Some(items(None)), vec![], &["keyboard-focus"]);
        assert!(
            rings(&all).is_empty(),
            "{c}: request-level focus drew a ring"
        );
        // A default entry state is the default render.
        let dflt = draw(c, Some(items(Some("default"))), vec![]);
        assert!(rings(&dflt).is_empty(), "{c}");
    }
}

type Look = (String, Option<String>, Option<String>, Option<String>);

fn look(s: &Scene, prefix: &str) -> Vec<Look> {
    s.nodes
        .iter()
        .filter(|n| n.part.starts_with(prefix))
        .map(|n| {
            (
                n.part.clone(),
                n.fill.clone(),
                n.stroke.clone(),
                n.color.clone(),
            )
        })
        .collect()
}

fn three(c: &str, state: Option<&str>, at: usize) -> Value {
    let mut v: Vec<Value> = ["One", "Two", "Three"]
        .iter()
        .map(|l| json!({ "label": l, "content": "Body" }))
        .collect();
    if let Some(s) = state {
        v[at]["state"] = json!(s);
    }
    let _ = c;
    json!(v)
}

#[test]
fn a_hover_entry_differs_from_the_plain_render_and_replaces_the_request_states() {
    // segmented-control has no hover state, so it is left out.
    for (c, item2) in [
        ("tabs", "tab-item-2."),
        ("side-navigation", "item-2."),
        ("accordion", "accordion-item-2."),
    ] {
        let p = item2.trim_end_matches('.');
        let plain = draw(c, Some(three(c, None, 1)), vec![]);
        let hover = draw(c, Some(three(c, Some("hover"), 1)), vec![]);
        assert_ne!(look(&plain, p), look(&hover, p), "{c}: hover entry");
        assert_eq!(look(&plain, "x"), look(&hover, "x"));
        let others = |s: &Scene| -> Vec<_> {
            look(s, "")
                .into_iter()
                .filter(|n| !n.0.starts_with(p))
                .collect()
        };
        assert_eq!(others(&plain), others(&hover), "{c}: siblings changed");
        // The request hovers every item; an entry `default` replaces that for its own copy.
        let all = draw_in(c, Some(three(c, None, 1)), vec![], &["hover"]);
        let one_default = draw_in(c, Some(three(c, Some("default"), 1)), vec![], &["hover"]);
        assert_ne!(look(&all, p), look(&plain, p), "{c}: request hover");
        assert_eq!(
            look(&one_default, p),
            look(&plain, p),
            "{c}: entry default keeps the request hover"
        );
    }
}

#[test]
fn the_accordion_ring_outlines_the_header_of_an_expanded_item() {
    let mut v = three("accordion", Some("keyboard-focus"), 1);
    v[1]["isExpanded"] = json!(true);
    let s = draw("accordion", Some(v), vec![]);
    let get = |p: &str| s.nodes.iter().find(|n| n.part == p).unwrap();
    let (ring, header, item) = (
        get("accordion-item-2.focus-indicator"),
        get("accordion-item-2.header"),
        get("accordion-item-2"),
    );
    assert!(item.h > header.h, "the item is expanded");
    assert_eq!(ring.h - header.h, ring.w - header.w, "ring grows evenly");
    assert!(
        ring.h < item.h,
        "ring {} is not the item's {}",
        ring.h,
        item.h
    );
}

#[test]
fn a_radio_group_fill_draws_its_state_and_focus_ring() {
    let fill = |state: Option<&str>| SlotFill {
        component: "radio-button".into(),
        options: [("label".to_string(), json!("Option"))].into(),
        state: state.map(String::from),
    };
    let group = |second: Option<&str>| {
        draw(
            "radio-group",
            None,
            vec![fill(None), fill(second), fill(None)],
        )
    };
    let plain = group(None);
    assert!(rings(&plain).is_empty());
    let focus = group(Some("keyboard-focus"));
    assert_eq!(rings(&focus), vec!["options-2.focus-indicator"]);
    assert!(same_except(&plain, &focus, "options-2"));
    let hover = group(Some("hover"));
    assert!(rings(&hover).is_empty());
    assert_ne!(
        plain.nodes.iter().map(|n| &n.stroke).collect::<Vec<_>>(),
        hover.nodes.iter().map(|n| &n.stroke).collect::<Vec<_>>()
    );
}
