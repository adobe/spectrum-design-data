// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The behavior state graph (`behavior::explore`) and the `Session` it is built on.

#![cfg(feature = "behavior-graph")]

use std::path::PathBuf;

use design_data_core::behavior::{
    all_capabilities, explore, run_vectors_traced, Graph, Limits, Model, Session, Status,
};
use design_data_core::graph::{BehaviorPatternRecord, TokenGraph};
use design_data_core::registry::RegistryData;
use serde_json::{json, Map, Value};

fn behaviors() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/behaviors")
}

fn contracts() -> Vec<Value> {
    TokenGraph::load_spec_behaviors(&behaviors())
        .unwrap()
        .into_iter()
        .map(|c| c.raw)
        .collect()
}

fn patterns() -> Vec<BehaviorPatternRecord> {
    TokenGraph::load_spec_behavior_patterns(&behaviors().join("patterns")).unwrap()
}

fn contract(name: &str) -> Value {
    contracts()
        .into_iter()
        .find(|c| c["component"] == name)
        .unwrap()
}

fn graph_with(contract: &Value, limits: Limits) -> Graph {
    let model = Model::new(contract, &patterns(), &contracts()).unwrap();
    explore(
        &model,
        RegistryData::embedded(),
        &all_capabilities(),
        limits,
    )
    .unwrap()
}

fn graph(name: &str) -> Graph {
    graph_with(&contract(name), Limits::default())
}

fn ids(g: &Graph) -> Vec<&str> {
    let mut v: Vec<&str> = g.nodes.iter().map(|n| n.id.as_str()).collect();
    v.sort_unstable();
    v
}

fn edge<'a>(
    g: &'a Graph,
    from: &str,
    to: &str,
    intent: &str,
) -> Option<&'a design_data_core::behavior::Edge> {
    g.edges
        .iter()
        .find(|e| e.from == from && e.to == to && e.intent == intent)
}

#[test]
fn checkbox_has_three_states_and_guarded_activate_edges() {
    let g = graph("checkbox");
    assert_eq!(ids(&g), ["checked", "indeterminate", "unchecked"]);
    assert!(!g.truncated);
    let guard = Some("disabled=false and readOnly=false".to_string());
    for (a, b) in [
        ("unchecked", "checked"),
        ("checked", "unchecked"),
        ("indeterminate", "checked"),
        ("indeterminate", "unchecked"),
    ] {
        let e = edge(&g, a, b, "activate").unwrap_or_else(|| panic!("no activate {a} -> {b}"));
        assert_eq!(e.guard, guard, "{a} -> {b}");
        assert_eq!(e.emit, ["change"]);
        assert_eq!(e.kind, "intent");
    }
    // The host sets isIndeterminate: a dashed edge into the mixed state.
    let host = edge(&g, "unchecked", "indeterminate", "isIndeterminate = true").unwrap();
    assert_eq!(host.kind, "host");
    assert!(g.start_ids().contains(&"unchecked"));
    // Same intent, same node, two targets: the label says which prior value decides it.
    let to_checked = edge(&g, "indeterminate", "checked", "activate").unwrap();
    let to_unchecked = edge(&g, "indeterminate", "unchecked", "activate").unwrap();
    assert_eq!(to_checked.when.as_deref(), Some("isSelected=false"));
    assert_eq!(to_unchecked.when.as_deref(), Some("isSelected=true"));
    assert_ne!(to_checked.label, to_unchecked.label);
    let host_checked = edge(&g, "indeterminate", "checked", "isIndeterminate = false").unwrap();
    assert_eq!(host_checked.when.as_deref(), Some("isSelected=true"));
    // An edge with one target carries no qualifier.
    assert_eq!(
        edge(&g, "unchecked", "checked", "activate").unwrap().when,
        None
    );
    let leaving: Vec<&str> = g
        .edges
        .iter()
        .filter(|e| e.from == "indeterminate")
        .map(|e| e.label.as_str())
        .collect();
    let distinct: std::collections::HashSet<&str> = leaving.iter().copied().collect();
    assert_eq!(
        distinct.len(),
        leaving.len(),
        "no two edges leaving indeterminate share a label"
    );
    // Interaction events are another layer: no node or edge carries them.
    assert!(g.edges.iter().all(|e| !e.intent.starts_with("press")
        && !e.intent.starts_with("pointer")
        && e.intent != "focus"));
    assert!(g.blocked.iter().any(|b| b.intent == "activate"));
}

#[test]
fn switch_is_a_two_state_toggle() {
    let g = graph("switch");
    assert_eq!(ids(&g), ["checked", "unchecked"]);
    assert!(edge(&g, "unchecked", "checked", "activate").is_some());
    assert!(edge(&g, "checked", "unchecked", "activate").is_some());
    assert!(g.edges.iter().all(|e| e.kind == "intent"));
}

#[test]
fn toast_times_out_only_when_auto_dismissible() {
    let g = graph("toast");
    assert_eq!(ids(&g), ["open=false", "open=true"]);
    let timeout = edge(&g, "open=true", "open=false", "timeout").unwrap();
    assert_eq!(
        timeout.guard.as_deref(),
        Some("open=true and autoDismissible=true")
    );
    assert!(edge(&g, "open=true", "open=false", "dismiss").is_some());

    // The same contract without the option has no timeout edge.
    let mut c = contract("toast");
    let t = c["transitions"].as_array_mut().unwrap();
    t.retain(|x| x["on"] != "timeout");
    let g = graph_with(&c, Limits::default());
    assert!(g.edges.iter().all(|e| e.intent != "timeout"));
    // And a contract whose option never turns on never reaches the guard.
    let mut c = contract("toast");
    c["transitions"][1]["guard"] = json!({ "facet": "autoDismissible", "is": "maybe" });
    let g = graph_with(&c, Limits::default());
    assert!(g.edges.iter().all(|e| e.intent != "timeout"));
    assert!(g.blocked.iter().any(|b| b.intent == "timeout"));
}

#[test]
fn radio_group_has_one_state_per_selected_item_and_wraps() {
    let g = graph("radio-group");
    assert_eq!(g.nodes.len(), 3);
    assert_eq!(
        ids(&g),
        [
            "[checked, unchecked, unchecked]",
            "[unchecked, checked, unchecked]",
            "[unchecked, unchecked, checked]"
        ]
    );
    let (a, b, c) = (
        "[checked, unchecked, unchecked]",
        "[unchecked, checked, unchecked]",
        "[unchecked, unchecked, checked]",
    );
    assert!(edge(&g, a, b, "navigate-next").is_some());
    assert!(edge(&g, c, a, "navigate-next").is_some(), "wraps forward");
    assert!(edge(&g, a, c, "navigate-previous").is_some(), "wraps back");
    assert!(g
        .edges
        .iter()
        .any(|e| e.item == Some(2) && e.intent == "activate" && e.from == a && e.to == c));
}

#[test]
fn exploration_is_deterministic() {
    for name in ["checkbox", "radio-group", "slider", "toast", "tabs"] {
        let a = serde_json::to_string(&graph(name)).unwrap();
        let b = serde_json::to_string(&graph(name)).unwrap();
        assert_eq!(a, b, "{name}");
        assert_eq!(graph(name).to_svg(), graph(name).to_svg(), "{name} svg");
    }
}

#[test]
fn a_limit_sets_truncated_and_says_so() {
    let c = contract("radio-group");
    let g = graph_with(
        &c,
        Limits {
            max_states: 2,
            max_depth: 12,
            ..Limits::default()
        },
    );
    assert!(g.truncated);
    assert!(g.nodes.len() <= 2);
    assert!(g.notes.iter().any(|n| n.starts_with("Truncated")));
    assert!(g.to_svg().contains("Truncated"));
    let g = graph_with(
        &contract("checkbox"),
        Limits {
            max_states: 200,
            max_depth: 0,
            ..Limits::default()
        },
    );
    assert!(g.truncated);
    assert_eq!(g.nodes.len(), 1);
    assert!(!graph("checkbox").truncated);
    // The cap holds for the start states too: checkbox has 4 (the guard options' combinations).
    let g = graph_with(
        &contract("checkbox"),
        Limits {
            max_states: 2,
            max_depth: 12,
            ..Limits::default()
        },
    );
    assert!(g.truncated);
    assert!(g.nodes.len() <= 2);
    assert!(g.notes.iter().any(|n| n.starts_with("Truncated")));
}

#[test]
fn a_range_is_bucketed_not_enumerated() {
    let g = graph("slider");
    assert!(g.nodes.len() <= 2);
    assert!(g.notes.iter().any(|n| n.contains("bucketed")));
    assert!(!g.truncated);
    // Unbucketed, the 101 values of the default range would not fit in 20 states.
    let small = Limits {
        max_states: 20,
        max_depth: 12,
        ..Limits::default()
    };
    assert!(!graph_with(&contract("slider"), small).truncated);
}

#[test]
fn every_contract_explores_within_the_default_limits() {
    for c in contracts() {
        let name = c["component"].as_str().unwrap().to_string();
        let model = Model::new(&c, &patterns(), &contracts()).unwrap();
        let g = explore(
            &model,
            RegistryData::embedded(),
            &all_capabilities(),
            Limits::default(),
        );
        let g = g.unwrap_or_else(|e| panic!("{name}: {e}"));
        eprintln!(
            "{name}: {} nodes, {} edges, truncated {}",
            g.nodes.len(),
            g.edges.len(),
            g.truncated
        );
    }
}

/// Replays every passing vector of `vectors` through a `Session` and compares each snapshot with
/// the traced run. Returns how many vectors it replayed.
fn replay(
    contract: &Value,
    vectors: &[Value],
    bindings: Option<&Value>,
    caps: &std::collections::HashSet<String>,
) -> usize {
    let (all, pats) = (contracts(), patterns());
    let registry = RegistryData::embedded();
    let traced = run_vectors_traced(contract, &pats, vectors, registry, caps, bindings, &all);
    let model = Model::new(contract, &pats, &all).unwrap();
    let name = contract["component"].as_str().unwrap_or("fixture");
    let mut n = 0;
    for (v, r) in vectors.iter().zip(&traced) {
        if let Status::Fail(reasons) = &r.status {
            panic!("{name} / {}: the vector fails: {reasons:?}", r.name);
        }
        let Some(t) = r.trace.as_ref().filter(|_| r.status == Status::Pass) else {
            continue;
        };
        let start: Map<String, Value> = v["start"].as_object().cloned().unwrap_or_default();
        let mut s = Session::new(&model, registry, caps, bindings, &start).unwrap();
        assert_eq!(s.snapshot(), t.start, "{name} / {}: start", r.name);
        let mut owned = Session::new_owned(
            &model,
            registry,
            std::sync::Arc::new(caps.clone()),
            bindings.map(|b| std::sync::Arc::new(b.clone())),
            &start,
        )
        .unwrap();
        assert_eq!(
            owned.snapshot(),
            t.start,
            "{name} / {}: owned start",
            r.name
        );
        let expects = v["expect"].as_array().cloned().unwrap_or_default();
        for (i, step) in v["steps"].as_array().unwrap().iter().enumerate() {
            let at = format!("{name} / {} step {}", r.name, i + 1);
            let raised = s.step(step).unwrap_or_else(|e| panic!("{at}: {e}"));
            let snap = s.snapshot();
            let owned_raised = owned
                .step(step)
                .unwrap_or_else(|e| panic!("{at}: owned: {e}"));
            assert_eq!(owned_raised, raised, "{at}: owned raised");
            assert_eq!(owned.snapshot(), snap, "{at}: owned snapshot");
            assert_eq!(snap.raised, raised, "{at}");
            assert_eq!(snap, t.steps[i], "{at}");
            // Judged against the vector's own recorded expectations, not a second implementation.
            for e in expects.iter().filter(|e| e["after"] == i as u64 + 1) {
                for (f, want) in e["facets"].as_object().into_iter().flatten() {
                    let want = want.as_str().map_or_else(|| want.to_string(), String::from);
                    assert_eq!(snap.facets[f], want, "{at}: {f}");
                }
                if let Some(want) = e["focus"].as_str() {
                    assert_eq!(snap.focus.as_deref(), Some(want), "{at}: focus");
                }
                if let Some(want) = e["focused"].as_u64() {
                    let got = snap.group.as_ref().map(|g| g.focused);
                    assert_eq!(got, Some(want as usize), "{at}: focused");
                }
                if v["emitOptions"] != "listed" {
                    if let Some(want) = e.get("emit") {
                        assert_eq!(&Value::Array(raised.clone()), want, "{at}: emit");
                    }
                }
                for (attr, want) in e["aria"].as_object().into_iter().flatten() {
                    let got = snap.aria.values().find_map(|a| a.get(attr)).cloned();
                    assert_eq!(got.flatten().as_deref(), want.as_str(), "{at}: {attr}");
                }
                // A tree's `aria-level`, `aria-expanded` on leaves and the like are computed by the
                // checker, not part of the trace: skip an item whose expectation names `aria-level`.
                for (i, want) in e["itemAria"].as_array().into_iter().flatten().enumerate() {
                    let item = &snap.group.as_ref().unwrap().items[i];
                    if want.get("aria-level").is_some() {
                        continue;
                    }
                    for (attr, want) in want.as_object().into_iter().flatten() {
                        if let Some(got) = item.aria.get(attr) {
                            assert_eq!(got.as_deref(), want.as_str(), "{at}: item {i} {attr}");
                        }
                    }
                }
            }
        }
        n += 1;
    }
    n
}

fn suite_files(dir: &std::path::Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            suite_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "json") {
            out.push(path);
        }
    }
    out.sort();
}

/// A `Session` stepped through a vector meets the vector's recorded expectations step by step
/// (the runner drives the same `Session`, so its traced snapshots agree too). Component suites and the web key suites (`bindings/web`, whose `input`
/// steps resolve through the real web key bindings, `axis` included) are all replayed.
#[test]
fn session_replays_every_vector_to_its_expectations() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/design-data-spec/conformance/behavior");
    let all = contracts();
    let every = all_capabilities();
    let web: Value = serde_json::from_str(
        &std::fs::read_to_string(behaviors().join("bindings/web.json")).unwrap(),
    )
    .unwrap();
    let web_caps: std::collections::HashSet<String> = web["capabilities"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|c| c.as_str().map(String::from))
        .filter(|c| every.contains(c))
        .collect();
    let (mut plain, mut keyed, mut with_input) = (0, 0, 0);
    let mut files = Vec::new();
    suite_files(&root, &mut files);
    for path in files {
        let suite: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        let vectors = suite["vectors"].as_array().cloned().unwrap_or_default();
        if let Some(component) = suite["component"].as_str() {
            let c = all.iter().find(|c| c["component"] == component).unwrap();
            let (inputs, rest): (Vec<Value>, Vec<Value>) = vectors.into_iter().partition(|v| {
                v["steps"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|s| s.get("input").is_some())
            });
            plain += replay(c, &rest, None, &every);
            with_input += replay(c, &inputs, Some(&web), &web_caps);
        } else if suite["platform"] == "web" {
            let role = suite["role"].as_str().unwrap();
            let on_items = suite["item"] == true;
            for c in &all {
                // The runner runs a key suite on the contracts whose first role is the suite's
                // (an `item` suite: the collection's item part).
                let item = c["collection"]["item"].clone();
                let owner = if !on_items {
                    Some(c.clone())
                } else if let Some(n) = item.as_str() {
                    all.iter().find(|x| x["component"] == n).cloned()
                } else {
                    item.is_object().then_some(item)
                };
                let first_role = owner.as_ref().and_then(|o| {
                    o["parts"]
                        .as_object()?
                        .values()
                        .find_map(|p| p["role"].as_str().map(String::from))
                });
                if first_role.as_deref() != Some(role) {
                    continue;
                }
                let scoped: Vec<Value> = vectors
                    .iter()
                    .filter(|v| {
                        v.get("component")
                            .and_then(Value::as_str)
                            .is_none_or(|n| c["component"] == n)
                    })
                    .cloned()
                    .collect();
                keyed += replay(c, &scoped, Some(&web), &web_caps);
            }
        }
    }
    // The fixtures with their own contract and bindings (grid keys carry an `axis`).
    let mut fixtures = 0;
    for dir in [
        "behavior-clock",
        "behavior-grid",
        "behavior-hierarchy",
        "behavior-overlay",
        "behavior-popup",
    ] {
        let mut files = Vec::new();
        suite_files(&root.join("..").join(dir), &mut files);
        for path in files {
            let f: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
            let vectors = f["vectors"].as_array().cloned().unwrap_or_default();
            let bindings = f.get("bindings").filter(|b| b.is_object()).or(Some(&web));
            fixtures += replay(&f["contract"], &vectors, bindings, &every);
        }
    }
    assert!(fixtures > 30, "replayed only {fixtures} fixture vectors");
    eprintln!("replayed {fixtures} fixture vectors, {plain} plain, {with_input} component input, {keyed} web key vectors");
    assert!(plain > 50, "replayed only {plain} vectors");
    assert!(keyed > 50, "replayed only {keyed} web key vectors");
}

#[test]
fn a_session_rejects_what_it_cannot_run() {
    let (all, pats) = (contracts(), patterns());
    let registry = RegistryData::embedded();
    let caps = all_capabilities();
    let c = contract("checkbox");
    let model = Model::new(&c, &pats, &all).unwrap();
    let mut s = Session::new(&model, registry, &caps, None, &Map::new()).unwrap();
    assert!(s.step(&json!({ "intent": "nope" })).is_err());
    assert!(s.step(&json!({})).is_err());
    assert!(s.step(&json!({ "item": 0, "intent": "activate" })).is_err());
    assert!(s
        .step(&json!({ "input": { "key": "Enter", "phase": "down" } }))
        .is_err());
    assert!(s.step(&json!({ "set": { "hovered": true } })).is_err());
    let start: Map<String, Value> = json!({ "items": [{}] }).as_object().unwrap().clone();
    assert!(Session::new(&model, registry, &caps, None, &start).is_err());
    let raised = s.step(&json!({ "intent": "activate" })).unwrap();
    assert_eq!(
        raised,
        vec![json!({ "change": { "isSelected": true, "isIndeterminate": false } })]
    );
    assert_eq!(s.snapshot().facets["checked"], "checked");
}

/// An `input` step goes through the platform's key bindings, as in a vector.
#[test]
fn a_session_resolves_an_input_step_through_the_bindings() {
    let (all, pats) = (contracts(), patterns());
    let registry = RegistryData::embedded();
    let caps = all_capabilities();
    let web: Value = serde_json::from_str(
        &std::fs::read_to_string(behaviors().join("bindings/web.json")).unwrap(),
    )
    .unwrap();
    let c = contract("checkbox");
    let model = Model::new(&c, &pats, &all).unwrap();
    let mut s = Session::new(&model, registry, &caps, Some(&web), &Map::new()).unwrap();
    s.step(&json!({ "input": { "key": "Space", "phase": "down" } }))
        .unwrap();
    assert!(s.snapshot().interaction["pressed"]);
    let raised = s
        .step(&json!({ "input": { "key": "Space", "phase": "up" } }))
        .unwrap();
    assert_eq!(raised.len(), 1);
    assert_eq!(s.snapshot().facets["checked"], "checked");
    let none = s
        .step(&json!({ "input": { "key": "Enter", "phase": "down" } }))
        .unwrap();
    assert!(none.is_empty(), "a key with no binding raises nothing");
}

#[test]
fn every_node_and_edge_has_its_id_in_the_svg() {
    // The hub highlights the current state and the last edge by these attributes.
    let mut checked = 0;
    for c in contracts() {
        let Ok(model) = Model::new(&c, &patterns(), &contracts()) else {
            continue;
        };
        let Ok(g) = explore(
            &model,
            RegistryData::embedded(),
            &all_capabilities(),
            Limits::default(),
        ) else {
            continue;
        };
        let svg = g.to_svg();
        for n in &g.nodes {
            let tag = format!("<rect data-node=\"{}\"", n.id);
            assert_eq!(
                svg.matches(&tag).count(),
                1,
                "{}: node {}",
                g.component,
                n.id
            );
            assert!(svg.contains(&format!("<text data-node=\"{}\"", n.id)));
        }
        for i in 0..g.edges.len() {
            assert_eq!(
                svg.matches(&format!("<path data-edge=\"{i}\" ")).count(),
                1,
                "{}: edge {i} path",
                g.component
            );
            assert!(
                svg.contains(&format!("<text data-edge=\"{i}\" ")),
                "{}: edge {i} label",
                g.component
            );
        }
        checked += 1;
    }
    assert!(checked > 20, "only {checked} contracts drawn");
}

fn interaction() -> Graph {
    graph_with(
        &contract("button"),
        Limits {
            interaction: true,
            ..Limits::default()
        },
    )
}

fn has_edge(g: &Graph, from: &str, to: &str, intent: &str) -> bool {
    g.edges
        .iter()
        .any(|e| e.from == from && e.to == to && e.intent == intent)
}

#[test]
fn the_interaction_layer_is_found_by_stepping_the_runner() {
    let g = interaction();
    let ids: Vec<&str> = g.nodes.iter().map(|n| n.id.as_str()).collect();
    assert_eq!(g.start_ids(), ["rest"]);
    assert_eq!(ids.len(), 8, "{ids:?}");
    assert!(!g.truncated);
    assert!(has_edge(&g, "rest", "focusVisible", "focus via keyboard"));
    assert!(has_edge(&g, "rest", "pressed", "press-start"));
    assert!(has_edge(&g, "rest", "hovered", "pointer-enter"));
    // Pointer focus draws no ring: from rest it changes nothing, from a ring it clears it.
    assert!(!g
        .edges
        .iter()
        .any(|e| e.from == "rest" && e.intent == "focus via pointer"));
    assert!(has_edge(&g, "focusVisible", "rest", "focus via pointer"));
    // press-end raises `press` only after press-start; without one nothing is drawn.
    let ends: Vec<_> = g.edges.iter().filter(|e| e.intent == "press-end").collect();
    assert!(!ends.is_empty());
    assert!(ends
        .iter()
        .all(|e| e.emit == ["press"] && e.from.contains("pressed")));
    assert!(!g
        .edges
        .iter()
        .any(|e| e.from == "rest" && e.intent == "press-end"));
}

#[test]
fn the_interaction_graph_is_deterministic_and_drawn_with_ids() {
    let (a, b) = (interaction(), interaction());
    assert_eq!(a, b);
    let svg = a.to_svg();
    assert_eq!(svg, b.to_svg());
    assert!(svg.contains("data-node=\"rest\""));
    assert!(svg.contains("data-edge="));
    assert_eq!(
        graph_with(&contract("button"), Limits::default()).component,
        "button"
    );
}

#[test]
fn a_via_qualified_transition_labels_its_own_guard() {
    let mut pats = patterns();
    let interactive = pats
        .iter_mut()
        .find(|p| p.pattern == "interactive")
        .unwrap();
    let t = interactive.raw["transitions"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|t| t["on"] == "focus" && t["via"] == "keyboard")
        .unwrap();
    t["guard"] = json!({ "facet": "hovered", "is": "true" });
    let model = Model::new(&contract("button"), &pats, &contracts()).unwrap();
    let g = explore(
        &model,
        RegistryData::embedded(),
        &all_capabilities(),
        Limits {
            interaction: true,
            ..Limits::default()
        },
    )
    .unwrap();
    let e = edge(
        &g,
        "hovered",
        "focusVisible + hovered",
        "focus via keyboard",
    )
    .unwrap();
    assert_eq!(e.guard.as_deref(), Some("hovered=true"));
    assert!(edge(&g, "rest", "focusVisible", "focus via keyboard").is_none());
}

#[test]
fn without_pointer_hover_nothing_is_hovered() {
    let mut caps = all_capabilities();
    caps.remove("pointer-hover");
    let model = Model::new(&contract("button"), &patterns(), &contracts()).unwrap();
    let g = explore(
        &model,
        RegistryData::embedded(),
        &caps,
        Limits {
            interaction: true,
            ..Limits::default()
        },
    )
    .unwrap();
    assert_eq!(g.nodes.len(), 4, "{:?}", ids(&g));
    assert!(!g.nodes.iter().any(|n| n.id.contains("hovered")));
    assert!(!g.edges.iter().any(|e| e.intent == "pointer-enter"));
    assert!(g.notes.iter().any(|n| n.contains("pointer-hover")));
}
