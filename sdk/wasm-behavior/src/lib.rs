// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The behavior runner in the browser: `design_data_core::behavior::{Model, Session, explore}`
//! over JSON the page already has (a contract, the patterns it extends, the platform key
//! bindings). No runner logic lives here: this crate parses JSON in and serializes JSON out.

use std::collections::HashSet;
use std::rc::Rc;

use design_data_core::behavior::{explore, Limits, Model, Session};
use design_data_core::graph::BehaviorPatternRecord;
use design_data_core::registry::RegistryData;
use serde_json::{Map, Value};
use wasm_bindgen::prelude::*;

fn js(e: impl ToString) -> JsError {
    JsError::new(&e.to_string())
}

fn parse(what: &str, json: &str) -> Result<Value, JsError> {
    serde_json::from_str(json).map_err(|e| js(format!("{what}: invalid JSON: {e}")))
}

fn caps_of(bindings: Option<&Value>) -> HashSet<String> {
    let all = RegistryData::for_behavior().capabilities();
    match bindings
        .and_then(|b| b.get("capabilities"))
        .and_then(Value::as_array)
    {
        Some(has) => has
            .iter()
            .filter_map(Value::as_str)
            .filter(|c| all.contains(*c))
            .map(String::from)
            .collect(),
        None => all.clone(),
    }
}

/// One component contract, flattened with the patterns it extends.
#[wasm_bindgen]
pub struct Behavior(Rc<Model>);

#[wasm_bindgen]
impl Behavior {
    /// `contract_json` is a behavior contract; `patterns_json` an array of the pattern files it
    /// extends (`behaviors/patterns/*.json`); `contracts_json` an array of the contracts a
    /// `collection`'s named `item` is looked up in (`[]` when there is none).
    #[wasm_bindgen(constructor)]
    pub fn new(
        contract_json: &str,
        patterns_json: &str,
        contracts_json: &str,
    ) -> Result<Behavior, JsError> {
        let patterns: Vec<BehaviorPatternRecord> = parse("patterns", patterns_json)?
            .as_array()
            .ok_or_else(|| js("patterns must be an array"))?
            .iter()
            .filter_map(|raw| {
                Some(BehaviorPatternRecord {
                    pattern: raw.get("pattern")?.as_str()?.to_string(),
                    file: Default::default(),
                    raw: raw.clone(),
                })
            })
            .collect();
        let contracts = parse("contracts", contracts_json)?
            .as_array()
            .ok_or_else(|| js("contracts must be an array"))?
            .clone();
        let contract = parse("contract", contract_json)?;
        if contract.as_object().is_none_or(|o| o.is_empty()) {
            return Err(js("contract must be a non-empty behavior contract object"));
        }
        let model = Model::new(&contract, &patterns, &contracts).map_err(js)?;
        Ok(Behavior(Rc::new(model)))
    }

    /// The contract's own `state` list (the options a session may start with) as JSON.
    pub fn state(&self) -> Result<String, JsError> {
        serde_json::to_string(self.0.state()).map_err(js)
    }

    /// The state graph as JSON (`design-data behavior graph --format json`).
    pub fn graph(&self, max_states: usize, max_depth: usize) -> Result<String, JsError> {
        serde_json::to_string(&self.explore(max_states, max_depth)?).map_err(js)
    }

    /// The state graph as a standalone `<svg>` (`design-data behavior graph --format svg`).
    #[wasm_bindgen(js_name = "graphSvg")]
    pub fn graph_svg(&self, max_states: usize, max_depth: usize) -> Result<String, JsError> {
        Ok(self.explore(max_states, max_depth)?.to_svg())
    }

    /// Starts a run. `start_json` is a vector's `start` (`{}` for none); `bindings_json` is a
    /// platform's key bindings file, which an `input` step needs (`undefined` for none).
    pub fn session(
        &self,
        start_json: &str,
        bindings_json: Option<String>,
    ) -> Result<Player, JsError> {
        let start: Map<String, Value> = match parse("start", start_json)? {
            Value::Object(m) => m,
            _ => return Err(js("start must be an object")),
        };
        let bindings = bindings_json
            .as_deref()
            .map(|b| parse("bindings", b))
            .transpose()?
            .map(Rc::new);
        let caps = Rc::new(caps_of(bindings.as_deref()));
        // SAFETY: the session borrows the model, the bindings and the capabilities, each kept
        // alive by an `Rc` stored in the returned `Player` (the borrows come from `Rc::as_ptr`,
        // so moving the `Rc` into `Player` does not invalidate them). The `'static` lifetime is
        // a lie that holds only while two things stay true: `Player` declares `session` first, so
        // it drops before everything it borrows (the field order is load-bearing, do not
        // reorder), and the `Session` never escapes `Player` (no method returns or exposes it).
        // A follow-up (an owning Session constructor) removes this unsafe.
        let session = unsafe {
            Session::new(
                &*Rc::as_ptr(&self.0),
                RegistryData::for_behavior(),
                &*Rc::as_ptr(&caps),
                bindings.as_ref().map(|b| &*Rc::as_ptr(b)),
                &start,
            )
        }
        .map_err(js)?;
        Ok(Player {
            session,
            _model: self.0.clone(),
            _bindings: bindings,
            _caps: caps,
        })
    }
}

impl Behavior {
    fn explore(
        &self,
        max_states: usize,
        max_depth: usize,
    ) -> Result<design_data_core::behavior::Graph, JsError> {
        explore(
            &self.0,
            RegistryData::for_behavior(),
            &caps_of(None),
            Limits {
                max_states,
                max_depth,
                ..Limits::default()
            },
        )
        .map_err(js)
    }
}

/// One live run. `step` applies a vector step form (see `Session::step`), `snapshot` reads the
/// state as a trace step.
#[wasm_bindgen]
pub struct Player {
    session: Session<'static>,
    _model: Rc<Model>,
    _bindings: Option<Rc<Value>>,
    _caps: Rc<HashSet<String>>,
}

#[wasm_bindgen]
impl Player {
    /// Applies one step and returns the events it raised as JSON. A failed step may leave the
    /// run part-way through it: start a new session instead of continuing.
    pub fn step(&mut self, step_json: &str) -> Result<String, JsError> {
        let raised = self.session.step(&parse("step", step_json)?).map_err(js)?;
        serde_json::to_string(&raised).map_err(js)
    }

    /// The run's state as a trace step (the `behavior test --trace json` shape), as JSON.
    pub fn snapshot(&self) -> Result<String, JsError> {
        serde_json::to_string(&self.session.snapshot()).map_err(js)
    }
}
