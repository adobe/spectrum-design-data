// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `behavior/<component>.json`: a component's conformance vectors with the trace core's
//! traced runner records for each, so the explorer replays them without a runner of its own,
//! and (`runner`) the contract and start state the browser runner (sdk/wasm-behavior) is built
//! from. `behavior/patterns.json` (every pattern file) and `behavior/bindings.json` (the key
//! platform's bindings, when there is one) are shared by all components. Each component also
//! gets `behavior/<component>.graph.json` and `.graph.svg`: its state graph, drawn at build.

use std::collections::BTreeMap;
use std::path::Path;

use design_data_core::behavior::{
    all_capabilities_in, explore, run_dir_reported, Limits, Model, Status,
};
use design_data_core::discovery::discover_json_files;
use design_data_core::graph::TokenGraph;
use design_data_core::registry::RegistryData;
use serde_json::{json, Map, Value};

/// The limits of the state graph written beside each contract (`behavior/<component>.graph.*`).
const GRAPH_MAX_STATES: usize = 200;
const GRAPH_MAX_DEPTH: usize = 12;

/// Where the contracts and suites are, and which platform's key suites to show (none: the
/// platform has no key bindings, so only intent vectors are written).
pub struct BehaviorSource<'a> {
    pub behaviors: &'a Path,
    pub suites: &'a Path,
    pub key_platform: Option<&'a str>,
}

/// One `(component, JSON)` per entry of `wanted` (`(file name, canonical name)`) that has a
/// contract and at least one vector.
pub fn behavior_files(
    src: &BehaviorSource,
    wanted: &[(String, String)],
) -> Result<Vec<(String, String)>, String> {
    let registry = src.behaviors.parent().map_or_else(
        || RegistryData::embedded_arc().clone(),
        |d| RegistryData::for_dataset(d).0,
    );
    let (results, registry_warnings) = run_dir_reported(
        src.behaviors,
        src.suites,
        None,
        None,
        &all_capabilities_in(&registry),
        true,
    )
    .map_err(|e| e.to_string())?;
    design_data_core::graph::report_registry_warnings(&registry_warnings);
    let contracts = TokenGraph::load_spec_behaviors(src.behaviors).map_err(|e| e.to_string())?;
    let mut sources: Vec<(Option<String>, Value)> = Vec::new();
    for path in discover_json_files(src.suites).map_err(|e| e.to_string())? {
        let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let suite: Value =
            serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
        let platform = suite
            .get("platform")
            .and_then(Value::as_str)
            .map(String::from);
        for v in suite["vectors"].as_array().into_iter().flatten() {
            sources.push((platform.clone(), v.clone()));
        }
    }
    let registry = &*registry;
    let pattern_records = TokenGraph::load_spec_behavior_patterns(&src.behaviors.join("patterns"))
        .map_err(|e| e.to_string())?;
    let patterns: Vec<Value> = pattern_records.iter().map(|p| p.raw.clone()).collect();
    // The interaction flags a pattern publishes get their state name even when no vector shows
    // them, so the live playground draws hover, down and keyboard focus.
    let published_names: BTreeMap<String, String> = patterns
        .iter()
        .flat_map(|p| p["publishes"].as_array().into_iter().flatten())
        .filter_map(Value::as_str)
        .filter_map(|k| Some((k.to_string(), registry.facet(k)?.state_name.clone()?)))
        .collect();
    let mut out = Vec::new();
    for (file, contract_name) in wanted {
        // Under a platform alias the contract may be the alias's or its target's.
        let Some(contract) = [file, contract_name]
            .iter()
            .find_map(|n| contracts.iter().find(|c| &&c.component == n))
        else {
            continue;
        };
        let contract_name = &contract.component;
        let mut state_names = published_names.clone();
        let mut vectors = Vec::new();
        for r in results.iter().filter(|r| &r.component == contract_name) {
            let traced: &[_] = r.trace.as_ref().map_or(&[], |t| &t.steps);
            let Some((platform, v)) = sources.iter().find(|(_, v)| {
                v["name"] == r.name.as_str()
                    && v["steps"].as_array().is_some_and(|s| {
                        s.len() >= traced.len() && traced.iter().zip(s).all(|(t, s)| &t.step == s)
                    })
            }) else {
                continue;
            };
            if platform.is_some() && platform.as_deref() != src.key_platform {
                continue;
            }
            let (status, reasons) = match &r.status {
                Status::Pass => ("pass", vec![]),
                Status::Fail(w) => ("fail", w.clone()),
                Status::NotApplicable(m) => ("not-applicable", m.clone()),
            };
            let steps: Vec<Value> = v["steps"]
                .as_array()
                .into_iter()
                .flatten()
                .enumerate()
                .map(|(i, step)| {
                    let expect: Vec<&Value> = v["expect"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter(|e| e["after"] == i + 1)
                        .collect();
                    let mut s = traced
                        .get(i)
                        .and_then(|t| serde_json::to_value(t).ok())
                        .unwrap_or_else(|| json!({ "step": step }));
                    for k in s["interaction"]
                        .as_object()
                        .into_iter()
                        .flatten()
                        .map(|(k, _)| k.clone())
                        .collect::<Vec<_>>()
                    {
                        if let Some(n) = registry.facet(&k).and_then(|f| f.state_name.clone()) {
                            state_names.insert(k, n);
                        }
                    }
                    s["expect"] = json!(expect);
                    strip(&mut s);
                    s
                })
                .collect();
            let mut doc = json!({
                "_start": v.get("start").filter(|s| s.is_object()).cloned().unwrap_or_else(|| json!({})),
                "name": r.name, "status": status, "reasons": reasons, "steps": steps,
                "start": r.trace.as_ref().and_then(|t| serde_json::to_value(&t.start).ok()).map(|mut s| { strip(&mut s); s }),
            });
            if let Some(n) = v.get("needs").filter(|n| !n.is_null()) {
                doc["needs"] = n.clone();
            }
            if let Some(p) = platform {
                doc["platform"] = json!(p);
            }
            vectors.push(doc);
        }
        // Intent vectors first, then the platform's key vectors; each group keeps suite order.
        vectors.sort_by_key(|v: &Value| v.get("platform").is_some());
        if vectors.is_empty() {
            continue;
        }
        // A collection needs items to start with: take the first vector that lists some.
        let start = vectors
            .iter()
            .find(|v| {
                contract.raw.get("collection").is_none() || v["_start"].get("items").is_some()
            })
            .unwrap_or(&vectors[0])["_start"]
            .clone();
        for v in &mut vectors {
            if let Some(m) = v.as_object_mut() {
                m.remove("_start");
            }
        }
        let items: Vec<&Value> = match contract.raw["collection"]["item"].as_str() {
            Some(n) => contracts
                .iter()
                .filter(|c| c.component == n)
                .map(|c| &c.raw)
                .collect(),
            None => Vec::new(),
        };
        let parts: Map<String, Value> = contract.raw["parts"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(k, p)| (k.clone(), p.get("role").cloned().unwrap_or(Value::Null)))
            .collect();
        let mut doc = json!({
            "component": file, "contract": contract_name, "parts": parts,
            "stateNames": state_names, "vectors": vectors,
            "runner": { "contract": contract.raw, "items": items, "start": start },
        });
        if src.key_platform.is_some() {
            doc["keyPlatform"] = json!(src.key_platform);
        }
        out.push((
            format!("behavior/{file}.json"),
            serde_json::to_string(&doc).map_err(|e| e.to_string())?,
        ));
        // The playground's state graph, found here so the browser runner carries no explorer. The
        // runner gets the same inputs (`runner.items`), so a contract it cannot build (one that
        // `composes` a component it is not given) has no graph either.
        let item_contracts: Vec<Value> = items.iter().map(|c| (*c).clone()).collect();
        if let Ok(model) = Model::new(&contract.raw, &pattern_records, &item_contracts) {
            let graph = explore(
                &model,
                registry,
                &all_capabilities_in(registry),
                Limits {
                    max_states: GRAPH_MAX_STATES,
                    max_depth: GRAPH_MAX_DEPTH,
                    ..Limits::default()
                },
            )
            .map_err(|e| format!("{file}: {e}"))?;
            out.push((
                format!("behavior/{file}.graph.json"),
                serde_json::to_string(&graph).map_err(|e| e.to_string())?,
            ));
            out.push((format!("behavior/{file}.graph.svg"), graph.to_svg()));
        }
    }
    if !out.is_empty() {
        out.push((
            "behavior/patterns.json".into(),
            serde_json::to_string(&patterns).map_err(|e| e.to_string())?,
        ));
        if let Some(p) = src.key_platform {
            let path = src.behaviors.join("bindings").join(format!("{p}.json"));
            let text =
                std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            let v: Value =
                serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
            out.push((
                "behavior/bindings.json".into(),
                serde_json::to_string(&v).map_err(|e| e.to_string())?,
            ));
        }
    }
    Ok(out)
}

/// Drop the fields a step left empty: they only cost bytes, and the page reads each as absent.
fn strip(step: &mut Value) {
    if let Some(m) = step.as_object_mut() {
        m.retain(|k, v| {
            k == "step"
                || !(v.is_null()
                    || v.as_array().is_some_and(Vec::is_empty)
                    || v.as_object().is_some_and(Map::is_empty))
        });
    }
}
