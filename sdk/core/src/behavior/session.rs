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
//! The `session_matches_every_traced_vector` test replays every conformance vector through a
//! [`Session`] and compares each snapshot with the traced run.
//!
//! ```ignore
//! let model = Model::new(&contract, &patterns, &contracts)?;
//! let mut s = Session::new(&model, registry, &caps, None, &start)?;
//! let raised = s.step(&json!({ "intent": "activate" }))?;
//! let now = s.snapshot();
//! ```

use std::collections::{BTreeMap, HashSet};

use serde_json::{Map, Value};

use super::group::Group;
use super::{
    binding_axis, binding_intents, binds_key, dispatch, flatten, holds, init_options,
    initial_focus, item_of, norm, part_role, Machine, Run, TraceStep, MAX_CLOCK_MS,
};
use crate::graph::BehaviorPatternRecord;
use crate::registry::RegistryData;

/// A contract flattened with the patterns it extends, plus its collection item contract: what a
/// [`Session`] runs against. Build it once, start as many sessions as needed.
pub struct Model {
    pub(super) machine: Machine,
    pub(super) item: Option<Result<Machine, String>>,
    pub(super) contract: Value,
}

impl Model {
    /// `contracts` are the contracts a `collection`'s named `item` is looked up in (an inline
    /// `item` needs none). Fails when the contract extends a pattern that does not exist.
    pub fn new(
        contract: &Value,
        patterns: &[BehaviorPatternRecord],
        contracts: &[Value],
    ) -> Result<Self, String> {
        Ok(Model {
            machine: flatten(contract, patterns)?,
            item: item_of(contract, patterns, contracts),
            contract: contract.clone(),
        })
    }

    /// The contract's own `state` list: the options a session may start with.
    pub fn state(&self) -> &[String] {
        &self.machine.state
    }
}

/// One live run of a contract. `step` applies a vector step, `snapshot` reads the state.
pub struct Session<'a> {
    model: &'a Model,
    bindings: Option<&'a Value>,
    run: Run<'a>,
    group: Option<Group<'a>>,
    focus: Option<String>,
    last: (Value, Vec<Value>),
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
        let m = &model.machine;
        let mut start = start.clone();
        let group = match (start.get("items"), model.contract.get("collection")) {
            (None, _) => None,
            (Some(_), Some(col)) => {
                let item_m = model
                    .item
                    .as_ref()
                    .ok_or("the contract has a `collection`, but no item contract")?
                    .as_ref()
                    .map_err(Clone::clone)?;
                Some(Group::new(col, item_m, registry, capabilities, &start)?)
            }
            (Some(_), None) => {
                return Err("start lists `items`, but the contract has no `collection`".into())
            }
        };
        start.remove("items");
        start.remove("focused");
        let run = Run {
            m,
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
        if let Some(o) = model.contract.get("overlay") {
            if !m.facets.contains_key("open") {
                return Err("the contract has an `overlay`, but declares no facet `open`".into());
            }
            focus = Some(if run.is_open() {
                initial_focus(o, &m.parts)?
            } else {
                "trigger".into()
            });
        }
        Ok(Session {
            model,
            bindings,
            run,
            group,
            focus,
            last: (Value::Null, Vec::new()),
        })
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
    ///
    /// Errors: the contract does not handle the intent, a step with no intent, an item that does
    /// not exist, an `input` step with no bindings or an unbound role, a clock past one day, a
    /// transition guard that reads a facet with no value. A failed step may leave the run
    /// part-way through it: start a new session instead of continuing.
    pub fn step(&mut self, s: &Value) -> Result<Vec<Value>, String> {
        let m = &self.model.machine;
        let overlay = self.model.contract.get("overlay");
        let (run, group) = (&mut self.run, &mut self.group);
        run.position = s.get("position").and_then(Value::as_f64);
        run.axis = s.get("axis").and_then(Value::as_str).map(String::from);
        let was_open = overlay.is_some() && run.is_open();
        let raised = if let Some(set) = s.get("set") {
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
                    format!(
                        "`tick.ms` must be a whole number of at least 1, got {}",
                        tick.get("ms").unwrap_or(&Value::Null)
                    )
                })?;
            run.clock = run.clock.saturating_add(ms);
            if run.clock > MAX_CLOCK_MS {
                return Err(format!(
                    "the clock is at {} ms, past the {MAX_CLOCK_MS} ms a run may last",
                    run.clock
                ));
            }
            dispatch(run, group, "timeout", None)?
        } else if let Some(input) = s.get("input") {
            let field = |f: &str| input.get(f).and_then(Value::as_str).unwrap_or_default();
            let bindings = self
                .bindings
                .ok_or("an `input` step needs key bindings, and the session has none")?;
            let at = input
                .get("item")
                .and_then(Value::as_u64)
                .map(|a| a as usize);
            let role = match (at, &*group) {
                (Some(_), None) => {
                    return Err(
                        "an `input` step addresses an item, but the run has no `items`".into(),
                    )
                }
                (Some(_), Some(g)) => part_role(&g.item_machine().parts),
                (None, _) => part_role(&m.parts),
            }
            .ok_or("an `input` step, but no part has a role")?;
            if bindings.get("roles").and_then(|r| r.get(role)).is_none() {
                return Err(format!(
                    "an `input` step, but the key bindings have no entry for role '{role}'"
                ));
            }
            let mut key = field("key");
            let swap = match (&*group, m.range.as_ref().and_then(|r| r.get("mirror"))) {
                (Some(g), _) => g.mirrors(&run.facets()),
                (None, Some(guard)) => holds(guard, &run.facets()),
                _ => Ok(false),
            }?;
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
                raised.extend(match (at, group.as_mut()) {
                    (Some(at), Some(g)) if !at_group => {
                        g.item_step(&run.facets(), at, &i, Some("keyboard"))?
                    }
                    _ => dispatch(run, group, &i, Some("keyboard"))?,
                });
            }
            raised
        } else if let Some(at) = s.get("item").and_then(Value::as_u64) {
            let g = group
                .as_mut()
                .ok_or("the step addresses an item, but the run has no `items`")?;
            let intent = s
                .get("intent")
                .and_then(Value::as_str)
                .ok_or("the step has no intent")?;
            g.item_step(
                &run.facets(),
                at as usize,
                intent,
                s.get("via").and_then(Value::as_str),
            )?
        } else {
            let intent = s
                .get("intent")
                .and_then(Value::as_str)
                .ok_or("the step has no intent")?;
            dispatch(run, group, intent, s.get("via").and_then(Value::as_str))?
        };
        if let Some(o) = overlay {
            run.track_focus(&mut self.focus, o, was_open)?;
        }
        self.last = (s.clone(), raised.clone());
        Ok(raised)
    }

    /// The run's state now, as a trace step: the options, facets, interaction flags, ARIA state,
    /// logical focus and (for a collection) per-item state, with the last step and the events it
    /// raised (`null` and none before the first step). The same type `behavior test --trace` writes.
    pub fn snapshot(&self) -> TraceStep {
        use super::{aria_by_part, aria_state, axes_of};
        let m = &self.model.machine;
        let run = &self.run;
        let facets = run.facets();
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
            group: self.group.as_ref().map(Group::trace),
        }
    }
}
