// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The state graph of a behavior contract, found by running it. A breadth-first search drives a
//! [`Session`] (the runner's own `Run`) over the contract's intents and, for the options the
//! host owns, prop changes; nothing here evaluates a transition itself. The graph is the contract's
//! behavior, not a re-reading of its transition table: an edge exists because a step moved the run.
//!
//! What a node is. A node is one combination of the values of the facets that the contract's own
//! transitions can move (the facets derived from an option a transition writes). Interaction
//! flags (`hovered`, `pressed`, `focusVisible`) are a separate layer and never part of a node,
//! and the events that move them are not explored. A collection is explored with
//! [`ITEMS`] items and a node is the items' facet values (the focus index is not part of a state).
//!
//! Options the contract never writes are not state. A boolean option that only guards a transition
//! (`isDisabled`, `isAutoDismissible`) is explored in every combination, so an edge appears when
//! some combination lets it fire and carries the guard it needs. A boolean the contract only ever
//! sets to a literal (`isIndeterminate`, `isOpen`) is owned by the host: the search also flips it,
//! drawn as a host edge. Numeric options (a `range`) are bucketed to min, mid and max.
//!
//! The search is bounded by [`Limits`]; when it stops early `truncated` is set.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde_json::{json, Map, Value};

use super::session::{Model, Session};
use super::{show, TraceStep, NAVIGATION};
use crate::registry::RegistryData;

/// Items a collection is explored with.
pub const ITEMS: usize = 3;

/// The intents the `interactive` pattern uses to move interaction flags: a separate layer.
const INTERACTION_ONLY: &[&str] = &[
    "focus",
    "blur",
    "press-start",
    "press-end",
    "press-cancel",
    "pointer-enter",
    "pointer-leave",
];

/// The most states the search keeps and the deepest it goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    pub max_states: usize,
    pub max_depth: usize,
    /// Explore the shared interaction layer (`hovered`, `pressed`, `focusVisible`) instead of the
    /// contract's own facets.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub interaction: bool,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            max_states: 200,
            max_depth: 12,
            interaction: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub id: String,
    pub label: String,
    /// A state the run can start in.
    pub start: bool,
    /// The contract's own facet values in this state.
    pub facets: BTreeMap<String, String>,
    /// A collection's per-item facet values, by item index.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<BTreeMap<String, String>>,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Edge {
    pub from: String,
    pub to: String,
    /// `intent`, or `host` (the app changed a prop; no intent fired).
    pub kind: String,
    /// `intent [guard] / emit`, the text an edge is drawn with.
    pub label: String,
    /// The intent, or for a host edge the change (`isOpen = true`).
    pub intent: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub axis: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guard: Option<String>,
    /// The value of the state options that decide where this edge goes, when the same intent
    /// leaves the same node to different nodes (`isSelected=false`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub when: Option<String>,
    pub emit: Vec<String>,
}

impl Graph {
    /// The ids of the states a run can start in.
    pub fn start_ids(&self) -> Vec<&str> {
        self.nodes
            .iter()
            .filter(|n| n.start)
            .map(|n| n.id.as_str())
            .collect()
    }
}

/// An intent the contract ignores unless its guard holds.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Blocked {
    pub intent: String,
    pub unless: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Graph {
    pub component: String,
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
    pub blocked: Vec<Blocked>,
    /// What the diagram leaves out or simplifies, in plain words.
    pub notes: Vec<String>,
    /// The search stopped at a limit: states past it are not in `nodes`.
    pub truncated: bool,
    pub limits: Limits,
}

struct Range {
    value: String,
    min: Option<String>,
    max: Option<String>,
    step: Option<String>,
}

/// What a machine's transitions say about the options they write.
#[derive(Default)]
struct Writes {
    all: BTreeSet<String>,
    user: BTreeSet<String>,
    ranges: Vec<Range>,
}

fn writes(m: &super::Machine) -> Writes {
    let mut w = Writes::default();
    let blocks = m.range.iter().chain(
        m.ranges
            .as_ref()
            .and_then(Value::as_object)
            .into_iter()
            .flat_map(|o| o.values()),
    );
    let names = |b: &Value, k: &str| b.get(k).and_then(Value::as_str).map(String::from);
    let blocks: Vec<&Value> = blocks.collect();
    for t in &m.transitions {
        for k in ["toggle", "choose"] {
            if let Some(o) = t.pointer(&format!("/do/{k}")).and_then(Value::as_str) {
                w.all.insert(o.into());
                w.user.insert(o.into());
            }
        }
        for (o, v) in t
            .pointer("/do/set")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            w.all.insert(o.clone());
            if !v.is_boolean() {
                w.user.insert(o.clone());
            }
        }
        if t.pointer("/do/adjust").is_some() {
            for b in &blocks {
                if let Some(value) = names(b, "value") {
                    w.all.insert(value.clone());
                    w.user.insert(value);
                }
            }
        }
    }
    for b in blocks {
        if let Some(value) = names(b, "value") {
            w.ranges.push(Range {
                value,
                min: names(b, "min"),
                max: names(b, "max"),
                step: names(b, "step"),
            });
        }
    }
    for p in &m.published {
        w.all.remove(p);
    }
    w
}

fn from_of(f: &Value) -> Vec<&str> {
    match f.get("from") {
        Some(Value::String(s)) => vec![s.as_str()],
        Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect(),
        _ => vec![],
    }
}

/// The facets (sorted) derived from an option in `written`.
fn facets_of(m: &super::Machine, written: &BTreeSet<String>) -> Vec<String> {
    let mut out: Vec<String> = m
        .facets
        .iter()
        .filter(|(name, _)| !m.published.contains(name))
        .filter(|(_, f)| from_of(f).iter().any(|o| written.contains(*o)))
        .map(|(n, _)| n.clone())
        .collect();
    out.sort();
    out
}

fn intents_of(m: &super::Machine) -> BTreeSet<String> {
    let handled = m
        .parts
        .values()
        .filter_map(|p| p.get("handles").and_then(Value::as_array))
        .flatten()
        .filter_map(Value::as_str);
    m.transitions
        .iter()
        .filter_map(|t| t.get("on").and_then(Value::as_str))
        .chain(handled)
        .filter(|i| !INTERACTION_ONLY.contains(i))
        .map(String::from)
        .collect()
}

fn guard_text(g: &Value) -> String {
    if let Some(f) = g.get("facet").and_then(Value::as_str) {
        return format!("{f}={}", g.get("is").and_then(Value::as_str).unwrap_or("?"));
    }
    let list = |k: &str, sep: &str| {
        g.get(k).and_then(Value::as_array).map(|a| {
            let parts: Vec<String> = a
                .iter()
                .map(|x| {
                    let t = guard_text(x);
                    if x.get("all").is_some() || x.get("any").is_some() {
                        format!("({t})")
                    } else {
                        t
                    }
                })
                .collect();
            parts.join(sep)
        })
    };
    if let Some(t) = list("all", " and ") {
        return t;
    }
    if let Some(t) = list("any", " or ") {
        return t;
    }
    if let Some(n) = g.get("not") {
        return format!("not ({})", guard_text(n));
    }
    g.to_string()
}

/// The transition that fires for `intent`, chosen as the runner chooses it (`Run::step_once`):
/// the first with a matching `on`, the same `via` as the step (none for most), capabilities the run has and a holding guard. Only
/// used to label an edge; what the step did comes from the run.
fn picked<'t>(
    m: &'t super::Machine,
    intent: &str,
    via: Option<&str>,
    caps: &HashSet<String>,
    facets: &BTreeMap<String, String>,
) -> Option<&'t Value> {
    m.transitions.iter().find(|t| {
        t.get("on").and_then(Value::as_str) == Some(intent)
            && t.get("via").and_then(Value::as_str) == via
            && t.get("needs")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .all(|c| caps.contains(c))
            && t.get("guard")
                .is_none_or(|g| super::holds(g, facets).unwrap_or(false))
    })
}

fn first_guard(m: &super::Machine, intent: &str) -> Option<String> {
    m.transitions
        .iter()
        .filter(|t| t.get("on").and_then(Value::as_str) == Some(intent))
        .find_map(|t| t.get("guard"))
        .map(guard_text)
}

struct Candidate {
    step: Value,
    intent: String,
    item: Option<usize>,
    axis: Option<String>,
    host: Option<(String, bool)>,
}

/// An intent, the axes it is tried on and the `move` positions it is tried at.
type IntentPlan = (String, Vec<Option<String>>, Vec<Option<f64>>);

struct Shape<'a> {
    model: &'a Model,
    ranges: Vec<Range>,
    facets: Vec<String>,
    item_facets: Vec<String>,
    host: Vec<String>,
    /// The options transitions write (but not a range's value): what a node's states differ in.
    ident: Vec<String>,
    config: Vec<String>,
    intents: Vec<IntentPlan>,
    item_intents: Vec<String>,
    items: bool,
}

fn shape(model: &Model) -> Result<Shape<'_>, String> {
    let m = &model.machine;
    let w = writes(m);
    let host: Vec<String> = w
        .all
        .iter()
        .filter(|o| !w.user.contains(*o))
        .cloned()
        .collect();
    let guards: String = m
        .transitions
        .iter()
        .filter_map(|t| t.get("guard"))
        .map(Value::to_string)
        .collect();
    let mut config: Vec<String> = m
        .state
        .iter()
        .filter(|o| !w.all.contains(*o))
        .filter(|o| {
            m.facets.iter().any(|(name, f)| {
                from_of(f) == [o.as_str()]
                    && f.get("values").and_then(Value::as_object).is_some_and(|v| {
                        !v.is_empty() && v.keys().all(|k| k == "true" || k == "false")
                    })
                    && guards.contains(&format!("\"facet\":\"{name}\""))
            })
        })
        .cloned()
        .collect();
    config.sort();
    let mut named = intents_of(m);
    if model.contract.get("collection").is_some() {
        named.extend(NAVIGATION.iter().map(|i| i.to_string()));
    }
    let intents = named
        .into_iter()
        .map(|i| {
            let ts: Vec<&Value> = m
                .transitions
                .iter()
                .filter(|t| t.get("on").and_then(Value::as_str) == Some(i.as_str()))
                .collect();
            let adjusts = ts.iter().any(|t| t.pointer("/do/adjust").is_some());
            let axes: Vec<Option<String>> = match (&m.ranges, adjusts) {
                (Some(r), true) => r
                    .as_object()
                    .into_iter()
                    .flat_map(|o| o.keys().map(|k| Some(k.clone())))
                    .collect(),
                _ => vec![None],
            };
            let by_position = ts
                .iter()
                .any(|t| t.pointer("/do/adjust/to").and_then(Value::as_str) == Some("position"));
            let positions = if by_position {
                vec![Some(0.0), Some(0.5), Some(1.0)]
            } else {
                vec![None]
            };
            (i, axes, positions)
        })
        .collect();
    let (item_facets, item_intents) = match &model.item {
        Some(Ok(im)) => {
            let iw = writes(im);
            (facets_of(im, &iw.all), intents_of(im).into_iter().collect())
        }
        Some(Err(e)) => return Err(e.clone()),
        None => (vec![], vec![]),
    };
    let ident: Vec<String> = w
        .all
        .iter()
        .filter(|o| !w.ranges.iter().any(|r| &r.value == *o))
        .cloned()
        .collect();
    Ok(Shape {
        model,
        facets: facets_of(m, &w.all),
        ranges: w.ranges,
        item_facets,
        host,
        ident,
        config,
        intents,
        item_intents,
        items: model.item.is_some(),
    })
}

fn bucket(options: &Map<String, Value>, r: &Range) -> Option<&'static str> {
    let num = |n: &Option<String>, default: f64| {
        n.as_ref()
            .map_or(Some(default), |n| options.get(n).and_then(Value::as_f64))
    };
    let (min, max) = (num(&r.min, 0.0)?, num(&r.max, 100.0)?);
    let v = options.get(&r.value).and_then(Value::as_f64)?;
    Some(if v <= min {
        "min"
    } else if v >= max {
        "max"
    } else {
        "mid"
    })
}

fn key(sh: &Shape, snap: &TraceStep) -> String {
    let mut options: BTreeMap<String, Value> = snap
        .options
        .iter()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    for r in &sh.ranges {
        if let Some(b) = bucket(&snap.options, r) {
            options.insert(r.value.clone(), json!(b));
        }
    }
    let group = snap.group.as_ref().map(|g| {
        let items: Vec<BTreeMap<String, Value>> = g
            .items
            .iter()
            .map(|i| {
                i.options
                    .iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect()
            })
            .collect();
        items
    });
    json!([options, group]).to_string()
}

fn node_of(sh: &Shape, component: &str, snap: &TraceStep) -> Node {
    let facets: BTreeMap<String, String> = sh
        .facets
        .iter()
        .filter_map(|f| snap.facets.get(f).map(|v| (f.clone(), v.clone())))
        .collect();
    let items: Vec<BTreeMap<String, String>> = snap
        .group
        .iter()
        .flat_map(|g| g.items.iter())
        .map(|i| {
            sh.item_facets
                .iter()
                .filter_map(|f| i.facets.get(f).map(|v| (f.clone(), v.clone())))
                .collect()
        })
        .collect();
    let mut parts: Vec<String> = Vec::new();
    let plain = |v: &String| v != "true" && v != "false";
    if facets.len() == 1 && facets.values().all(plain) {
        parts.extend(facets.values().cloned());
    } else {
        parts.extend(facets.iter().map(|(k, v)| format!("{k}={v}")));
    }
    if !sh.item_facets.is_empty() && !items.is_empty() {
        for f in &sh.item_facets {
            let vals: Vec<&str> = items
                .iter()
                .map(|i| i.get(f).map_or("?", String::as_str))
                .collect();
            let list = format!("[{}]", vals.join(", "));
            parts.push(if sh.item_facets.len() == 1 {
                list
            } else {
                format!("{f}={list}")
            });
        }
    }
    let label = if parts.is_empty() {
        component.to_string()
    } else {
        parts.join(", ")
    };
    Node {
        id: label.clone(),
        label,
        start: false,
        facets,
        items,
    }
}

fn candidates(sh: &Shape, snap: &TraceStep) -> Vec<Candidate> {
    let mut out = Vec::new();
    for (intent, axes, positions) in &sh.intents {
        for axis in axes {
            for position in positions {
                let mut step = json!({ "intent": intent });
                if let Some(a) = axis {
                    step["axis"] = json!(a);
                }
                if let Some(p) = position {
                    step["position"] = json!(p);
                }
                out.push(Candidate {
                    step,
                    intent: intent.clone(),
                    item: None,
                    axis: axis.clone(),
                    host: None,
                });
            }
        }
    }
    if sh.items {
        let n = snap.group.as_ref().map_or(0, |g| g.items.len());
        for i in 0..n {
            for intent in &sh.item_intents {
                out.push(Candidate {
                    step: json!({ "intent": intent, "item": i }),
                    intent: intent.clone(),
                    item: Some(i),
                    axis: None,
                    host: None,
                });
            }
        }
    }
    for o in &sh.host {
        let now = snap.options.get(o) == Some(&Value::Bool(true));
        out.push(Candidate {
            step: json!({ "set": { o: !now } }),
            intent: format!("{o} = {}", !now),
            item: None,
            axis: None,
            host: Some((o.clone(), !now)),
        });
    }
    out
}

struct State {
    start: Map<String, Value>,
    path: Vec<Value>,
    node: usize,
}

struct Search<'a> {
    sh: &'a Shape<'a>,
    registry: &'a RegistryData,
    caps: &'a HashSet<String>,
}

impl Search<'_> {
    fn session(&self, start: &Map<String, Value>, path: &[Value]) -> Result<Session<'_>, String> {
        let mut s = Session::new(self.sh.model, self.registry, self.caps, None, start)?;
        for p in path {
            s.step(p)?;
        }
        Ok(s)
    }
}

/// `intent [guard] / emit`, with `when` after the intent.
fn edge_label(e: &Edge) -> String {
    let mut label = e.intent.clone();
    if let Some(i) = e.item {
        label.push_str(&format!(" (item {i})"));
    }
    if let Some(a) = &e.axis {
        label.push_str(&format!(" ({a})"));
    }
    if let Some(w) = &e.when {
        label.push_str(&format!(" when {w}"));
    }
    if let Some(g) = &e.guard {
        label.push_str(&format!(" [{g}]"));
    }
    if !e.emit.is_empty() {
        label.push_str(&format!(" / {}", e.emit.join(", ")));
    }
    if e.kind == "host" {
        label = format!("host: {label}");
    }
    label
}

/// Where the same intent leaves a node for several nodes, the edges differ only in the options
/// the node does not show (indeterminate hides `isSelected`): each gets a `when` naming the
/// options that differ across its group. Then identical edges merge and labels are set.
fn finish_edges(raw: Vec<(Edge, BTreeMap<String, String>)>) -> Vec<Edge> {
    let group = |e: &Edge| {
        let mut base = e.clone();
        base.to = String::new();
        edge_label(&base)
    };
    let mut targets: HashMap<(String, String), BTreeSet<String>> = HashMap::new();
    let mut seen: HashMap<(String, String), Vec<&BTreeMap<String, String>>> = HashMap::new();
    for (e, src) in &raw {
        let k = (e.from.clone(), group(e));
        targets.entry(k.clone()).or_default().insert(e.to.clone());
        seen.entry(k).or_default().push(src);
    }
    let mut out: Vec<Edge> = Vec::new();
    let mut done: HashSet<String> = HashSet::new();
    for (e, src) in &raw {
        let k = (e.from.clone(), group(e));
        let mut e = e.clone();
        if targets[&k].len() > 1 {
            let all = &seen[&k];
            let differing: Vec<String> = src
                .iter()
                .filter(|(o, v)| all.iter().any(|other| other.get(*o) != Some(*v)))
                .map(|(o, v)| format!("{o}={v}"))
                .collect();
            if !differing.is_empty() {
                e.when = Some(differing.join(", "));
            }
        }
        e.label = edge_label(&e);
        if done.insert(format!("{}|{}|{}", e.from, e.to, e.label)) {
            out.push(e);
        }
    }
    out
}

fn intern(nodes: &mut Vec<Node>, at: &mut HashMap<String, usize>, n: Node) -> usize {
    *at.entry(n.id.clone()).or_insert_with(|| {
        nodes.push(n);
        nodes.len() - 1
    })
}

fn collection_start(model: &Model) -> Option<Map<String, Value>> {
    let col = model.contract.get("collection")?;
    let mut items: Vec<Map<String, Value>> = (0..ITEMS).map(|_| Map::new()).collect();
    let single = col.pointer("/choose/mode").and_then(Value::as_str) == Some("single")
        && col.pointer("/choose/allowsEmpty") != Some(&Value::Bool(true));
    if single {
        let option = model
            .item
            .as_ref()?
            .as_ref()
            .ok()?
            .transitions
            .iter()
            .find_map(|t| {
                t.pointer("/do/choose")
                    .and_then(Value::as_str)
                    .map(String::from)
            });
        if let Some(o) = option {
            items[0].insert(o, Value::Bool(true));
        }
    }
    let mut start = Map::new();
    start.insert(
        "items".into(),
        Value::Array(items.into_iter().map(Value::Object).collect()),
    );
    start.insert("focused".into(), json!(0));
    Some(start)
}

/// Explores `model`'s contract. Errors when no run can start (a contract that does not flatten,
/// an item contract that is missing).
pub fn explore(
    model: &Model,
    registry: &RegistryData,
    capabilities: &HashSet<String>,
    limits: Limits,
) -> Result<Graph, String> {
    if limits.interaction {
        return explore_interaction(model, registry, capabilities, limits);
    }
    let sh = shape(model)?;
    let component = model
        .contract
        .get("component")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let search = Search {
        sh: &sh,
        registry,
        caps: capabilities,
    };
    let mut notes: Vec<String> = Vec::new();
    let varied = sh.config.len().min(6);
    if sh.config.len() > varied {
        notes.push(format!(
            "Options {} are not varied: only the first six guard options are.",
            sh.config[varied..].join(", ")
        ));
    }
    let base = collection_start(model).unwrap_or_default();
    let numeric: Vec<Vec<Map<String, Value>>> = if sh.ranges.is_empty() {
        vec![vec![Map::new()]]
    } else {
        vec![[0, 50, 100]
            .into_iter()
            .map(|v| {
                let mut o = Map::new();
                for r in &sh.ranges {
                    for (n, x) in [(&r.min, 0), (&r.max, 100), (&r.step, 1)] {
                        if let Some(n) = n {
                            o.insert(n.clone(), json!(x));
                        }
                    }
                    o.insert(r.value.clone(), json!(v));
                }
                o
            })
            .collect()]
    };
    let mut starts: Vec<Map<String, Value>> = Vec::new();
    for mask in 0..(1usize << varied) {
        for num in &numeric[0] {
            let mut s = base.clone();
            for (i, o) in sh.config[..varied].iter().enumerate() {
                s.insert(o.clone(), Value::Bool(mask >> i & 1 == 1));
            }
            s.extend(num.clone());
            starts.push(s);
        }
    }

    let mut nodes: Vec<Node> = Vec::new();
    let mut node_at: HashMap<String, usize> = HashMap::new();
    let mut states: Vec<State> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut raw: Vec<(Edge, BTreeMap<String, String>)> = Vec::new();
    let mut raw_seen: HashSet<String> = HashSet::new();
    let mut blocked: BTreeSet<(String, String)> = BTreeSet::new();
    let mut errors: BTreeSet<String> = BTreeSet::new();
    let mut truncated = false;

    for start in starts {
        if states.len() >= limits.max_states {
            truncated = true;
            break;
        }
        let s = search.session(&start, &[])?;
        let snap = s.snapshot();
        let k = key(&sh, &snap);
        if !seen.insert(k) {
            continue;
        }
        let at = intern(&mut nodes, &mut node_at, node_of(&sh, &component, &snap));
        nodes[at].start = true;
        states.push(State {
            start,
            path: vec![],
            node: at,
        });
    }

    let mut next = 0;
    while next < states.len() {
        let (start, path, from) = {
            let s = &states[next];
            (s.start.clone(), s.path.clone(), s.node)
        };
        next += 1;
        let before = match search.session(&start, &path) {
            Ok(s) => s.snapshot(),
            Err(e) => {
                errors.insert(e);
                continue;
            }
        };
        let before_key = key(&sh, &before);
        for c in candidates(&sh, &before) {
            let mut s = match search.session(&start, &path) {
                Ok(s) => s,
                Err(e) => {
                    errors.insert(e);
                    continue;
                }
            };
            if let Err(e) = s.step(&c.step) {
                errors.insert(format!("{}: {e}", c.intent));
                continue;
            }
            let after = s.snapshot();
            let flat = &model.machine;
            let (transition, fires) = if c.host.is_some() {
                (None, true)
            } else if let Some(i) = c.item {
                match &model.item {
                    Some(Ok(im)) => {
                        let facets = before.group.as_ref().and_then(|g| g.items.get(i));
                        let facets = facets.map(|f| f.facets.clone()).unwrap_or_default();
                        let t = picked(im, &c.intent, None, capabilities, &facets);
                        if t.is_none() {
                            if let Some(g) = first_guard(im, &c.intent) {
                                blocked.insert((c.intent.clone(), g));
                            }
                        }
                        (t, t.is_some())
                    }
                    _ => (None, false),
                }
            } else if model.contract.get("collection").is_some()
                && NAVIGATION.contains(&c.intent.as_str())
            {
                (None, true)
            } else {
                let t = picked(flat, &c.intent, *via, capabilities, &before.facets);
                if t.is_none() {
                    if let Some(g) = first_guard(flat, &c.intent) {
                        blocked.insert((c.intent.clone(), g));
                    }
                }
                (t, t.is_some())
            };
            let emit: Vec<String> = after
                .raised
                .iter()
                .filter_map(|e| e.as_object().and_then(|o| o.keys().next().cloned()))
                .collect();
            let after_key = key(&sh, &after);
            if !fires || (after_key == before_key && emit.is_empty()) {
                continue;
            }
            let to = if seen.contains(&after_key) {
                None
            } else if path.len() + 1 > limits.max_depth || states.len() >= limits.max_states {
                truncated = true;
                continue;
            } else {
                seen.insert(after_key.clone());
                let mut p = path.clone();
                p.push(c.step.clone());
                let at = intern(&mut nodes, &mut node_at, node_of(&sh, &component, &after));
                states.push(State {
                    start: start.clone(),
                    path: p,
                    node: at,
                });
                Some(at)
            };
            let to = match to {
                Some(at) => at,
                None => intern(&mut nodes, &mut node_at, node_of(&sh, &component, &after)),
            };
            let guard = transition.and_then(|t| t.get("guard")).map(guard_text);
            let kind = if c.host.is_some() { "host" } else { "intent" };
            let src: BTreeMap<String, String> = sh
                .ident
                .iter()
                .map(|o| {
                    let v = before.options.get(o).cloned().unwrap_or(Value::Bool(false));
                    (o.clone(), show(&v))
                })
                .collect();
            let edge = Edge {
                from: nodes[from].id.clone(),
                to: nodes[to].id.clone(),
                kind: kind.into(),
                label: String::new(),
                intent: c.intent,
                item: c.item,
                axis: c.axis,
                guard,
                when: None,
                emit,
            };
            if raw_seen.insert(format!(
                "{}|{}|{}|{src:?}",
                edge.from,
                edge.to,
                edge_label(&edge)
            )) {
                raw.push((edge, src));
            }
        }
    }
    let edges = finish_edges(raw);

    if !sh.ranges.is_empty() {
        let names: Vec<&str> = sh.ranges.iter().map(|r| r.value.as_str()).collect();
        notes.push(format!(
            "Numeric option {} is bucketed to min, mid and max: one state stands for every value in a bucket.",
            names.join(", ")
        ));
    }
    if sh.items {
        notes.push(format!(
            "The collection is explored with {ITEMS} items. The focus index is not part of a state: a focus move shows only when it changes an item."
        ));
    }
    if !sh.config.is_empty() {
        notes.push(format!(
            "Guard-only options ({}) are explored in every combination; an edge shows the guard it needs.",
            sh.config[..varied].join(", ")
        ));
    }
    if edges.iter().any(|e| e.kind == "host") {
        notes.push("Dashed host edges are prop changes by the app, not intents.".into());
    }
    if !model.machine.published.is_empty() {
        notes.push(format!(
            "Interaction flags ({}) are a separate layer and are not drawn.",
            model.machine.published.join(", ")
        ));
    }
    for e in errors {
        notes.push(format!("Not explored: {e}."));
    }
    if truncated {
        notes.push(format!(
            "Truncated: the search stopped at {} states or {} steps deep, so some states are missing.",
            limits.max_states, limits.max_depth
        ));
    }
    Ok(Graph {
        component,
        nodes,
        edges,
        blocked: blocked
            .into_iter()
            .map(|(intent, unless)| Blocked { intent, unless })
            .collect(),
        notes,
        truncated,
        limits,
    })
}

/// The intents of the interaction layer, each with the way it arrives (`focus` is tried by
/// keyboard and by pointer: only the keyboard shows a focus ring).
const INTERACTION_STEPS: &[(&str, Option<&str>)] = &[
    ("focus", Some("keyboard")),
    ("focus", None),
    ("blur", None),
    ("press-start", None),
    ("press-end", None),
    ("press-cancel", None),
    ("pointer-enter", None),
    ("pointer-leave", None),
];

fn flags_label(flags: &BTreeMap<String, bool>) -> String {
    let on: Vec<&str> = flags
        .iter()
        .filter(|(_, v)| **v)
        .map(|(k, _)| k.as_str())
        .collect();
    if on.is_empty() {
        "rest".into()
    } else {
        on.join(" + ")
    }
}

fn flags_node(flags: &BTreeMap<String, bool>) -> Node {
    let label = flags_label(flags);
    Node {
        id: label.clone(),
        label,
        start: false,
        facets: flags
            .iter()
            .map(|(k, v)| (k.clone(), v.to_string()))
            .collect(),
        items: vec![],
    }
}

/// The graph of the interaction layer: the nodes are the combinations of the interaction flags
/// the run reaches from rest, the edges the events that move them. Found by stepping `model`'s
/// own run (a contract that extends `interactive`, such as `button`), not by reading the pattern.
fn explore_interaction(
    model: &Model,
    registry: &RegistryData,
    capabilities: &HashSet<String>,
    limits: Limits,
) -> Result<Graph, String> {
    let start = Map::new();
    let session = |path: &[Value]| -> Result<Session<'_>, String> {
        let mut s = Session::new(model, registry, capabilities, None, &start)?;
        for p in path {
            s.step(p)?;
        }
        Ok(s)
    };
    let rest = session(&[])?.snapshot().interaction;
    if rest.is_empty() {
        return Err("the contract publishes no interaction flags".into());
    }
    let mut nodes = vec![flags_node(&rest)];
    nodes[0].start = true;
    let mut seen: HashMap<String, usize> = HashMap::from([(nodes[0].id.clone(), 0)]);
    let mut paths: Vec<Vec<Value>> = vec![vec![]];
    let mut edges: Vec<Edge> = Vec::new();
    let mut truncated = false;
    let mut next = 0;
    while next < paths.len() {
        let path = paths[next].clone();
        let before = session(&path)?.snapshot();
        let from = flags_label(&before.interaction);
        next += 1;
        for (intent, via) in INTERACTION_STEPS {
            let mut step = json!({ "intent": intent });
            if let Some(v) = via {
                step["via"] = json!(v);
            }
            let mut s = session(&path)?;
            s.step(&step)?;
            let after = s.snapshot();
            let emit: Vec<String> = after
                .raised
                .iter()
                .filter_map(|e| e.as_object().and_then(|o| o.keys().next().cloned()))
                .collect();
            if after.interaction == before.interaction && emit.is_empty() {
                continue;
            }
            let to = flags_label(&after.interaction);
            if !seen.contains_key(&to) {
                if path.len() + 1 > limits.max_depth || nodes.len() >= limits.max_states {
                    truncated = true;
                    continue;
                }
                seen.insert(to.clone(), nodes.len());
                nodes.push(flags_node(&after.interaction));
                let mut p = path.clone();
                p.push(step.clone());
                paths.push(p);
            }
            let intent_text = match via {
                Some(v) => format!("{intent} via {v}"),
                None if *intent == "focus" => "focus via pointer".to_string(),
                None => intent.to_string(),
            };
            let guard = picked(&model.machine, intent, *via, capabilities, &before.facets)
                .and_then(|t| t.get("guard"))
                .map(guard_text);
            let mut edge = Edge {
                from: from.clone(),
                to,
                kind: "intent".into(),
                label: String::new(),
                intent: intent_text,
                item: None,
                axis: None,
                guard,
                when: None,
                emit,
            };
            edge.label = edge_label(&edge);
            if !edges
                .iter()
                .any(|e| e.from == edge.from && e.label == edge.label && e.to == edge.to)
            {
                edges.push(edge);
            }
        }
    }
    let mut notes = vec![format!(
        "The interaction layer every pointer or keyboard control shares ({}), explored on a {} run. A control's own state diagram does not draw it.",
        rest.keys().cloned().collect::<Vec<_>>().join(", "),
        model.contract.get("component").and_then(Value::as_str).unwrap_or("contract"),
    )];
    if !capabilities.contains("pointer-hover") {
        notes.push("This host has no pointer-hover capability, so hover is not drawn.".into());
    }
    notes.push("An event that changes no flag and raises nothing is not drawn (blur at rest, press-end without a press).".into());
    if truncated {
        notes.push(format!(
            "Truncated: the search stopped at {} states or {} steps deep, so some states are missing.",
            limits.max_states, limits.max_depth
        ));
    }
    Ok(Graph {
        component: "interaction".into(),
        nodes,
        edges,
        blocked: vec![],
        notes,
        truncated,
        limits,
    })
}
