// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Shared helpers for the behavior contract rules (SPEC-118..120). All are warnings: no
//! component has a contract yet (spec/behavior-contract.md, "Expand, migrate, contract").

use std::collections::HashSet;

use serde_json::Value;

use crate::graph::{BehaviorRecord, TokenGraph};
use crate::registry::RegistryData;
use crate::report::{Diagnostic, Severity};

pub(crate) fn warning(
    rule_id: &str,
    b: &BehaviorRecord,
    instance_path: &str,
    message: String,
) -> Diagnostic {
    Diagnostic {
        file: b.file.clone(),
        token: None,
        rule_id: Some(rule_id.to_string()),
        severity: Severity::Warning,
        message,
        instance_path: Some(instance_path.to_string()),
        schema_path: None,
    }
}

/// Option names the component declares, or `None` when it is not loaded (rules skip then).
pub(crate) fn option_names(graph: &TokenGraph, b: &BehaviorRecord) -> Option<HashSet<String>> {
    let c = graph.components.iter().find(|c| c.name == b.component)?;
    Some(
        c.raw
            .get("options")
            .and_then(Value::as_object)
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default(),
    )
}

/// Anatomy part names the component declares, or `None` when it declares no anatomy.
pub(crate) fn part_names(graph: &TokenGraph, b: &BehaviorRecord) -> Option<HashSet<String>> {
    anatomy_of(graph, &b.component)
}

fn anatomy_of(graph: &TokenGraph, component: &str) -> Option<HashSet<String>> {
    let c = graph.components.iter().find(|c| c.name == component)?;
    let parts = c.raw.get("anatomy")?.as_array()?;
    Some(
        parts
            .iter()
            .filter_map(|p| p.get("name")?.as_str().map(String::from))
            .collect(),
    )
}

/// The alias of a composes entry with a `when` that the overlay's `initialFocus.part` names
/// (`alias.part`): the focus can dangle once that session is discarded.
pub(crate) fn focus_on_when_alias(b: &BehaviorRecord) -> Option<&str> {
    let (alias, _) = b
        .raw
        .pointer("/overlay/initialFocus/part")?
        .as_str()?
        .split_once('.')?;
    b.raw.get("composes")?.get(alias)?.get("when")?;
    Some(alias)
}

/// The component an alias of the contract's `composes` names.
pub(crate) fn composed_component<'a>(b: &'a BehaviorRecord, alias: &str) -> Option<&'a str> {
    b.raw
        .pointer("/composes")?
        .get(alias)?
        .get("component")?
        .as_str()
}

/// Why an `alias.part` reference does not resolve, or `None` when it does or cannot be judged (the
/// composed component is not loaded, or declares no anatomy; SPEC-118 flags a missing contract).
pub(crate) fn composed_part_problem(
    graph: &TokenGraph,
    b: &BehaviorRecord,
    alias: &str,
    part: &str,
) -> Option<String> {
    let Some(component) = composed_component(b, alias) else {
        return Some(format!(
            "names alias '{alias}', which `composes` does not declare"
        ));
    };
    anatomy_of(graph, component)
        .filter(|p| !p.contains(part))
        .map(|_| format!("is not an anatomy part of '{component}' (alias '{alias}')"))
}

/// The item contract of a group's `collection`: its flattened body and the option ids an item may
/// start with. A named item is another component's contract and options; an inline item (a
/// `collection: items` slot) lists its options in its own `state`.
pub(crate) struct Item {
    pub raw: Value,
    pub options: Option<HashSet<String>>,
}

pub(crate) fn collection_item(graph: &TokenGraph, b: &BehaviorRecord) -> Option<Item> {
    match b.raw.pointer("/collection/item")? {
        Value::String(name) => {
            let contract = graph.behaviors.iter().find(|c| &c.component == name)?;
            let options = graph.components.iter().find(|c| &c.name == name).map(|c| {
                c.raw
                    .get("options")
                    .and_then(Value::as_object)
                    .map(|o| o.keys().cloned().collect())
                    .unwrap_or_default()
            });
            Some(Item {
                raw: contract.raw.clone(),
                options,
            })
        }
        inline @ Value::Object(_) => Some(Item {
            options: Some(
                inline
                    .get("state")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(|s| s.as_str().map(String::from))
                    .collect(),
            ),
            raw: inline.clone(),
        }),
        _ => None,
    }
}

/// The `state` option ids a contract lists.
pub(crate) fn state_ids(b: &BehaviorRecord) -> HashSet<String> {
    b.raw
        .get("state")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str().map(String::from))
        .collect()
}

/// The values a facet may take in this contract: its own declaration, else the registry value
/// list of an interaction facet. `None` when the contract cannot read the facet.
pub(crate) fn facet_values(
    graph: &TokenGraph,
    b: &BehaviorRecord,
    registry: &RegistryData,
    name: &str,
) -> Option<HashSet<String>> {
    facet_values_of(graph, &b.raw, registry, name)
}

/// [`facet_values`] for a contract or pattern body: facets it declares or inherits from the
/// patterns it extends, else an interaction facet those patterns publish.
pub(crate) fn facet_values_of(
    graph: &TokenGraph,
    raw: &Value,
    registry: &RegistryData,
    name: &str,
) -> Option<HashSet<String>> {
    let declared = crate::behavior::flatten(raw, &graph.behavior_patterns)
        .ok()
        .and_then(|m| m.facets.get(name).cloned())
        .and_then(|f| {
            let mut ids: HashSet<String> = f.get("values")?.as_object()?.keys().cloned().collect();
            ids.extend(f.get("otherwise").and_then(Value::as_str).map(String::from));
            Some(ids)
        });
    if declared.is_some() {
        return declared;
    }
    registry
        .facet(name)
        .filter(|f| {
            f.interaction && (publishes(raw, name) || published_by_extended(graph, raw, name))
        })
        .map(|f| f.values.clone())
}

fn publishes(raw: &Value, facet: &str) -> bool {
    raw.get("publishes")
        .and_then(Value::as_array)
        .is_some_and(|a| a.iter().any(|v| v.as_str() == Some(facet)))
}

/// Whether a pattern this contract extends (transitively) publishes the interaction facet.
fn published_by_extended(graph: &TokenGraph, raw: &Value, facet: &str) -> bool {
    let mut seen: HashSet<String> = HashSet::new();
    let mut queue = extends_of(raw);
    while let Some(name) = queue.pop() {
        if !seen.insert(name.clone()) {
            continue;
        }
        if let Some(p) = graph.behavior_patterns.iter().find(|p| p.pattern == name) {
            if p.raw
                .get("publishes")
                .and_then(Value::as_array)
                .is_some_and(|a| a.iter().any(|v| v.as_str() == Some(facet)))
            {
                return true;
            }
            queue.extend(extends_of(&p.raw));
        }
    }
    false
}

/// The `extends` names of a contract or pattern.
pub(crate) fn extends_of(raw: &Value) -> Vec<String> {
    raw.get("extends")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str().map(String::from))
        .collect()
}

#[cfg(test)]
pub(crate) mod test_util {
    use std::path::PathBuf;

    use serde_json::{json, Value};

    use crate::graph::{BehaviorRecord, ComponentRecord, Layer, TokenGraph};

    pub type Case = (Box<dyn FnOnce(&mut Value)>, &'static str);

    /// A switch with options and anatomy, plus the given contracts.
    pub fn graph(contracts: Vec<Value>) -> TokenGraph {
        let mut g = TokenGraph::default();
        g.components.push(ComponentRecord {
            name: "switch".into(),
            file: PathBuf::from("dataset.json"),
            raw: json!({
                "name": "switch",
                "options": {
                    "isSelected": { "type": "boolean" },
                    "isDisabled": { "type": "boolean" }
                },
                "anatomy": [{ "name": "track" }, { "name": "handle" }]
            }),
            layer: Layer::Foundation,
        });
        g.behavior_patterns
            .push(crate::graph::BehaviorPatternRecord {
                pattern: "interactive".into(),
                file: PathBuf::from("behaviors/patterns/interactive.json"),
                raw: json!({
                    "pattern": "interactive",
                    "publishes": ["hovered", "pressed", "focusVisible"]
                }),
            });
        for raw in contracts {
            g.behaviors.push(BehaviorRecord {
                component: raw["component"].as_str().unwrap_or("switch").into(),
                file: PathBuf::from("behaviors/switch.json"),
                raw,
            });
        }
        g
    }

    /// A contract that passes every behavior rule, for tests to break one field at a time.
    pub fn good() -> Value {
        json!({
            "component": "switch",
            "extends": ["interactive"],
            "state": ["isSelected", "isDisabled"],
            "facets": {
                "checked": { "from": "isSelected", "values": { "unchecked": false, "checked": true } },
                "disabled": { "from": "isDisabled", "values": { "false": false, "true": true } }
            },
            "parts": { "track": { "role": "switch", "focus": "tab-stop", "press": "activate" } },
            "transitions": [{
                "on": "activate",
                "guard": { "facet": "disabled", "is": "false" },
                "do": { "toggle": "isSelected" },
                "emit": "change"
            }],
            "semantics": { "track": { "checked": { "ariaState": "aria-checked", "map": { "unchecked": "false", "checked": "true" } } } },
            "vectors": [{
                "name": "activate checks an unchecked switch",
                "start": { "isSelected": false },
                "steps": [{ "intent": "activate" }],
                "expect": [{ "after": 1, "facets": { "checked": "checked" } }]
            }]
        })
    }

    /// `graph` with a `calendar` component (parts `grid`, `cell`) and a bare contract for it.
    pub fn with_calendar(contracts: Vec<Value>) -> TokenGraph {
        let mut g = graph(contracts);
        g.components.push(ComponentRecord {
            name: "calendar".into(),
            file: PathBuf::from("dataset.json"),
            raw: json!({ "name": "calendar", "anatomy": [{ "name": "grid" }, { "name": "cell" }] }),
            layer: Layer::Foundation,
        });
        g.behaviors.push(BehaviorRecord {
            component: "calendar".into(),
            file: PathBuf::from("behaviors/calendar.json"),
            raw: json!({ "component": "calendar" }),
        });
        g
    }

    /// Makes the contract an overlay host that composes `calendar` as `calendar`.
    pub fn composing(c: &mut Value) {
        c["facets"]["open"] =
            json!({ "from": "isSelected", "values": { "false": false, "true": true } });
        c["overlay"] = json!({ "modal": false, "initialFocus": { "part": "calendar.grid" }, "restoreFocus": true });
        c["composes"] = json!({ "calendar": { "component": "calendar" } });
    }

    pub fn run(rule: &dyn crate::validate::rule::ValidationRule, g: &TokenGraph) -> Vec<String> {
        let exceptions = std::collections::HashSet::new();
        let ctx = crate::validate::rule::ValidationContext {
            graph: g,
            naming_exceptions: &exceptions,
            registry: crate::registry::RegistryData::embedded(),
            manifest: None,
        };
        rule.validate(&ctx).into_iter().map(|d| d.message).collect()
    }
}
