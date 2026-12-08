// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Composition: a host contract `composes` another contract, which runs as its own session while
//! the host's `open` is true. The contracts here are scratch fixtures, not committed components.

use std::path::PathBuf;

use design_data_core::behavior::{
    all_capabilities, run_vectors_traced, run_vectors_with, Model, Session, Status,
};
use design_data_core::graph::{BehaviorPatternRecord, TokenGraph};
use design_data_core::registry::RegistryData;
use serde_json::{json, Map, Value};

fn patterns() -> Vec<BehaviorPatternRecord> {
    TokenGraph::load_spec_behavior_patterns(
        &PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data/behaviors/patterns"),
    )
    .unwrap()
}

fn child() -> Value {
    json!({
        "component": "box-fixture",
        "state": ["isChosen"],
        "facets": { "chosen": { "from": "isChosen", "values": { "false": false, "true": true } } },
        "parts": { "field": { "role": "button", "focus": "tab-stop", "press": "activate" } },
        "transitions": [
            { "on": "activate", "do": { "set": { "isChosen": true } }, "emit": "change" },
            { "on": "clear", "do": { "set": { "isChosen": false } }, "emit": "cleared" }
        ]
    })
}

fn host() -> Value {
    json!({
        "component": "picker-fixture",
        "state": ["isOpen"],
        "facets": { "open": { "from": "isOpen", "values": { "false": false, "true": true } } },
        "composes": { "box": { "component": "box-fixture" } },
        "overlay": { "modal": false, "initialFocus": { "part": "box.field" }, "restoreFocus": true },
        "parts": {
            "container": { "role": "dialog", "focus": "none" },
            "opener": { "role": "button", "focus": "tab-stop", "press": "activate" }
        },
        "transitions": [
            { "on": "trigger", "do": { "set": { "isOpen": true } }, "emit": "change" },
            { "on": "dismiss", "do": { "set": { "isOpen": false } }, "emit": "change" }
        ]
    })
}

fn bindings() -> Value {
    json!({ "roles": { "button": { "keyboard": [{ "key": "Enter", "down": "activate" }] } } })
}

fn run(contract: &Value, contracts: &[Value], vectors: Vec<Value>) -> Vec<Status> {
    run_vectors_with(
        contract,
        &patterns(),
        &vectors,
        RegistryData::embedded(),
        &all_capabilities(),
        Some(&bindings()),
        contracts,
    )
    .into_iter()
    .map(|r| r.status)
    .collect()
}

fn failure(s: &Status) -> String {
    match s {
        Status::Fail(f) => f.join("; "),
        other => panic!("expected a failure, got {other:?}"),
    }
}

fn passes(contract: &Value, vectors: Vec<Value>) {
    let s = run(contract, &[child()], vectors);
    assert!(s.iter().all(|s| matches!(s, Status::Pass)), "{s:?}");
}

fn fails(contract: &Value, contracts: &[Value], vector: Value) -> String {
    failure(&run(contract, contracts, vec![vector])[0])
}

#[test]
fn a_step_in_a_composed_session_runs_in_the_child_and_its_events_bubble_prefixed() {
    passes(
        &host(),
        vec![json!({
            "name": "choose in the box",
            "steps": [
                { "intent": "trigger" },
                { "intent": "activate", "in": "box" },
                { "input": { "key": "Enter", "phase": "down", "in": "box" } }
            ],
            "expect": [
                { "after": 1, "focus": "box.field", "composed": { "box": { "facets": { "chosen": "false" } } } },
                { "after": 2, "emit": [{ "box.change": { "isChosen": true } }],
                  "facets": { "open": "true" },
                  "composed": { "box": { "facets": { "chosen": "true" }, "emit": [{ "change": { "isChosen": true } }] } } },
                { "after": 3, "emit": [{ "box.change": { "isChosen": true } }] }
            ]
        })],
    );
}

#[test]
fn a_wrong_composed_expectation_fails() {
    let v = json!({
        "name": "wrong",
        "steps": [{ "intent": "trigger" }, { "intent": "activate", "in": "box" }],
        "expect": [{ "after": 2, "composed": { "box": { "facets": { "chosen": "false" } } } }]
    });
    let m = fails(&host(), &[child()], v);
    assert!(
        m.contains("after step 2 in 'box': facet 'chosen' want false got true"),
        "{m}"
    );
}

#[test]
fn the_composed_session_lives_while_open_and_resets_on_close() {
    passes(
        &host(),
        vec![json!({
            "name": "reopen starts fresh",
            "steps": [
                { "intent": "trigger" },
                { "intent": "activate", "in": "box" },
                { "intent": "dismiss" },
                { "intent": "trigger" }
            ],
            "expect": [
                { "after": 2, "composed": { "box": { "facets": { "chosen": "true" } } } },
                { "after": 4, "composed": { "box": { "facets": { "chosen": "false" } } } }
            ]
        })],
    );
    let closed = json!({
        "name": "closed",
        "steps": [{ "intent": "trigger" }, { "intent": "dismiss" }],
        "expect": [{ "after": 2, "composed": { "box": { "facets": { "chosen": "false" } } } }]
    });
    let m = fails(&host(), &[child()], closed);
    assert!(m.contains("composed 'box' is not open"), "{m}");
    let step = json!({ "name": "closed step", "steps": [{ "intent": "activate", "in": "box" }] });
    let m = fails(&host(), &[child()], step);
    assert!(
        m.contains("step 1: the step is `in` 'box', which is not an open composed session"),
        "{m}"
    );
}

#[test]
fn a_vector_that_starts_open_starts_the_composed_session() {
    passes(
        &host(),
        vec![json!({
            "name": "starts open",
            "start": { "isOpen": true },
            "steps": [{ "intent": "activate", "in": "box" }],
            "expect": [{ "after": 1, "focus": "box.field", "composed": { "box": { "facets": { "chosen": "true" } } } }]
        })],
    );
}

#[test]
fn initial_focus_resolves_alias_part_against_the_composed_parts() {
    let mut h = host();
    h["overlay"]["initialFocus"]["part"] = json!("box.ghost");
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "x", "steps": [{ "intent": "trigger" }] }),
    );
    assert!(m.contains("'box.ghost'"), "{m}");
    h["overlay"]["initialFocus"]["part"] = json!("nobox.field");
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "x", "steps": [{ "intent": "trigger" }] }),
    );
    assert!(m.contains("'nobox.field'"), "{m}");
}

#[test]
fn unknown_alias_missing_contract_and_missing_open_fail() {
    let v = json!({ "name": "x", "steps": [{ "intent": "trigger" }, { "intent": "activate", "in": "ghost" }] });
    let m = fails(&host(), &[child()], v);
    assert!(
        m.contains("`in` 'ghost', which is not an open composed session"),
        "{m}"
    );
    let v = json!({ "name": "x", "steps": [{ "intent": "trigger" }],
        "expect": [{ "after": 1, "composed": { "ghost": {} } }] });
    let m = fails(&host(), &[child()], v);
    assert!(m.contains("`composed` names 'ghost'"), "{m}");
    let v = json!({ "name": "x", "steps": [{ "intent": "trigger" }] });
    let m = fails(&host(), &[], v.clone());
    assert!(
        m.contains("composes 'box-fixture' as 'box', which has no behavior contract"),
        "{m}"
    );
    let mut h = host();
    h["facets"] = json!({});
    h["overlay"] = Value::Null;
    h.as_object_mut().unwrap().remove("overlay");
    let m = fails(&h, &[child()], v);
    assert!(m.contains("declares no facet `open`"), "{m}");
}

#[test]
fn nested_composition_runs_two_levels_deep() {
    let mut mid = host();
    mid["component"] = json!("mid-fixture");
    mid["overlay"]["initialFocus"]["part"] = json!("box.field");
    let top = json!({
        "component": "top-fixture",
        "state": ["isOpen"],
        "facets": { "open": { "from": "isOpen", "values": { "false": false, "true": true } } },
        "composes": { "mid": { "component": "mid-fixture" } },
        "overlay": { "modal": false, "initialFocus": { "part": "mid.box.field" }, "restoreFocus": true },
        "parts": { "container": { "role": "dialog", "focus": "none" } },
        "transitions": [{ "on": "trigger", "do": { "set": { "isOpen": true } } }]
    });
    let v = json!({
        "name": "nested", "start": { "isOpen": true },
        "steps": [{ "intent": "trigger", "in": "mid" }, { "intent": "activate", "in": "mid" }],
        "expect": [{ "after": 1, "focus": "mid.box.field",
            "composed": { "mid": { "facets": { "open": "true" }, "focus": "box.field" } } }]
    });
    let s = run(&top, &[mid.clone(), child()], vec![v]);
    assert!(
        failure(&s[0]).contains("the contract does not handle intent 'activate'"),
        "{s:?}"
    );
    let v = json!({
        "name": "nested", "start": { "isOpen": true },
        "steps": [{ "intent": "trigger", "in": "mid" }],
        "expect": [{ "after": 1, "focus": "mid.box.field",
            "composed": { "mid": { "facets": { "open": "true" }, "focus": "box.field" } } }]
    });
    let s = run(&top, &[mid, child()], vec![v]);
    assert!(matches!(s[0], Status::Pass), "{s:?}");
}

#[test]
fn the_trace_shows_composed_sessions_only_for_a_composing_contract() {
    let v = vec![json!({
        "name": "t",
        "steps": [{ "intent": "trigger" }, { "intent": "activate", "in": "box" }, { "intent": "dismiss" }]
    })];
    let r = run_vectors_traced(
        &host(),
        &patterns(),
        &v,
        RegistryData::embedded(),
        &all_capabilities(),
        None,
        &[child()],
    );
    let t = serde_json::to_value(r[0].trace.as_ref().unwrap()).unwrap();
    assert_eq!(t["start"]["composed"], json!({}));
    assert_eq!(
        t["steps"][0]["composed"]["box"]["facets"]["chosen"],
        "false"
    );
    assert_eq!(t["steps"][1]["composed"]["box"]["facets"]["chosen"], "true");
    assert_eq!(
        t["steps"][1]["raised"],
        json!([{ "box.change": { "isChosen": true } }])
    );
    assert_eq!(t["steps"][2]["composed"], json!({}));
    let r = run_vectors_traced(
        &child(),
        &patterns(),
        &[json!({ "name": "t", "steps": [{ "intent": "activate" }] })],
        RegistryData::embedded(),
        &all_capabilities(),
        None,
        &[],
    );
    let t = serde_json::to_string(r[0].trace.as_ref().unwrap()).unwrap();
    assert!(!t.contains("composed"), "{t}");
}

#[test]
fn a_session_steps_a_composed_contract() {
    let model = Model::new(&host(), &patterns(), &[child()]).unwrap();
    let caps = all_capabilities();
    let mut s = Session::new(&model, RegistryData::embedded(), &caps, None, &Map::new()).unwrap();
    assert!(s
        .step(&json!({ "intent": "activate", "in": "box" }))
        .is_err());
    s.step(&json!({ "intent": "trigger" })).unwrap();
    let raised = s
        .step(&json!({ "intent": "activate", "in": "box" }))
        .unwrap();
    assert_eq!(raised, vec![json!({ "box.change": { "isChosen": true } })]);
    assert_eq!(s.snapshot().focus.as_deref(), Some("box.field"));
}

fn calendar() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data/behaviors/calendar.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn grid_host() -> Value {
    let mut h = host();
    h["composes"] = json!({ "cal": { "component": "calendar" } });
    h["overlay"]["initialFocus"] = json!({ "part": "cal.day-grid" });
    h
}

fn grid_vector(start: Value) -> Value {
    json!({
        "name": "grid",
        "start": start,
        "steps": [
            { "intent": "trigger" },
            { "intent": "navigate-next", "axis": "column", "in": "cal" },
            { "intent": "dismiss" },
            { "intent": "trigger" }
        ],
        "expect": [
            { "after": 1, "composed": { "cal": { "focused": 8 } } },
            { "after": 2, "composed": { "cal": { "focused": 9 } } },
            { "after": 4, "composed": { "cal": { "focused": 8 } } }
        ]
    })
}

#[test]
fn start_composed_gives_a_composed_collection_its_items() {
    let items: Vec<Value> = (0..35).map(|_| json!({})).collect();
    let v = grid_vector(json!({ "composed": { "cal": { "items": items, "focused": 8 } } }));
    let s = run(&grid_host(), &[calendar()], vec![v]);
    assert!(matches!(s[0], Status::Pass), "{s:?}");
    let v = grid_vector(json!({}));
    let m = fails(&grid_host(), &[calendar()], v);
    assert!(m.contains("composed session has no group"), "{m}");
}

#[test]
fn start_composed_rejects_an_unknown_alias_and_a_non_object() {
    let v = json!({ "name": "x", "start": { "composed": { "ghost": {} } }, "steps": [{ "intent": "trigger" }] });
    let m = fails(&host(), &[child()], v);
    assert!(m.contains("start `composed` names 'ghost'"), "{m}");
    let v = json!({ "name": "x", "start": { "composed": [] }, "steps": [{ "intent": "trigger" }] });
    let m = fails(&host(), &[child()], v);
    assert!(m.contains("start `composed` must be an object"), "{m}");
}

#[test]
fn start_composed_sets_a_composed_option() {
    let v = json!({
        "name": "opt", "start": { "isOpen": true, "composed": { "box": { "isChosen": true } } },
        "steps": [
            { "input": { "key": "x", "phase": "down", "in": "box" } },
            { "intent": "clear", "in": "box" }
        ],
        "expect": [
            { "after": 1, "composed": { "box": { "facets": { "chosen": "true" } } } },
            { "after": 2, "composed": { "box": { "facets": { "chosen": "false" } } } }
        ]
    });
    passes(&host(), vec![v]);
}

#[test]
fn a_nested_composed_failure_names_the_full_alias_path() {
    let mut mid = host();
    mid["component"] = json!("mid-fixture");
    let top = json!({
        "component": "top-fixture",
        "state": ["isOpen"],
        "facets": { "open": { "from": "isOpen", "values": { "false": false, "true": true } } },
        "composes": { "m1": { "component": "mid-fixture" } },
        "overlay": { "modal": false, "initialFocus": { "part": "m1.container" }, "restoreFocus": true },
        "parts": { "container": { "role": "dialog", "focus": "none" } },
        "transitions": [{ "on": "trigger", "do": { "set": { "isOpen": true } } }]
    });
    let v = json!({
        "name": "deep", "start": { "isOpen": true, "composed": { "m1": { "isOpen": true } } },
        "steps": [{ "intent": "trigger" }],
        "expect": [{ "after": 1, "composed": { "m1": { "composed": { "box": { "facets": { "chosen": "true" } } } } } }]
    });
    let m = fails(&top, &[mid, child()], v);
    assert!(
        m.contains("after step 1 in 'm1.box': facet 'chosen' want true got false"),
        "{m}"
    );
}

fn host_on(on: &str) -> Value {
    let mut h = host();
    h["transitions"].as_array_mut().unwrap().push(json!(
        { "on": on, "do": { "set": { "isOpen": false } }, "emit": "change" }
    ));
    h
}

#[test]
fn a_host_transition_on_a_bubbled_event_runs_after_it_and_can_close_the_host() {
    passes(
        &host_on("box.change"),
        vec![json!({
            "name": "choose closes the host",
            "steps": [
                { "intent": "trigger" },
                { "intent": "activate", "in": "box" },
                { "intent": "trigger" },
                { "intent": "clear", "in": "box" }
            ],
            "expect": [
                { "after": 2, "emit": [{ "box.change": { "isChosen": true } }, { "change": { "isOpen": false } }],
                  "facets": { "open": "false" } },
                { "after": 4, "emit": [{ "box.cleared": { "isChosen": false } }], "facets": { "open": "true" } }
            ]
        })],
    );
}

#[test]
fn an_unbound_or_unknown_bubbled_event_is_an_error() {
    for on in ["ghost.change", "box.nothing"] {
        let msg = fails(
            &host_on(on),
            &[child()],
            json!({ "name": "v", "steps": [{ "intent": "trigger" }], "expect": [] }),
        );
        assert!(msg.contains(on.split('.').next().unwrap()), "{msg}");
    }
}

#[test]
fn a_model_rejects_a_transition_on_an_event_the_composed_contract_never_raises() {
    let err = Model::new(&host_on("box.nothing"), &patterns(), &[child()]).err();
    assert!(err.is_some_and(|e| e.contains("never raises 'nothing'")));
    assert!(Model::new(&host_on("box.change"), &patterns(), &[child()]).is_ok());
}

fn two_event_child() -> Value {
    let mut c = child();
    c["transitions"].as_array_mut().unwrap().push(json!(
        { "on": "both", "do": { "raise": "press" }, "emit": "done" }
    ));
    c
}

fn host_with(transitions: Vec<Value>) -> Value {
    let mut h = host();
    h["transitions"].as_array_mut().unwrap().extend(transitions);
    h
}

fn two_event_vector(expect: Value) -> Value {
    json!({
        "name": "two bubbled events",
        "steps": [{ "intent": "trigger" }, { "intent": "both", "in": "box" }],
        "expect": [{ "after": 2, "emit": expect }]
    })
}

#[test]
fn bound_transitions_run_interleaved_with_the_events_in_the_order_raised() {
    let h = host_with(vec![
        json!({ "on": "box.change", "do": {}, "emit": "first" }),
        json!({ "on": "box.done", "do": {}, "emit": "second" }),
    ]);
    let v = two_event_vector(json!([
        { "box.change": { "isChosen": true } }, { "first": {} }, { "box.done": {} }, { "second": {} }
    ]));
    let s = run(&h, &[two_event_child()], vec![v]);
    assert!(matches!(s[0], Status::Pass), "{s:?}");
}

#[test]
fn once_a_bound_transition_closes_the_host_the_rest_of_the_events_run_no_host_transition() {
    let h = host_with(vec![
        json!({ "on": "box.change", "do": { "set": { "isOpen": false } }, "emit": "closed" }),
        json!({ "on": "box.done", "do": {}, "emit": "second" }),
    ]);
    let v = two_event_vector(json!([
        { "box.change": { "isChosen": true } }, { "closed": { "isOpen": false } }, { "box.done": {} }
    ]));
    let s = run(&h, &[two_event_child()], vec![v]);
    assert!(matches!(s[0], Status::Pass), "{s:?}");
}

#[test]
fn a_model_accepts_events_from_extended_patterns_items_and_grids() {
    let pats = patterns();
    let ok = |c: Value| Model::new(&host_on_child("x.change"), &pats, &[c]).is_ok();
    assert!(ok(json!({ "component": "x", "extends": ["toggle"] })));
    let rg = json!({ "component": "x", "collection": { "item": "rb" } });
    let rb = json!({ "component": "rb", "extends": ["toggle"] });
    assert!(Model::new(&host_on_child("x.change"), &pats, &[rg, rb]).is_ok());
    let grid = json!({ "component": "x", "collection": { "traversal": { "kind": "grid", "columns": 7 } } });
    let h = host_on_child("x.visible-range-change");
    assert!(Model::new(&h, &pats, &[grid]).is_ok());
    assert!(Model::new(&h, &pats, &[json!({ "component": "x" })]).is_err());
}

fn host_on_child(on: &str) -> Value {
    json!({
        "component": "h", "state": ["isOpen"],
        "composes": { "x": { "component": "x" } },
        "transitions": [{ "on": on, "do": {}, "emit": "e" }]
    })
}

/// A host whose composed `box` lives by its own `when` (the facet `shown`), not by `open`.
fn host_when() -> Value {
    let mut h = host();
    h["state"] = json!(["isOpen", "isShown"]);
    h["facets"]["shown"] = json!({ "from": "isShown", "values": { "false": false, "true": true } });
    h["composes"]["box"]["when"] = json!({ "facet": "shown", "is": "true" });
    h["transitions"].as_array_mut().unwrap().extend([
        json!({ "on": "show", "do": { "set": { "isShown": true } } }),
        json!({ "on": "hide", "do": { "set": { "isShown": false } } }),
        json!({ "on": "box.cleared", "do": { "set": { "isShown": false } }, "emit": "hidden" }),
    ]);
    h
}

fn not_live(m: &str) {
    assert!(m.contains("not an open composed session"), "{m}");
}

#[test]
fn a_composed_session_lives_by_its_own_when_while_the_host_open_is_false() {
    let h = host_when();
    passes(
        &h,
        vec![json!({
            "name": "box lives by shown",
            "steps": [
                { "intent": "show" },
                { "intent": "activate", "in": "box" },
                { "intent": "hide" },
                { "intent": "show" }
            ],
            "expect": [
                { "after": 1, "facets": { "open": "false", "shown": "true" },
                  "composed": { "box": { "facets": { "chosen": "false" } } } },
                { "after": 2, "composed": { "box": { "facets": { "chosen": "true" } } } },
                { "after": 4, "composed": { "box": { "facets": { "chosen": "false" } } } }
            ]
        })],
    );
}

#[test]
fn a_when_replaces_open_as_the_lifetime() {
    let host = host_when();
    // open alone does not start it
    let m = fails(
        &host,
        &[child()],
        json!({ "name": "a", "steps": [{ "intent": "trigger" }, { "intent": "activate", "in": "box" }], "expect": [] }),
    );
    not_live(&m);
    // not live until shown
    let m = fails(
        &host,
        &[child()],
        json!({ "name": "b", "steps": [{ "intent": "activate", "in": "box" }], "expect": [] }),
    );
    not_live(&m);
    // closing the host does not end it
    passes(
        &host,
        vec![json!({
            "name": "closing the host keeps it",
            "start": { "isOpen": true, "isShown": true },
            "steps": [{ "intent": "activate", "in": "box" }, { "intent": "dismiss" }],
            "expect": [{ "after": 2, "facets": { "open": "false" }, "composed": { "box": { "facets": { "chosen": "true" } } } }]
        })],
    );
}

#[test]
fn a_bound_event_that_ends_the_when_discards_the_session_at_once() {
    let h = host_when();
    passes(
        &h,
        vec![json!({
            "name": "clear hides it",
            "start": { "isShown": true },
            "steps": [{ "intent": "clear", "in": "box" }],
            "expect": [
                { "after": 1, "facets": { "shown": "false" },
                  "emit": [{ "box.cleared": { "isChosen": false } }, { "hidden": { "isShown": false } }] }
            ]
        })],
    );
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "gone", "start": { "isShown": true },
            "steps": [{ "intent": "clear", "in": "box" }, { "intent": "activate", "in": "box" }],
            "expect": [] }),
    );
    not_live(&m);
}

#[test]
fn an_entry_without_when_keeps_the_open_lifetime_beside_one_with() {
    let mut h = host_when();
    h["composes"]["side"] = json!({ "component": "box-fixture" });
    let s = run(
        &h,
        &[child()],
        vec![json!({
            "name": "side by open, box by shown",
            "start": { "isShown": true },
            "steps": [{ "intent": "activate", "in": "box" }, { "intent": "trigger" }, { "intent": "activate", "in": "side" }],
            "expect": [
                { "after": 1, "composed": { "box": { "facets": { "chosen": "true" } } } },
                { "after": 3, "composed": { "side": { "facets": { "chosen": "true" } } } }
            ]
        })],
    );
    assert!(s.iter().all(|s| matches!(s, Status::Pass)), "{s:?}");
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "side is closed", "start": { "isShown": true }, "steps": [{ "intent": "activate", "in": "side" }], "expect": [] }),
    );
    not_live(&m);
}

#[test]
fn a_when_on_a_facet_the_host_lacks_is_an_error_not_a_closed_session() {
    let mut h = host_when();
    h["composes"]["box"]["when"] = json!({ "facet": "ghost", "is": "true" });
    let msg = fails(
        &h,
        &[child()],
        json!({ "name": "v", "steps": [], "expect": [] }),
    );
    assert!(msg.contains("ghost"), "{msg}");
}

#[test]
fn a_host_with_only_when_entries_needs_no_open_facet() {
    let mut h = host_when();
    h["facets"].as_object_mut().unwrap().remove("open");
    h["overlay"] = Value::Null;
    h.as_object_mut().unwrap().remove("overlay");
    h["state"] = json!(["isShown"]);
    h["transitions"] = json!([{ "on": "show", "do": { "set": { "isShown": true } } }]);
    let s = run(
        &h,
        &[child()],
        vec![
            json!({ "name": "v", "steps": [{ "intent": "show" }, { "intent": "activate", "in": "box" }],
            "expect": [{ "after": 2, "composed": { "box": { "facets": { "chosen": "true" } } } }] }),
        ],
    );
    assert!(s.iter().all(|s| matches!(s, Status::Pass)), "{s:?}");
}

#[test]
fn composed_sessions_stay_in_declaration_order_whatever_order_they_start_in() {
    let mut h = host_when();
    h["composes"]["side"] = json!({ "component": "box-fixture" });
    let model = Model::new(&h, &patterns(), &[child()]).unwrap();
    let caps = all_capabilities();
    let mut s = Session::new(&model, RegistryData::embedded(), &caps, None, &Map::new()).unwrap();
    s.step(&json!({ "intent": "trigger" })).unwrap();
    s.step(&json!({ "intent": "show" })).unwrap();
    let order = |s: &Session| {
        let json = serde_json::to_value(s.snapshot()).unwrap();
        json["composed"]
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(order(&s), ["box", "side"]);
}

#[test]
fn a_second_bound_event_runs_no_host_transition_once_the_first_ended_the_when() {
    let mut h = host_when();
    h["transitions"].as_array_mut().unwrap().extend([
        json!({ "on": "box.change", "do": { "set": { "isShown": false } }, "emit": "first" }),
        json!({ "on": "box.done", "do": {}, "emit": "second" }),
    ]);
    let v = json!({
        "name": "when ends mid-step",
        "start": { "isShown": true },
        "steps": [{ "intent": "both", "in": "box" }],
        "expect": [{ "after": 1, "emit": [
            { "box.change": { "isChosen": true } }, { "first": { "isShown": false } }, { "box.done": {} }
        ] }]
    });
    let s = run(&h, &[two_event_child()], vec![v]);
    assert!(matches!(s[0], Status::Pass), "{s:?}");
}

#[test]
fn a_host_with_a_when_entry_and_an_open_entry_must_declare_open() {
    let mut h = host_when();
    h["composes"]["side"] = json!({ "component": "box-fixture" });
    h["facets"].as_object_mut().unwrap().remove("open");
    h.as_object_mut().unwrap().remove("overlay");
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "v", "steps": [], "expect": [] }),
    );
    assert!(m.contains("declares no facet `open`"), "{m}");
}

#[test]
fn a_when_session_starts_again_from_start_composed_after_a_discard() {
    passes(
        &host_when(),
        vec![json!({
            "name": "restart",
            "start": { "isShown": true, "composed": { "box": { "isChosen": true } } },
            "steps": [{ "intent": "clear", "in": "box" }, { "intent": "show" }],
            "expect": [
                { "after": 1, "facets": { "shown": "false" } },
                { "after": 2, "composed": { "box": { "facets": { "chosen": "true" } } } }
            ]
        })],
    );
}

#[test]
fn discarding_one_when_session_leaves_another_alias_alone() {
    let mut h = host_when();
    h["state"] = json!(["isOpen", "isShown", "isAlso"]);
    h["facets"]["also"] = json!({ "from": "isAlso", "values": { "false": false, "true": true } });
    h["composes"]["side"] =
        json!({ "component": "box-fixture", "when": { "facet": "also", "is": "true" } });
    passes(
        &h,
        vec![json!({
            "name": "cross alias",
            "start": { "isShown": true, "isAlso": true },
            "steps": [{ "intent": "activate", "in": "side" }, { "intent": "hide" }, { "intent": "activate", "in": "side" }],
            "expect": [
                { "after": 2, "composed": { "side": { "facets": { "chosen": "true" } } } },
                { "after": 3, "composed": { "side": { "facets": { "chosen": "true" } } } }
            ]
        })],
    );
    let m = fails(
        &h,
        &[child()],
        json!({ "name": "box is gone", "start": { "isShown": true, "isAlso": true },
            "steps": [{ "intent": "hide" }, { "intent": "activate", "in": "box" }], "expect": [] }),
    );
    not_live(&m);
}

#[test]
fn a_nested_when_gates_the_inner_session_by_the_middle_contracts_facets() {
    let mut mid = child();
    mid["component"] = json!("mid-fixture");
    mid["composes"] = json!({ "inner": { "component": "box-fixture", "when": { "facet": "chosen", "is": "true" } } });
    let mut h = host_when();
    h["composes"]["box"]["component"] = json!("mid-fixture");
    passes_with(
        &h,
        &[child(), mid],
        vec![json!({
            "name": "nested",
            "start": { "isShown": true },
            "steps": [{ "intent": "activate", "in": "box" }],
            "expect": [{ "after": 1, "composed": { "box": { "composed": { "inner": { "facets": { "chosen": "false" } } } } } }]
        })],
    );
}

fn passes_with(contract: &Value, contracts: &[Value], vectors: Vec<Value>) {
    let s = run(contract, contracts, vectors);
    assert!(s.iter().all(|s| matches!(s, Status::Pass)), "{s:?}");
}
