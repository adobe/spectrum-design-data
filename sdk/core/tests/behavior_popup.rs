// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A collection inside a popup (`conformance/behavior-popup`): the menu-like and listbox-like
//! fixtures run against the real web key bindings, and each guard is broken in turn.

use std::path::PathBuf;

use design_data_core::behavior::{all_capabilities, check_contract, run_vectors_with, Status};
use design_data_core::graph::{BehaviorPatternRecord, TokenGraph};
use design_data_core::registry::RegistryData;
use serde_json::{json, Value};

fn packages() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages")
}

fn fixture(name: &str) -> (Value, Vec<Value>) {
    let path = packages().join(format!(
        "design-data-spec/conformance/behavior-popup/{name}.json"
    ));
    let f: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    (
        f["contract"].clone(),
        f["vectors"].as_array().unwrap().clone(),
    )
}

fn patterns() -> Vec<BehaviorPatternRecord> {
    TokenGraph::load_spec_behavior_patterns(&packages().join("design-data/behaviors/patterns"))
        .unwrap()
}

fn web() -> Value {
    let path = packages().join("design-data/behaviors/bindings/web.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn failures(contract: &Value, vectors: &[Value], bindings: &Value) -> usize {
    run_vectors_with(
        contract,
        &patterns(),
        vectors,
        RegistryData::embedded(),
        &all_capabilities(),
        Some(bindings),
        &[],
    )
    .iter()
    .inspect(|r| {
        if let Status::Fail(f) = &r.status {
            eprintln!("{}: {f:?}", r.name);
        }
    })
    .filter(|r| matches!(r.status, Status::Fail(_)))
    .count()
}

#[test]
fn the_popup_fixtures_pass_against_the_web_bindings() {
    for name in [
        "menu",
        "listbox",
        "combobox",
        "typeahead-menu",
        "typeahead-listbox",
        "typeahead-combobox",
    ] {
        let (c, v) = fixture(name);
        assert!(v.len() >= 5, "{name}");
        assert_eq!(failures(&c, &v, &web()), 0, "{name}");
        let issues: Vec<String> = check_contract(&c, &patterns(), None)
            .into_iter()
            .filter(|i| !i.contains("no `pins`"))
            .collect();
        assert!(issues.is_empty(), "{name}: {issues:?}");
    }
}

fn set(root: &mut Value, pointer: &str, v: Value) {
    *root
        .pointer_mut(pointer)
        .unwrap_or_else(|| panic!("{pointer}")) = v;
}

/// Every edit of a popup contract or of the web bindings must fail a vector.
#[test]
fn a_broken_popup_fails_a_vector() {
    let (menu, mv) = fixture("menu");
    let (list, lv) = fixture("listbox");
    let contract_cases = [
        ("/overlay/initialFocus", json!("container")),
        ("/overlay/restoreFocus", json!(false)),
        ("/collection/selectAndClose/option", json!("selectionMode")),
        ("/collection/selectAndClose/emit", json!("press")),
        ("/collection/choose/mode", json!("multiple")),
        (
            "/collection/traversal/skip",
            json!({ "facet": "disabled", "is": "false" }),
        ),
        ("/collection/traversal/first", json!(false)),
        ("/collection/itemRole/values/single", json!("menuitem")),
        (
            "/collection/itemRole/values/multiple",
            json!("menuitemradio"),
        ),
        ("/transitions/1/do/set/isOpen", json!(false)),
        ("/transitions/2/on", json!("navigate-first")),
        ("/transitions/3/do/set/isOpen", json!(true)),
        ("/relations/0/kind", json!("describedby")),
        (
            "/relations/0/when",
            json!({ "facet": "open", "is": "false" }),
        ),
    ];
    for (at, v) in contract_cases {
        let mut c = menu.clone();
        set(&mut c, at, v.clone());
        assert!(failures(&c, &mv, &web()) > 0, "menu {at} = {v} survived");
    }
    let list_cases = [
        ("/relations/1/kind", json!("controls")),
        (
            "/relations/1/when",
            json!({ "facet": "open", "is": "false" }),
        ),
        ("/overlay/initialFocus", json!("first")),
    ];
    for (at, v) in list_cases {
        let mut c = list.clone();
        set(&mut c, at, v.clone());
        assert!(failures(&c, &lv, &web()) > 0, "listbox {at} = {v} survived");
    }
    let mut c = menu.clone();
    c["collection"]
        .as_object_mut()
        .unwrap()
        .remove("selectAndClose");
    assert!(failures(&c, &mv, &web()) > 0, "no selectAndClose");
    let mut c = menu.clone();
    c["collection"].as_object_mut().unwrap().remove("itemRole");
    assert!(failures(&c, &mv, &web()) > 0, "no itemRole");
    for (role, key, to) in [
        ("menu", 0, "navigate-previous"),
        ("menu", 1, "navigate-next"),
        ("menu", 2, "navigate-last"),
        ("menu", 3, "navigate-first"),
        ("menu", 4, "press-start"),
        ("menuitemradio", 0, "press-start"),
        ("menuitemcheckbox", 1, "press-end"),
        ("listbox", 0, "navigate-previous"),
        ("option", 0, "press-start"),
    ] {
        let mut b = web();
        let at = format!("/roles/{role}/keyboard/{key}/down");
        let mut changed = b.clone();
        let cur = b.pointer(&at).unwrap().clone();
        if cur.is_array() {
            set(&mut changed, &format!("{at}/1"), json!(to));
        } else {
            set(&mut changed, &at, json!(to));
        }
        b = changed;
        let (c, v, other) = if role == "listbox" || role == "option" {
            (&list, &lv, "listbox")
        } else {
            (&menu, &mv, "menu")
        };
        assert!(failures(c, v, &b) > 0, "{other}: {at} -> {to} survived");
    }
}

/// A plain menu item (no selection) acts: Enter on key down, Space on key up, as a button does.
fn action_menu() -> (Value, Vec<Value>) {
    let (mut c, _) = fixture("menu");
    c["collection"]["item"]["transitions"] = json!([{
        "on": "activate", "guard": { "facet": "disabled", "is": "false" },
        "do": { "set": {} }, "emit": "press"
    }]);
    let key = |k: &str, ph: &str| json!({ "input": { "key": k, "phase": ph, "item": 0 } });
    let v = json!({
        "name": "a plain menu item acts on Enter down and Space up",
        "needs": ["keyboard"],
        "start": { "selectionMode": "none", "items": [{}] },
        "steps": [key("Enter", "down"), key("Space", "down"), key("Space", "up")],
        "expect": [
            { "after": 1, "emit": [{ "press": {} }] },
            { "after": 2, "emit": [] },
            { "after": 3, "emit": [{ "press": {} }] }
        ]
    });
    (c, vec![v])
}

#[test]
fn a_plain_menu_item_binds_enter_and_space() {
    let (c, v) = action_menu();
    assert_eq!(failures(&c, &v, &web()), 0);
    for (at, to) in [
        ("0/down", "press-start"),
        ("1/down", "press-end"),
        ("1/up", "press-start"),
    ] {
        let mut b = web();
        set(&mut b, &format!("/roles/menuitem/keyboard/{at}"), json!(to));
        assert!(failures(&c, &v, &b) > 0, "{at} survived");
    }
}

#[test]
fn a_popup_collection_is_checked() {
    let (menu, _) = fixture("menu");
    let mut c = menu.clone();
    c["collection"].as_object_mut().unwrap().remove("item");
    c["collection"]["item"] = json!({ "extends": ["interactive"] });
    c["collection"]["selectAndClose"]["option"] = json!("nope");
    c["collection"]["itemRole"]["facet"] = json!("nope");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("closes 'nope'"), "{issues}");
    assert!(issues.contains("itemRole` reads facet 'nope'"), "{issues}");
    let mut c = menu.clone();
    c.as_object_mut().unwrap().remove("collection");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("has no `collection`"), "{issues}");
}

/// A popup opened by ArrowUp, closed, then opened by the host setting `isOpen` opens at the first
/// item, not the last: a `set` is not a `navigate-previous`.
#[test]
fn a_host_set_open_does_not_reuse_the_last_edge() {
    use design_data_core::behavior::{Model, Session};
    let (c, _) = fixture("menu");
    let pats = patterns();
    let model = Model::new(&c, &pats, &[]).unwrap();
    let caps = all_capabilities();
    let start = json!({ "selectionMode": "single", "items": [{}, {}, {}] });
    let mut s = Session::new(
        &model,
        RegistryData::embedded(),
        &caps,
        None,
        start.as_object().unwrap(),
    )
    .unwrap();
    let focused = |s: &Session| s.snapshot().group.unwrap().focused;
    s.step(&json!({ "intent": "navigate-previous" })).unwrap();
    assert_eq!(focused(&s), 2);
    s.step(&json!({ "set": { "isOpen": false } })).unwrap();
    s.step(&json!({ "set": { "isOpen": true } })).unwrap();
    assert_eq!(s.snapshot().focus.as_deref(), Some("item"));
    assert_eq!(focused(&s), 0);
}

/// `selectAndClose` is meaningless without an `overlay`, and `initialFocus: item` without a
/// `collection`: each is reported.
#[test]
fn check_contract_reports_a_popup_collection_without_its_overlay() {
    let (menu, _) = fixture("menu");
    let mut c = menu.clone();
    c.as_object_mut().unwrap().remove("overlay");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(
        issues.contains("selectAndClose` needs an `overlay`"),
        "{issues}"
    );
    let mut c = menu;
    c["overlay"]["initialFocus"] = json!("item");
    c.as_object_mut().unwrap().remove("collection");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("initialFocus` is `item`"), "{issues}");
}

/// `expect.itemRole` needs a group to read: without `start.items` it is an error, not a pass.
#[test]
fn an_item_role_expectation_without_items_is_an_error() {
    let (c, _) = fixture("menu");
    let v = json!({
        "name": "x", "start": { "selectionMode": "single" },
        "steps": [{ "intent": "activate" }],
        "expect": [{ "after": 1, "itemRole": "COMPLETELY_WRONG_ROLE" }]
    });
    let r = run_vectors_with(
        &c,
        &patterns(),
        &[v],
        RegistryData::embedded(),
        &all_capabilities(),
        Some(&web()),
        &[],
    );
    assert!(
        matches!(&r[0].status, Status::Fail(f) if f[0].contains("itemRole")),
        "{:?}",
        r[0].status
    );
}

/// Every edit of the combo box contract or of its bindings must fail a vector.
#[test]
fn a_broken_combobox_fails_a_vector() {
    let (cb, cv) = fixture("combobox");
    let contract_cases = [
        ("/overlay/virtualFocus", json!(false)),
        ("/overlay/initialFocus", json!({ "part": "list" })),
        ("/collection/selectAndClose/option", json!("selectionMode")),
        (
            "/collection/traversal/skip",
            json!({ "facet": "disabled", "is": "false" }),
        ),
        ("/transitions/0/on", json!("navigate-first")),
        (
            "/transitions/0/guard",
            json!({ "facet": "open", "is": "false" }),
        ),
        (
            "/transitions/1/guard",
            json!({ "facet": "open", "is": "false" }),
        ),
        ("/transitions/2/do/set/isOpen", json!(false)),
        ("/transitions/4/do/set/isOpen", json!(false)),
        ("/transitions/5/do/set/isOpen", json!(true)),
        ("/relations/1/kind", json!("controls")),
        (
            "/relations/1/when",
            json!({ "facet": "open", "is": "false" }),
        ),
    ];
    for (at, v) in contract_cases {
        let mut c = cb.clone();
        set(&mut c, at, v.clone());
        assert!(
            failures(&c, &cv, &web()) > 0,
            "combobox {at} = {v} survived"
        );
    }
    for (key, to) in [
        (0, "navigate-previous"),
        (1, "navigate-next"),
        (2, "dismiss"),
        (3, "activate"),
    ] {
        let mut b = web();
        set(
            &mut b,
            &format!("/roles/combobox/keyboard/{key}/down"),
            json!(to),
        );
        assert!(
            failures(&cb, &cv, &b) > 0,
            "combobox key {key} -> {to} survived"
        );
    }
    let mut c = cb.clone();
    c["collection"]
        .as_object_mut()
        .unwrap()
        .remove("selectAndClose");
    assert!(failures(&c, &cv, &web()) > 0, "no selectAndClose");
}

/// `virtualFocus` is checked: it needs a part to keep the focus on, `restoreFocus` false and a
/// `collection`; `expect.activeDescendant` needs it too.
#[test]
fn virtual_focus_is_checked() {
    let (cb, _) = fixture("combobox");
    let mut c = cb.clone();
    c["overlay"]["initialFocus"] = json!("item");
    c["overlay"]["restoreFocus"] = json!(true);
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(
        issues.contains("`initialFocus` must be `{ part }`"),
        "{issues}"
    );
    assert!(
        issues.contains("`restoreFocus` must be `false`"),
        "{issues}"
    );
    let mut c = cb.clone();
    c.as_object_mut().unwrap().remove("collection");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("`virtualFocus` is set, but"), "{issues}");

    let (menu, _) = fixture("menu");
    let v = json!({
        "name": "x", "start": { "selectionMode": "single", "items": [{}] },
        "steps": [{ "intent": "activate" }],
        "expect": [{ "after": 1, "activeDescendant": 0 }]
    });
    let r = run_vectors_with(
        &menu,
        &patterns(),
        &[v],
        RegistryData::embedded(),
        &all_capabilities(),
        Some(&web()),
        &[],
    );
    assert!(
        matches!(&r[0].status, Status::Fail(f) if f[0].contains("virtualFocus")),
        "{:?}",
        r[0].status
    );
}

/// The session exposes the virtual focus: the host focus is the input before and after the popup
/// opens, and the trace names the active descendant only for a virtual-focus group.
#[test]
fn a_session_traces_the_active_descendant() {
    use design_data_core::behavior::{Model, Session};
    let (c, _) = fixture("combobox");
    let pats = patterns();
    let model = Model::new(&c, &pats, &[]).unwrap();
    let caps = all_capabilities();
    let start = json!({ "selectionMode": "single", "items": [{}, {}] });
    let mut s = Session::new(
        &model,
        RegistryData::embedded(),
        &caps,
        None,
        start.as_object().unwrap(),
    )
    .unwrap();
    let at = |s: &Session| {
        let t = s.snapshot();
        (t.focus, t.group.unwrap().active_descendant)
    };
    assert_eq!(at(&s), (Some("input".into()), Some(None)));
    s.step(&json!({ "intent": "navigate-next" })).unwrap();
    assert_eq!(at(&s), (Some("input".into()), Some(Some(0))));
    let (m, _) = fixture("menu");
    let model = Model::new(&m, &pats, &[]).unwrap();
    let s = Session::new(
        &model,
        RegistryData::embedded(),
        &caps,
        None,
        start.as_object().unwrap(),
    )
    .unwrap();
    assert_eq!(s.snapshot().group.unwrap().active_descendant, None);
}

/// A host that sets `isOpen` (not a `navigate-*`) opens the combo box with no item focused, even
/// when an earlier step was an arrow key.
#[test]
fn a_host_set_open_focuses_no_item_virtually() {
    use design_data_core::behavior::{Model, Session};
    let (c, _) = fixture("combobox");
    let pats = patterns();
    let model = Model::new(&c, &pats, &[]).unwrap();
    let caps = all_capabilities();
    let start = json!({ "selectionMode": "single", "items": [{}, {}] });
    let mut s = Session::new(
        &model,
        RegistryData::embedded(),
        &caps,
        None,
        start.as_object().unwrap(),
    )
    .unwrap();
    let active = |s: &Session| s.snapshot().group.unwrap().active_descendant;
    s.step(&json!({ "intent": "navigate-next" })).unwrap();
    assert_eq!(active(&s), Some(Some(0)));
    s.step(&json!({ "set": { "isOpen": false } })).unwrap();
    assert_eq!(active(&s), Some(None));
    s.step(&json!({ "set": { "isOpen": true } })).unwrap();
    assert_eq!(active(&s), Some(None));
}

/// `expect.activeDescendant` needs a group to read: without `start.items` it is an error.
#[test]
fn an_active_descendant_expectation_without_items_is_an_error() {
    let (c, _) = fixture("combobox");
    let v = json!({
        "name": "x", "start": { "selectionMode": "single" },
        "steps": [{ "intent": "input" }],
        "expect": [{ "after": 1, "activeDescendant": null }]
    });
    let r = run_vectors_with(
        &c,
        &patterns(),
        &[v],
        RegistryData::embedded(),
        &all_capabilities(),
        Some(&web()),
        &[],
    );
    assert!(
        matches!(&r[0].status, Status::Fail(f) if f[0].contains("activeDescendant")),
        "{:?}",
        r[0].status
    );
}

/// Every edit of the typeahead data, and the step itself, must fail a vector.
#[test]
fn a_broken_typeahead_fails_a_vector() {
    for name in ["typeahead-menu", "typeahead-listbox", "typeahead-combobox"] {
        let (c, v) = fixture(name);
        let cases = [
            ("/collection/typeahead/resetMs", json!(100)),
            ("/collection/typeahead/resetMs", json!(1000)),
            ("/collection/typeahead/option", json!("isSelected")),
            (
                "/collection/traversal/skip",
                json!({ "facet": "disabled", "is": "false" }),
            ),
        ];
        for (at, edit) in cases {
            let mut c = c.clone();
            set(&mut c, at, edit.clone());
            assert!(
                failures(&c, &v, &web()) > 0,
                "{name} {at} = {edit} survived"
            );
        }
        let mut no_typeahead = c.clone();
        no_typeahead["collection"]
            .as_object_mut()
            .unwrap()
            .remove("typeahead");
        assert!(failures(&no_typeahead, &v, &web()) > 0, "{name}");
    }
}

fn run_steps(name: &str, steps: Value) -> Vec<design_data_core::behavior::VectorResult> {
    let (c, v) = fixture(name);
    let mut vector = v[0].clone();
    vector["steps"] = steps;
    vector["expect"] = json!([{ "after": 1, "focused": 0 }]);
    run_vectors_with(
        &c,
        &patterns(),
        &[vector],
        RegistryData::embedded(),
        &all_capabilities(),
        Some(&web()),
        &[],
    )
}

#[test]
fn a_type_step_is_one_printable_character() {
    for bad in [json!(""), json!("ab"), json!("\n"), json!(1), json!(null)] {
        let r = run_steps("typeahead-menu", json!([{ "type": bad }]));
        let Status::Fail(f) = &r[0].status else {
            panic!("{bad} was accepted");
        };
        assert!(
            f.join(" ").contains("one printable character"),
            "{bad}: {f:?}"
        );
    }
    let r = run_steps("typeahead-menu", json!([{ "type": " " }]));
    assert!(
        !format!("{:?}", r[0].status).contains("printable"),
        "a space is printable"
    );
}

#[test]
fn a_type_step_on_a_collection_without_typeahead_does_nothing() {
    let (mut c, mut v) = fixture("typeahead-menu");
    c["collection"].as_object_mut().unwrap().remove("typeahead");
    v.truncate(1);
    v[0]["steps"] = json!([{ "type": "d" }]);
    v[0]["expect"] = json!([{ "after": 1, "focused": 0 }]);
    assert_eq!(failures(&c, &v, &web()), 0);
}

#[test]
fn check_contract_reports_a_bad_typeahead() {
    let (mut c, _) = fixture("typeahead-menu");
    assert!(check_contract(&c, &patterns(), None)
        .iter()
        .all(|i| i.contains("no `pins`")));
    c["collection"]["typeahead"]["option"] = json!("title");
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("item option 'title'"), "{issues}");
    c["collection"]["typeahead"] = json!({ "option": "label", "resetMs": 0 });
    let issues = check_contract(&c, &patterns(), None).join("\n");
    assert!(issues.contains("typeahead.resetMs`"), "{issues}");
}

/// A collection that is not a popup has no open state: `type` always searches it.
#[test]
fn typeahead_searches_a_collection_that_is_not_a_popup() {
    let (mut c, mut v) = fixture("typeahead-menu");
    for k in ["overlay", "relations", "transitions"] {
        c.as_object_mut().unwrap().remove(k);
    }
    for k in ["selectAndClose", "itemRole"] {
        c["collection"].as_object_mut().unwrap().remove(k);
    }
    v.truncate(1);
    v[0]["start"].as_object_mut().unwrap().remove("isOpen");
    v[0]["steps"] = json!([{ "type": "d" }]);
    v[0]["expect"] = json!([{ "after": 1, "focused": 5 }]);
    assert_eq!(failures(&c, &v, &web()), 0);
}
