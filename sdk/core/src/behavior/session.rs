// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A public stepping API over the reference runner: one contract, one live run, one step at a
//! time. It is the runner's own `Run`, `Group` and key-binding code driven step by step (what
//! `run_vector` does for a vector), so a session and a vector cannot disagree on what a step does.
//! `run_vector` itself drives a [`Session`], so there is one copy of the step logic; the
//! `session_replays_every_vector_to_its_expectations` test checks a stepped session against each
//! vector's recorded `expect` blocks.
//!
//! ```ignore
//! let model = Model::new(&contract, &patterns, &contracts)?;
//! let mut s = Session::new(&model, registry, &caps, None, &start)?;
//! let raised = s.step(&json!({ "intent": "activate" }))?;
//! let now = s.snapshot();
//! ```

use std::collections::{BTreeMap, HashSet};
use std::sync::Arc;

use serde_json::{json, Map, Value};

use super::group::Group;
use super::{
    binding_axis, binding_intents, binds_key, child_of, composed_of, dispatch, flatten, holds,
    init_options, initial_focus, item_of, norm, part_role, raises_event, Children, ComposedTrace,
    Machine, Run, TraceStep, MAX_CLOCK_MS,
};
use crate::graph::BehaviorPatternRecord;
use crate::registry::RegistryData;

/// A contract flattened with the patterns it extends, plus its collection item contract: what a
/// [`Session`] runs against. Build it once, start as many sessions as needed.
pub struct Model {
    pub(super) machine: Arc<Machine>,
    pub(super) item: Option<Result<Arc<Machine>, String>>,
    pub(super) contract: Arc<Value>,
    /// The contracts it `composes`, by alias: each runs as its own session while its lifetime holds (its `when`, else `open` is true).
    pub(super) children: Children,
}

/// A value a run reads: borrowed for a run that lives within a scope, or shared (`Arc`) for one
/// that owns its inputs.
pub(super) enum Held<'a, T> {
    Ref(&'a T),
    Own(Arc<T>),
}

impl<T> Clone for Held<'_, T> {
    fn clone(&self) -> Self {
        match self {
            Held::Ref(r) => Held::Ref(r),
            Held::Own(a) => Held::Own(a.clone()),
        }
    }
}

impl<T> std::ops::Deref for Held<'_, T> {
    type Target = T;
    fn deref(&self) -> &T {
        match self {
            Held::Ref(r) => r,
            Held::Own(a) => a,
        }
    }
}

/// Each host transition `on` a bubbled `alias.event` names a composed alias that raises the event.
pub(super) fn check_bound(machine: &Machine, children: &Children) -> Result<(), String> {
    for t in &machine.transitions {
        let Some((alias, event)) = t
            .get("on")
            .and_then(Value::as_str)
            .and_then(|on| on.split_once('.'))
        else {
            continue;
        };
        let child = child_of(children, alias).ok_or_else(|| {
            format!(
                "a transition is on '{alias}.{event}', but the contract does not compose '{alias}'"
            )
        })?;
        if !child.raises(event) {
            return Err(format!(
                "a transition is on '{alias}.{event}', but the composed contract never raises '{event}'"
            ));
        }
    }
    Ok(())
}

impl Model {
    /// `contracts` are the contracts a `collection`'s named `item` and each `composes` component
    /// are looked up in (an inline `item` needs none). Fails when the contract extends a pattern
    /// that does not exist or composes a component with no contract.
    pub fn new(
        contract: &Value,
        patterns: &[BehaviorPatternRecord],
        contracts: &[Value],
    ) -> Result<Self, String> {
        Self::build(contract, patterns, contracts, 0)
    }

    pub(super) fn build(
        contract: &Value,
        patterns: &[BehaviorPatternRecord],
        contracts: &[Value],
        depth: usize,
    ) -> Result<Self, String> {
        let machine = flatten(contract, patterns)?;
        let children = composed_of(contract, patterns, contracts, depth)?;
        check_bound(&machine, &children)?;
        Ok(Model {
            machine: Arc::new(machine),
            item: item_of(contract, patterns, contracts).map(|r| r.map(Arc::new)),
            contract: Arc::new(contract.clone()),
            children,
        })
    }

    /// Whether the contract can raise the event (see [`raises_event`]).
    pub(super) fn raises(&self, event: &str) -> bool {
        raises_event(
            &self.machine,
            self.contract.get("collection"),
            self.item
                .as_ref()
                .and_then(|i| i.as_ref().ok())
                .map(|i| &**i),
            event,
        )
    }

    /// The contract's own `state` list: the options a session may start with.
    pub fn state(&self) -> &[String] {
        &self.machine.state
    }
}

/// One live run of a contract. `step` applies a vector step, `snapshot` reads the state.
pub struct Session<'a> {
    pub(super) m: Held<'a, Machine>,
    contract: Held<'a, Value>,
    bindings: Option<Held<'a, Value>>,
    pub(super) run: Run<'a>,
    pub(super) group: Option<Group<'a>>,
    pub(super) focus: Option<String>,
    last: (Value, Vec<Value>),
    children: Children,
    sessions: Vec<(String, Box<Session<'a>>)>,
    composed_start: Map<String, Value>,
}

impl<'a> Session<'a> {
    /// Starts a run. `start` is a vector's `start`: the options the run begins with, and for a
    /// `collection` contract `items` (one option set per item) and `focused`. `bindings` is the
    /// platform's key bindings file, which an `input` step needs. `capabilities` are the ones the
    /// run has (see `all_capabilities`).
    ///
    /// Errors (a message, never a panic): `items` on a contract with no `collection`, a
    /// collection with no item contract, an item option the item contract does not list, a
    /// `focused` index out of range, an environment property set to an unregistered value, an
    /// `overlay` with no `open` facet.
    pub fn new(
        model: &'a Model,
        registry: &'a RegistryData,
        capabilities: &'a HashSet<String>,
        bindings: Option<&'a Value>,
        start: &Map<String, Value>,
    ) -> Result<Self, String> {
        Self::from_parts(
            Held::Ref(&model.machine),
            Self::item_of(model),
            Held::Ref(&model.contract),
            registry,
            Held::Ref(capabilities),
            bindings.map(Held::Ref),
            &model.children,
            start,
        )
    }

    /// Starts a run that owns its inputs, so the session has no borrow to outlive: a host that
    /// keeps a session in a struct (a wasm player) needs no `unsafe`. It behaves exactly like
    /// [`Session::new`]: the model is shared (`Arc`), not copied. Chosen over making `Session`
    /// generic over `Borrow`, which would add a type parameter to `Run` and `Group` and to every
    /// caller; here `Session::new` and its signature are unchanged.
    pub fn new_owned(
        model: &Model,
        registry: &'static RegistryData,
        capabilities: Arc<HashSet<String>>,
        bindings: Option<Arc<Value>>,
        start: &Map<String, Value>,
    ) -> Result<Session<'static>, String> {
        Session::from_parts(
            Held::Own(model.machine.clone()),
            Session::item_of(model),
            Held::Own(model.contract.clone()),
            registry,
            Held::Own(capabilities),
            bindings.map(Held::Own),
            &model.children,
            start,
        )
    }

    fn item_of<'b>(model: &Model) -> Option<Result<Held<'b, Machine>, String>> {
        model.item.as_ref().map(|r| {
            r.as_ref()
                .map(|a| Held::Own(a.clone()))
                .map_err(Clone::clone)
        })
    }

    /// [`Session::new`] over the pieces of a [`Model`], so the vector runner can borrow them.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn from_parts(
        m: Held<'a, Machine>,
        item: Option<Result<Held<'a, Machine>, String>>,
        contract: Held<'a, Value>,
        registry: &'a RegistryData,
        capabilities: Held<'a, HashSet<String>>,
        bindings: Option<Held<'a, Value>>,
        children: &Children,
        start: &Map<String, Value>,
    ) -> Result<Self, String> {
        let mut start = start.clone();
        let group = match (start.get("items"), contract.get("collection")) {
            (None, _) => None,
            (Some(_), Some(_)) => {
                let item_m =
                    item.ok_or("the contract has a `collection`, but no item contract")??;
                Some(Group::new(
                    contract.clone(),
                    item_m,
                    registry,
                    capabilities.clone(),
                    &start,
                )?)
            }
            (Some(_), None) => {
                return Err("start lists `items`, but the contract has no `collection`".into())
            }
        };
        let composed_start = match start.remove("composed") {
            Some(Value::Object(o)) => o,
            None => Map::new(),
            Some(_) => return Err("start `composed` must be an object by alias".into()),
        };
        if let Some(a) = composed_start
            .keys()
            .find(|a| child_of(children, a).is_none())
        {
            return Err(format!(
                "start `composed` names '{a}', which the contract does not compose"
            ));
        }
        start.remove("items");
        start.remove("focused");
        let run = Run {
            m: m.clone(),
            registry,
            caps: capabilities,
            options: init_options(registry, start)?,
            interaction: m.published.iter().map(|p| (p.clone(), false)).collect(),
            depth: 0,
            in_group: false,
            pending: Vec::new(),
            position: None,
            axis: None,
            clock: 0,
        };
        let mut focus = None;
        if let Some(o) = contract.get("overlay") {
            if !m.facets.contains_key("open") {
                return Err("the contract has an `overlay`, but declares no facet `open`".into());
            }
            let virtual_focus = o.get("virtualFocus") == Some(&Value::Bool(true));
            focus = Some(if run.is_open() || virtual_focus {
                initial_focus(o, &m.parts, Some(children))?
            } else {
                "trigger".into()
            });
        }
        let open_bound = contract
            .get("composes")
            .and_then(Value::as_object)
            .is_some_and(|c| c.values().any(|e| e.get("when").is_none()));
        if open_bound && !m.facets.contains_key("open") {
            return Err("the contract `composes`, but declares no facet `open`".into());
        }
        let mut session = Session {
            m,
            contract,
            bindings,
            run,
            group,
            focus,
            last: (Value::Null, Vec::new()),
            children: children.clone(),
            sessions: Vec::new(),
            composed_start,
        };
        session.sync_composed()?;
        Ok(session)
    }

    /// Whether the composed `alias` lives now: its `when` guard over the host's facets, or while
    /// `open` is true for an entry with no `when`.
    fn lives(&self, alias: &str) -> Result<bool, String> {
        let when = self
            .contract
            .get("composes")
            .and_then(|c| c.get(alias))
            .and_then(|e| e.get("when"));
        match when {
            Some(g) => holds(g, &self.run.facets()),
            None => Ok(self.run.is_open()),
        }
    }

    /// Starts each composed session whose lifetime began and discards each whose lifetime ended.
    /// A new session starts from its `start.composed` entry (empty when there is none).
    fn sync_composed(&mut self) -> Result<(), String> {
        for (alias, model) in &self.children {
            let live = self.lives(alias)?;
            let present = self.sessions.iter().any(|(a, _)| a == alias);
            if !live {
                self.sessions.retain(|(a, _)| a != alias);
                continue;
            }
            if present {
                continue;
            }
            let child = Session::from_parts(
                Held::Own(model.machine.clone()),
                Session::item_of(model),
                Held::Own(model.contract.clone()),
                self.run.registry,
                self.run.caps.clone(),
                self.bindings.clone(),
                &model.children,
                self.composed_start
                    .get(alias)
                    .and_then(Value::as_object)
                    .unwrap_or(&Map::new()),
            )
            .map_err(|e| format!("composed '{alias}': {e}"))?;
            self.sessions.push((alias.clone(), Box::new(child)));
        }
        let children = &self.children;
        self.sessions
            .sort_by_key(|(a, _)| children.iter().position(|(c, _)| c == a));
        Ok(())
    }

    /// Whether the contract composes `alias`.
    pub(super) fn composes(&self, alias: &str) -> bool {
        child_of(&self.children, alias).is_some()
    }

    /// The live session of a composed contract, `None` while its lifetime has not begun.
    pub(super) fn composed_session(&self, alias: &str) -> Option<&Session<'a>> {
        self.sessions
            .iter()
            .find(|(a, _)| a == alias)
            .map(|(_, b)| &**b)
    }

    /// Applies one step and returns the events it raised. A step is one of the vector step forms:
    ///
    /// * `{ "intent": "activate", "via": "keyboard", "item": 1, "position": 0.5, "axis": "x" }`:
    ///   only `intent` is required. `item` addresses an item of a `collection`; `position` is the
    ///   0 to 1 logical position a `move` needs; `axis` names the `ranges` axis an `adjust` reads.
    /// * `{ "tick": { "ms": 1000 } }`: advances the clock and raises `timeout`.
    /// * `{ "input": { "key": "Enter", "phase": "down", "item": 1 } }`: resolved through the key
    ///   bindings given to [`Session::new`].
    ///   A key binding may name an `axis` (a grid's direction of travel, a `ranges` axis): the
    ///   step then runs on that axis, taken from the item's role binding or, for a key the item
    ///   role does not bind, from the group's.
    /// * `{ "set": { "isOpen": true } }`: the host changes the contract's own options (a prop
    ///   change, not an intent). It raises nothing, and it cannot set an interaction flag.
    /// * `{ "type": "b" }`: one printable character, the `typeahead` intent of a collection that
    ///   declares `typeahead`.
    ///
    /// Errors: the contract does not handle the intent, a step with no intent, an item that does
    /// not exist, an `input` step with no bindings or an unbound role, a clock past one day, a
    /// transition guard that reads a facet with no value. A failed step may leave the run
    /// part-way through it: start a new session instead of continuing.
    pub fn step(&mut self, s: &Value) -> Result<Vec<Value>, String> {
        self.step_at(s, None)
    }

    /// The one place a step is applied. `n` is the 1-based step number when a vector runs it: the
    /// messages then say "step n" and name the vector, as the runner reports them.
    pub(super) fn step_at(&mut self, s: &Value, n: Option<usize>) -> Result<Vec<Value>, String> {
        let target = s
            .get("in")
            .or_else(|| s.get("input").and_then(|i| i.get("in")))
            .and_then(Value::as_str);
        match target {
            Some(alias) => self.step_in(alias, s, n),
            None => self.apply(s, n),
        }
    }

    /// A step in the host itself.
    fn apply(&mut self, s: &Value, n: Option<usize>) -> Result<Vec<Value>, String> {
        let m = &*self.m;
        let overlay = self.contract.get("overlay");
        let (run, group) = (&mut self.run, &mut self.group);
        let at_step = |e: String| match n {
            Some(n) => format!("step {n}: {e}"),
            None => e,
        };
        let pick = |session: &str, vector: &str| match n {
            Some(n) => format!("step {n}{vector}"),
            None => session.to_string(),
        };
        run.position = s.get("position").and_then(Value::as_f64);
        run.axis = s.get("axis").and_then(Value::as_str).map(String::from);
        let was_open = overlay.is_some() && run.is_open();
        // An open that no `navigate-*` caused (a `set`, an item step) starts at the first item.
        if let Some(g) = group.as_mut() {
            g.edge_last = false;
            g.navigated = false;
        }
        let mut raised = if let (None, Some(set)) = (n, s.get("set")) {
            let set = set
                .as_object()
                .ok_or("`set` must be an object of options")?;
            for (name, v) in set {
                if m.published.contains(name) {
                    return Err(format!("`set` addresses '{name}', an interaction flag"));
                }
                run.options.insert(name.clone(), norm(v));
            }
            Vec::new()
        } else if let Some(tick) = s.get("tick") {
            let ms = tick
                .get("ms")
                .and_then(Value::as_u64)
                .filter(|ms| *ms >= 1)
                .ok_or_else(|| {
                    let got = tick.get("ms").unwrap_or(&Value::Null);
                    pick(
                        &format!("`tick.ms` must be a whole number of at least 1, got {got}"),
                        &format!(": `tick.ms` must be a whole number of at least 1, got {got}"),
                    )
                })?;
            run.clock = run.clock.saturating_add(ms);
            if run.clock > MAX_CLOCK_MS {
                return Err(pick(
                    &format!(
                        "the clock is at {} ms, past the {MAX_CLOCK_MS} ms a run may last",
                        run.clock
                    ),
                    &format!(
                        ": the clock is at {} ms, past the {MAX_CLOCK_MS} ms a vector may run",
                        run.clock
                    ),
                ));
            }
            dispatch(run, group, "timeout", None).map_err(at_step)?
        } else if let Some(typed) = s.get("type") {
            let ch = typed
                .as_str()
                .filter(|t| t.chars().count() == 1)
                .and_then(|t| t.chars().next())
                .filter(|c| !c.is_control())
                .ok_or_else(|| {
                    pick(
                        &format!("`type` must be one printable character, got {typed}"),
                        &format!(": `type` must be one printable character, got {typed}"),
                    )
                })?;
            match group.as_mut().filter(|g| g.has_typeahead()) {
                Some(g) if run.is_open() || !g.popup() => {
                    g.typeahead(&run.facets(), ch, run.clock).map_err(at_step)?
                }
                Some(_) => Vec::new(),
                None => dispatch(run, group, "typeahead", None).map_err(at_step)?,
            }
        } else if let Some(input) = s.get("input") {
            let field = |f: &str| input.get(f).and_then(Value::as_str).unwrap_or_default();
            let bindings = self.bindings.as_deref().ok_or_else(|| {
                pick(
                    "an `input` step needs key bindings, and the session has none",
                    " is an `input` step, but the run has no key bindings",
                )
            })?;
            let at = input
                .get("item")
                .and_then(Value::as_u64)
                .map(|a| a as usize);
            let role = match (at, &*group) {
                (Some(_), None) => {
                    return Err(pick(
                        "an `input` step addresses an item, but the run has no `items`",
                        " addresses an item, but the vector has no `items`",
                    ))
                }
                (Some(_), Some(g)) => g
                    .item_role(&run.facets())
                    .or_else(|| part_role(&g.item_machine().parts).map(String::from)),
                (None, _) => part_role(&m.parts).map(String::from),
            }
            .ok_or_else(|| {
                pick(
                    "an `input` step, but no part has a role",
                    " is an `input` step, but no part has a role",
                )
            })?;
            let role = role.as_str();
            if bindings.get("roles").and_then(|r| r.get(role)).is_none() {
                return Err(pick(
                    &format!("an `input` step, but the key bindings have no entry for role '{role}'"),
                    &format!(" is an `input` step, but the key bindings have no entry for role '{role}' (a mistyped role, or a role with no binding)"),
                ));
            }
            let mut key = field("key");
            let swap = match (&*group, m.range.as_ref().and_then(|r| r.get("mirror"))) {
                (Some(g), _) => g.mirrors(&run.facets()),
                (None, Some(guard)) => holds(guard, &run.facets()),
                _ => Ok(false),
            }
            .map_err(at_step)?;
            key = match (swap, key) {
                (true, "ArrowLeft") => "ArrowRight",
                (true, "ArrowRight") => "ArrowLeft",
                (_, k) => k,
            };
            let mut raised = Vec::new();
            let mut intents = binding_intents(bindings, role, key, field("phase"));
            let mut bound_axis = binding_axis(bindings, role, key);
            let mut at_group = false;
            if at.is_some() && !binds_key(bindings, role, key) {
                if let Some(c) = part_role(&m.parts) {
                    intents = binding_intents(bindings, c, key, field("phase"));
                    bound_axis = binding_axis(bindings, c, key);
                    at_group = true;
                }
            }
            if bound_axis.is_some() {
                run.axis = bound_axis;
            }
            for i in intents {
                let out = match (at, group.as_mut()) {
                    (Some(at), Some(g)) if !at_group => {
                        g.item_step(&run.facets(), at, &i, Some("keyboard"))
                    }
                    _ => dispatch(run, group, &i, Some("keyboard")),
                };
                raised.extend(out.map_err(at_step)?);
            }
            raised
        } else if let Some(at) = s.get("item").and_then(Value::as_u64) {
            let g = group.as_mut().ok_or_else(|| {
                pick(
                    "the step addresses an item, but the run has no `items`",
                    " addresses an item, but the vector has no `items`",
                )
            })?;
            let intent = s
                .get("intent")
                .and_then(Value::as_str)
                .ok_or_else(|| pick("the step has no intent", " has no intent"))?;
            g.item_step(
                &run.facets(),
                at as usize,
                intent,
                s.get("via").and_then(Value::as_str),
            )
            .map_err(at_step)?
        } else {
            let intent = s
                .get("intent")
                .and_then(Value::as_str)
                .ok_or_else(|| pick("the step has no intent", " has no intent"))?;
            dispatch(run, group, intent, s.get("via").and_then(Value::as_str)).map_err(at_step)?
        };
        if let Some((option, event)) = group.as_mut().and_then(Group::take_close) {
            if run.is_open() {
                run.options.insert(option.clone(), Value::Bool(false));
                raised.push(json!({ event: { option: false } }));
            }
        }
        if let Some(o) = overlay.filter(|o| o.get("virtualFocus") != Some(&Value::Bool(true))) {
            run.track_focus(&mut self.focus, o, was_open, &self.children)
                .map_err(at_step)?;
            if !was_open && run.is_open() && self.focus.as_deref() == Some("item") {
                if let Some(g) = group.as_mut() {
                    g.focus_on_open().map_err(at_step)?;
                }
            }
        }
        if let Some(g) = group.as_mut().filter(|g| g.popup() && !run.is_open()) {
            g.clear_typed();
        }
        if let Some(g) = group.as_mut().filter(|g| g.virtual_focus()) {
            // The host keeps the focus on its part; the popup's item is only virtually focused,
            // and only after an arrow key opened the popup. A closed popup has none.
            if !run.is_open() {
                g.active = false;
            } else if !was_open && g.navigated {
                g.focus_virtually().map_err(at_step)?;
            }
        }
        self.sync_composed().map_err(at_step)?;
        self.last = (s.clone(), raised.clone());
        Ok(raised)
    }

    /// A step `in` a composed session: the child applies it with its own transitions, bindings and
    /// group, and the events it raises reach the host prefixed with the alias. The host's own
    /// state and its one logical focus are untouched.
    fn step_in(&mut self, alias: &str, s: &Value, n: Option<usize>) -> Result<Vec<Value>, String> {
        let at_step = |e: String| match n {
            Some(n) => format!("step {n}: {e}"),
            None => e,
        };
        let child = self
            .sessions
            .iter_mut()
            .find(|(a, _)| a == alias)
            .map(|(_, c)| c)
            .ok_or_else(|| {
                at_step(format!(
                    "the step is `in` '{alias}', which is not an open composed session (a composed session lives while its lifetime holds)"
                ))
            })?;
        let mut raised = child.apply(s, n)?;
        for ev in &mut raised {
            if let Some(o) = ev.as_object_mut() {
                for (k, v) in std::mem::take(o) {
                    o.insert(format!("{alias}.{k}"), v);
                }
            }
        }
        // A host transition `on` a bubbled event runs right after it, in the order raised, and
        // what it raises follows that event.
        let mut all = Vec::new();
        for ev in raised {
            let name = ev.as_object().and_then(|o| o.keys().next().cloned());
            all.push(ev);
            // A bound transition that ended this session's lifetime discards it: the rest of
            // the step's bubbled events are listed but run no host transition.
            if let Some(name) = name.filter(|name| {
                self.composed_session(alias).is_some()
                    && self
                        .m
                        .transitions
                        .iter()
                        .any(|t| t.get("on").and_then(Value::as_str) == Some(name))
            }) {
                all.extend(self.apply(&json!({ "intent": name }), n)?);
            }
        }
        let raised = all;
        self.last = (s.clone(), raised.clone());
        Ok(raised)
    }

    /// The run's state now, as a trace step: the options, facets, interaction flags, ARIA state,
    /// logical focus and (for a collection) per-item state, with the last step and the events it
    /// raised (`null` and none before the first step). The same type `behavior test --trace` writes.
    pub fn snapshot(&self) -> TraceStep {
        use super::{aria_by_part, aria_state, axes_of};
        let m = &*self.m;
        let run = &self.run;
        let facets = run.facets();
        let group = self.group.as_ref().map(|g| g.trace(&facets));
        TraceStep {
            step: self.last.0.clone(),
            aria: aria_by_part(m, &run.options, &facets, None),
            axis_aria: axes_of(m)
                .into_iter()
                .map(|a| (a.to_string(), aria_state(m, &run.options, &facets, Some(a))))
                .collect::<BTreeMap<_, _>>(),
            options: run.options.clone(),
            interaction: run.interaction.clone(),
            facets,
            raised: self.last.1.clone(),
            focus: self.focus.clone(),
            group,
            composed: (!self.children.is_empty()).then(|| {
                ComposedTrace({
                    self.sessions
                        .iter()
                        .map(|(a, c)| (a.clone(), c.snapshot()))
                        .collect()
                })
            }),
        }
    }
}
