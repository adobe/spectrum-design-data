// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-118: behavior-references-resolve
//!
//! Warning. A behavior contract names things the rest of the dataset declares: its component
//! and the `state` options exist, each facet derives from a `state` option and is a registered
//! facet whose values are registry values, and each `parts` and `semantics` key is an anatomy
//! part. The same holds for the `parts` and `semantics` of an inline collection item (its parts
//! are anatomy parts; a semantic exposes a facet the item declares, a copied option it lists in
//! its `state`). A `composes` entry names a component that has a contract and closes no cycle, and
//! an `initialFocus` part is an anatomy part of the contract or an `alias.part` of a composed
//! contract. Skipped for a component that is not loaded.

use serde_json::Value;

use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::behavior_util::{
    composed_part_problem, extends_of, facet_values, facet_values_of, option_names, part_names,
    state_ids, warning,
};

pub struct Rule;

/// Whether the contract of `component`, or one it composes in turn, composes `target`.
fn composes_back(graph: &crate::graph::TokenGraph, component: &str, target: &str) -> bool {
    let mut seen = std::collections::HashSet::new();
    let mut todo = vec![component];
    while let Some(c) = todo.pop() {
        if c == target {
            return true;
        }
        if !seen.insert(c) {
            continue;
        }
        for b in graph.behaviors.iter().filter(|b| b.component == c) {
            todo.extend(
                b.raw
                    .get("composes")
                    .and_then(Value::as_object)
                    .into_iter()
                    .flat_map(|o| o.values())
                    .filter_map(|v| v.get("component")?.as_str()),
            );
        }
    }
    false
}

/// The slot of the component a `collection` names, then its item and the facets its `choose` and
/// `selectOnMove` read.
fn check_collection(
    ctx: &ValidationContext<'_>,
    b: &crate::graph::BehaviorRecord,
    col: &Value,
    problem: &mut dyn FnMut(&str, String),
) {
    let component = ctx.graph.components.iter().find(|c| c.name == b.component);
    let slot = col.get("slot").and_then(Value::as_str).unwrap_or_default();
    let decl = component.and_then(|c| {
        c.raw
            .get("slots")
            .and_then(Value::as_array)?
            .iter()
            .find(|s| s.get("name").and_then(Value::as_str) == Some(slot))
    });
    if component.is_some() && decl.is_none() {
        problem(
            "/collection/slot",
            format!("names slot '{slot}' in `collection`, which the component does not declare"),
        );
    }
    match col.get("item") {
        Some(Value::String(item)) => {
            if !ctx.graph.behaviors.iter().any(|c| &c.component == item) {
                problem(
                    "/collection/item",
                    format!("names item '{item}' in `collection`, which has no behavior contract"),
                );
            }
            let accepted = decl
                .and_then(|d| d.get("accepts").and_then(Value::as_array))
                .is_some_and(|a| a.iter().any(|x| x.as_str() == Some(item)));
            if decl.is_some_and(|d| d.get("accepts").is_some()) && !accepted {
                problem(
                    "/collection/item",
                    format!(
                        "names item '{item}' in `collection`, which slot '{slot}' does not accept"
                    ),
                );
            }
        }
        Some(Value::Object(_)) => {
            if decl.is_some_and(|d| d.get("collection").is_none()) {
                problem(
                    "/collection/item",
                    format!("has an inline item in `collection`, but slot '{slot}' is not a `collection` slot"),
                );
            }
        }
        _ => {}
    }
    for (path, values) in [
        (
            "/collection/choose/mode",
            &["none", "single", "multiple"][..],
        ),
        ("/collection/choose/allowsEmpty", &["true", "false"][..]),
        ("/collection/traversal/selectOnMove", &["true", "false"][..]),
    ] {
        let Some(facet) = col
            .pointer(&path["/collection".len()..])
            .and_then(|v| v.get("facet"))
            .and_then(Value::as_str)
        else {
            continue;
        };
        match facet_values(ctx.graph, b, ctx.registry, facet) {
            None => problem(
                path,
                format!(
                    "reads facet '{facet}' in `collection`, which the contract does not declare"
                ),
            ),
            Some(have) => {
                for v in have.iter().filter(|v| !values.contains(&v.as_str())) {
                    problem(
                        path,
                        format!("reads facet '{facet}' in `collection`, whose value '{v}' is not one of {values:?}"),
                    );
                }
            }
        }
    }
}

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-118"
    }

    fn name(&self) -> &'static str {
        "behavior-references-resolve"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for b in &ctx.graph.behaviors {
            let mut problem = |path: &str, msg: String| {
                out.push(warning(
                    self.id(),
                    b,
                    path,
                    format!("Behavior contract of '{}' {msg}", b.component),
                ));
            };
            for name in extends_of(&b.raw) {
                if !ctx
                    .graph
                    .behavior_patterns
                    .iter()
                    .any(|p| p.pattern == name)
                {
                    problem(
                        "/extends",
                        format!("extends '{name}', which is not a pattern in behaviors/patterns/"),
                    );
                }
            }
            if !ctx.graph.components.is_empty()
                && !ctx.graph.components.iter().any(|c| c.name == b.component)
            {
                problem(
                    "/component",
                    "names a component that is not declared".into(),
                );
                continue;
            }
            let options = option_names(ctx.graph, b);
            let state = state_ids(b);
            if let Some(options) = &options {
                for s in b
                    .raw
                    .get("state")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    if let Some(s) = s.as_str().filter(|s| {
                        !options.contains(*s) && ctx.registry.environment_property(s).is_none()
                    }) {
                        problem(
                            "/state",
                            format!("lists '{s}', which is not an option of the component or a registered environment property"),
                        );
                    }
                }
            }
            for i in b
                .raw
                .get("intents")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .filter(|i| !ctx.registry.intents().contains(*i))
            {
                problem(
                    "/intents",
                    format!("lists intent '{i}', which is not in the intents registry"),
                );
            }
            if let Some(col) = b.raw.get("collection") {
                check_collection(ctx, b, col, &mut problem);
            }
            let own = crate::behavior::flatten(&b.raw, &ctx.graph.behavior_patterns).ok();
            for (name, facet) in own.iter().flat_map(|m| m.facets.iter()) {
                let path = format!("/facets/{name}");
                let Some(registered) = ctx.registry.facet(name) else {
                    problem(
                        &path,
                        format!("declares facet '{name}', which is not in the facets registry"),
                    );
                    continue;
                };
                let sources = match facet.get("from") {
                    Some(Value::String(s)) => vec![s.as_str()],
                    Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect(),
                    _ => vec![],
                };
                for s in sources.iter().filter(|s| !state.contains(**s)) {
                    problem(
                        &path,
                        format!("derives facet '{name}' from '{s}', which is not in `state`"),
                    );
                }
                let values = facet.get("values").and_then(Value::as_object);
                if let Some(o) = facet.get("otherwise").and_then(Value::as_str) {
                    if values.is_some_and(|v| v.contains_key(o)) {
                        problem(
                            &path,
                            format!("gives facet '{name}' `otherwise` '{o}', which `values` already lists"),
                        );
                    }
                }
                if sources.len() > 1 && values.is_some_and(|v| v.values().any(Value::is_array)) {
                    problem(
                        &path,
                        format!("gives facet '{name}' an any-of list, which needs a single source option"),
                    );
                }
                for v in facet_values(ctx.graph, b, ctx.registry, name)
                    .into_iter()
                    .flatten()
                {
                    if !registered.values.contains(&v) {
                        problem(&path, format!("gives facet '{name}' the value '{v}', which the facets registry does not list"));
                    }
                }
            }
            if let Some(parts) = part_names(ctx.graph, b) {
                for key in ["parts", "semantics"] {
                    for part in b
                        .raw
                        .get(key)
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys())
                    {
                        if !parts.contains(part) {
                            problem(
                                &format!("/{key}/{part}"),
                                format!(
                                    "names part '{part}' in `{key}`, which is not an anatomy part"
                                ),
                            );
                        }
                    }
                }
            }
            if let Some(part) = b
                .raw
                .pointer("/overlay/initialFocus/part")
                .and_then(Value::as_str)
            {
                let why = match part.split_once('.') {
                    Some((alias, p)) => composed_part_problem(ctx.graph, b, alias, p),
                    None => part_names(ctx.graph, b)
                        .filter(|parts| !parts.contains(part))
                        .map(|_| "is not an anatomy part".to_string()),
                };
                if let Some(why) = why {
                    problem(
                        "/overlay/initialFocus/part",
                        format!("names part '{part}' in the overlay `initialFocus`, which {why}"),
                    );
                }
            }
            if let Some(composes) = b.raw.get("composes").and_then(Value::as_object) {
                for (alias, spec) in composes {
                    let component = spec
                        .get("component")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let path = format!("/composes/{alias}/component");
                    if !ctx.graph.behaviors.iter().any(|c| c.component == component) {
                        problem(
                            &path,
                            format!("composes '{component}' as '{alias}', which has no behavior contract"),
                        );
                    } else if composes_back(ctx.graph, component, &b.component) {
                        problem(
                            &path,
                            format!("composes '{component}' as '{alias}', which composes '{}' back (a cycle)", b.component),
                        );
                    }
                }
                let open_bound = composes.values().any(|e| e.get("when").is_none());
                if open_bound && facet_values(ctx.graph, b, ctx.registry, "open").is_none() {
                    problem(
                        "/composes",
                        "composes contracts but declares no facet `open`, which sets the lifetime of each composed session with no `when`".into(),
                    );
                }
            }
            let axes: Vec<&str> = b
                .raw
                .get("ranges")
                .and_then(Value::as_object)
                .into_iter()
                .flat_map(|o| o.keys().map(String::as_str))
                .collect();
            if let Some(item @ Value::Object(_)) = b.raw.pointer("/collection/item") {
                let parts = part_names(ctx.graph, b);
                let item_state = item
                    .get("state")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>();
                for key in ["parts", "semantics"] {
                    for part in item
                        .get(key)
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys())
                    {
                        if parts.as_ref().is_some_and(|p| !p.contains(part)) {
                            problem(
                                &format!("/collection/item/{key}/{part}"),
                                format!("names part '{part}' in the inline item `{key}`, which is not an anatomy part"),
                            );
                        }
                    }
                }
                for (part, facets) in item
                    .get("semantics")
                    .and_then(Value::as_object)
                    .into_iter()
                    .flatten()
                {
                    for (facet, sem) in facets.as_object().into_iter().flatten() {
                        let path = format!("/collection/item/semantics/{part}/{facet}");
                        if sem.get("axis").is_some() {
                            problem(
                                &path,
                                "names an `axis` in an inline item contract, which has no `ranges`"
                                    .into(),
                            );
                        }
                        if sem.get("value").is_some() {
                            problem(
                                &path,
                                "gives an inline item a constant `value` semantic, which only the contract's own `semantics` may have".into(),
                            );
                            continue;
                        }
                        if sem.get("copy") == Some(&Value::Bool(true)) {
                            if !item_state.contains(&facet.as_str()) {
                                problem(
                                    &path,
                                    format!("copies '{facet}' into an attribute, but the inline item `state` does not list it"),
                                );
                            }
                            continue;
                        }
                        let Some(values) = facet_values_of(ctx.graph, item, ctx.registry, facet)
                        else {
                            problem(
                                &path,
                                format!("exposes facet '{facet}', which the inline item does not declare"),
                            );
                            continue;
                        };
                        for v in sem
                            .get("map")
                            .and_then(Value::as_object)
                            .into_iter()
                            .flat_map(|m| m.keys())
                            .filter(|v| !values.contains(*v))
                        {
                            problem(
                                &path,
                                format!("maps '{v}', which is not a value of inline item facet '{facet}'"),
                            );
                        }
                    }
                }
            }
            let mut exposed: Vec<(&str, &str)> = Vec::new();
            for (part, facets) in b
                .raw
                .get("semantics")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                for (facet, sem) in facets.as_object().into_iter().flatten() {
                    let path = format!("/semantics/{part}/{facet}");
                    if let Some(axis) = sem.get("axis").and_then(Value::as_str) {
                        if !axes.contains(&axis) {
                            problem(
                                &path,
                                if b.raw.get("range").is_some() {
                                    format!("names axis '{axis}', but the contract has a single `range`: an axis needs `ranges`")
                                } else {
                                    format!("names axis '{axis}', which the contract's `ranges` do not declare")
                                },
                            );
                        }
                        if let Some(attr) = sem.get("ariaState").and_then(Value::as_str) {
                            if exposed.contains(&(axis, attr)) {
                                problem(
                                    &path,
                                    format!("exposes '{attr}' for axis '{axis}' a second time"),
                                );
                            }
                            exposed.push((axis, attr));
                        }
                    }
                    if sem.get("value").is_some() {
                        continue;
                    }
                    if sem.get("copy") == Some(&Value::Bool(true)) {
                        let absent = sem
                            .get("absentWhen")
                            .and_then(Value::as_object)
                            .into_iter()
                            .flat_map(|w| w.keys());
                        for o in std::iter::once(facet).chain(absent) {
                            if !state.contains(o) {
                                problem(
                                    &path,
                                    format!("copies '{o}' into an attribute, but `state` does not list it"),
                                );
                            }
                        }
                        continue;
                    }
                    let Some(values) = facet_values(ctx.graph, b, ctx.registry, facet) else {
                        problem(
                            &path,
                            format!("exposes facet '{facet}', which the contract does not declare"),
                        );
                        continue;
                    };
                    for v in sem
                        .get("map")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|m| m.keys())
                    {
                        if !values.contains(v) {
                            problem(
                                &path,
                                format!("maps '{v}', which is not a value of facet '{facet}'"),
                            );
                        }
                    }
                }
            }
        }
        for p in &ctx.graph.behavior_patterns {
            let mut problem = |path: &str, msg: String| {
                out.push(Diagnostic {
                    file: p.file.clone(),
                    token: None,
                    rule_id: Some(self.id().to_string()),
                    severity: crate::report::Severity::Warning,
                    message: format!("Behavior pattern '{}' {msg}", p.pattern),
                    instance_path: Some(path.to_string()),
                    schema_path: None,
                });
            };
            for name in extends_of(&p.raw) {
                if !ctx
                    .graph
                    .behavior_patterns
                    .iter()
                    .any(|q| q.pattern == name)
                {
                    problem(
                        "/extends",
                        format!("extends '{name}', which is not a pattern in behaviors/patterns/"),
                    );
                }
            }
            for f in p
                .raw
                .get("publishes")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
            {
                if !ctx.registry.facet(f).is_some_and(|e| e.interaction) {
                    problem(
                        "/publishes",
                        format!("publishes '{f}', which is not an interaction facet in the facets registry"),
                    );
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::Rule;
    use crate::validate::rules::behavior_util::test_util::{
        composing, good, graph, run, with_calendar, Case,
    };

    fn check(edit: impl FnOnce(&mut serde_json::Value)) -> Vec<String> {
        let mut c = good();
        edit(&mut c);
        run(&Rule, &graph(vec![c]))
    }

    #[test]
    fn a_resolving_contract_is_clean() {
        assert!(check(|_| {}).is_empty());
    }

    #[test]
    fn flags_a_pattern_that_extends_or_publishes_wrongly() {
        let mut g = graph(vec![]);
        g.behavior_patterns
            .push(crate::graph::BehaviorPatternRecord {
                pattern: "p".into(),
                file: "behaviors/patterns/p.json".into(),
                raw: json!({ "pattern": "p", "extends": ["ghost"], "publishes": ["checked"] }),
            });
        let m = run(&Rule, &g);
        assert!(m.iter().any(|m| m.contains("not a pattern")), "{m:?}");
        assert!(
            m.iter().any(|m| m.contains("not an interaction facet")),
            "{m:?}"
        );
    }

    #[test]
    fn registered_intents_are_clean() {
        assert!(check(|c| c["intents"] = json!(["choose", "trigger"])).is_empty());
    }

    #[test]
    fn no_behaviors_directory_is_clean() {
        assert!(run(&Rule, &graph(vec![])).is_empty());
    }

    #[test]
    fn flags_each_unresolved_reference() {
        let cases: Vec<Case> = vec![
            (Box::new(|c| c["component"] = json!("nope")), "not declared"),
            (
                Box::new(|c| c["intents"] = json!(["choose", "ghost"])),
                "intent 'ghost'",
            ),
            (
                Box::new(|c| c["extends"] = json!(["interactive", "ghost"])),
                "not a pattern",
            ),
            (
                Box::new(|c| c["state"] = json!(["isSelected", "isGhost"])),
                "not an option",
            ),
            (
                Box::new(|c| c["facets"]["checked"]["from"] = json!("isOther")),
                "not in `state`",
            ),
            (
                Box::new(|c| {
                    c["facets"]["glow"] = json!({ "from": "isSelected", "values": { "on": true } })
                }),
                "not in the facets registry",
            ),
            (
                Box::new(|c| c["facets"]["checked"]["values"]["maybe"] = json!(true)),
                "does not list",
            ),
            (
                Box::new(|c| c["facets"]["checked"]["otherwise"] = json!("checked")),
                "`otherwise` 'checked'",
            ),
            (
                Box::new(|c| c["facets"]["checked"]["otherwise"] = json!("maybe")),
                "does not list",
            ),
            (
                Box::new(|c| {
                    c["facets"]["checked"]["from"] = json!(["isSelected", "isIndeterminate"]);
                    c["facets"]["checked"]["values"]["unchecked"] = json!([false, ""]);
                }),
                "single source",
            ),
            (
                Box::new(|c| c["parts"]["ghost"] = json!({ "role": "switch" })),
                "not an anatomy part",
            ),
            (
                Box::new(|c| c["semantics"]["ghost"] = json!({})),
                "not an anatomy part",
            ),
            (
                Box::new(|c| {
                    c["semantics"]["track"]["readOnly"] =
                        json!({ "ariaState": "aria-readonly", "map": {} })
                }),
                "does not declare",
            ),
            (
                Box::new(|c| c["semantics"]["track"]["checked"]["map"]["maybe"] = json!("x")),
                "not a value of facet",
            ),
            (
                Box::new(|c| {
                    c["semantics"]["track"]["isGhost"] =
                        json!({ "ariaState": "aria-valuenow", "copy": true })
                }),
                "`state` does not list",
            ),
            (
                Box::new(
                    |c| c["semantics"]["track"]["isSelected"] = json!({ "ariaState": "aria-valuenow", "copy": true, "absentWhen": { "isGhost": true } }),
                ),
                "'isGhost'",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_a_semantics_axis_that_does_not_resolve() {
        let axis =
            |attr: &str, axis: &str| json!({ "ariaState": attr, "copy": true, "axis": axis });
        let ranged = |c: &mut serde_json::Value| {
            c["state"] = json!(["isSelected", "isDisabled"]);
            c["ranges"] = json!({ "x": { "value": "isSelected" }, "y": { "value": "isDisabled" } });
        };
        let ok = check(|c| {
            ranged(c);
            c["semantics"]["track"]["isSelected"] = axis("aria-valuenow", "x");
            c["semantics"]["track"]["isDisabled"] = axis("aria-valuenow", "y");
        });
        assert!(ok.is_empty(), "{ok:?}");
        let cases: Vec<Case> = vec![
            (
                Box::new(move |c| {
                    ranged(c);
                    c["semantics"]["track"]["isSelected"] = axis("aria-valuenow", "z");
                }),
                "'z', which the contract's `ranges` do not declare",
            ),
            (
                Box::new(|c| {
                    c["state"] = json!(["isSelected", "isDisabled"]);
                    c["range"] = json!({ "value": "isSelected" });
                    c["semantics"]["track"]["isSelected"] =
                        json!({ "ariaState": "aria-valuenow", "copy": true, "axis": "x" });
                }),
                "single `range`",
            ),
            (
                Box::new(move |c| {
                    ranged(c);
                    c["semantics"]["track"]["isSelected"] = axis("aria-valuenow", "x");
                    c["semantics"]["track"]["isDisabled"] = axis("aria-valuenow", "x");
                }),
                "'aria-valuenow' for axis 'x' a second time",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_an_axis_on_inline_item_semantics() {
        let m = check(|c| {
            c["collection"] = json!({ "slot": "default", "item": { "semantics": { "track": {
                "isSelected": { "ariaState": "aria-valuenow", "copy": true, "axis": "x" } } } } });
        });
        assert!(
            m.iter()
                .any(|m| m.contains("inline item contract, which has no `ranges`")),
            "{m:?}"
        );
    }

    #[test]
    fn flags_inline_item_parts_and_facets_that_do_not_resolve() {
        let inline = |c: &mut serde_json::Value, edit: serde_json::Value| {
            let mut item = json!({
                "state": ["isSelected"],
                "facets": { "checked": { "from": "isSelected", "values": { "unchecked": false, "checked": true } } },
                "parts": { "track": { "role": "switch" } },
                "semantics": { "track": { "checked": { "ariaState": "aria-checked", "map": { "unchecked": "false", "checked": "true" } } } }
            });
            for (k, v) in edit.as_object().unwrap() {
                item[k] = v.clone();
            }
            c["collection"] = json!({ "slot": "default", "item": item });
        };
        let ok = check(|c| inline(c, json!({})));
        assert!(!ok.iter().any(|m| m.contains("inline item")), "{ok:?}");
        let cases: Vec<(serde_json::Value, &str)> = vec![
            (
                json!({ "parts": { "ghost": { "role": "switch" } } }),
                "inline item `parts`",
            ),
            (
                json!({ "semantics": { "ghost": {} } }),
                "inline item `semantics`",
            ),
            (
                json!({ "semantics": { "track": { "glow": { "ariaState": "aria-x", "map": {} } } } }),
                "inline item does not declare",
            ),
            (
                json!({ "semantics": { "track": { "checked": { "ariaState": "aria-checked", "map": { "maybe": "x" } } } } }),
                "inline item facet 'checked'",
            ),
            (
                json!({ "semantics": { "track": { "isGhost": { "ariaState": "aria-x", "copy": true } } } }),
                "inline item `state` does not list",
            ),
        ];
        for (edit, why) in cases {
            let m = check(|c| inline(c, edit));
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_an_unresolved_collection() {
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| c["collection"] = json!({ "slot": "default", "item": "ghost" })),
                "has no behavior contract",
            ),
            (
                Box::new(|c| c["collection"] = json!({ "slot": "default", "item": "switch" })),
                "does not declare",
            ),
            (
                Box::new(|c| {
                    c["collection"] = json!({ "slot": "default", "item": "switch",
                        "choose": { "mode": { "facet": "ghost" } } })
                }),
                "does not declare",
            ),
            (
                Box::new(|c| {
                    c["collection"] = json!({ "slot": "default", "item": "switch",
                        "choose": { "mode": { "facet": "disabled" } } })
                }),
                "is not one of",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    fn overlay(c: &mut serde_json::Value, modal: bool) {
        c["facets"]["open"] =
            json!({ "from": "isSelected", "values": { "false": false, "true": true } });
        c["overlay"] =
            json!({ "modal": modal, "initialFocus": { "part": "handle" }, "restoreFocus": true });
        if modal {
            c["semantics"]["track"]["modal"] =
                json!({ "ariaState": "aria-modal", "value": "true" });
        }
    }

    #[test]
    fn a_constant_semantic_needs_no_facet_and_an_overlay_part_must_exist() {
        assert!(check(|c| overlay(c, true)).is_empty());
        let m = check(|c| {
            overlay(c, true);
            c["overlay"]["initialFocus"] = json!({ "part": "ghost" });
        });
        assert!(
            m.iter().any(|m| m.contains("overlay `initialFocus`")),
            "{m:?}"
        );
        let m = check(|c| {
            c["collection"] = json!({ "slot": "default", "item": { "state": [], "semantics": { "track": { "k": { "ariaState": "aria-modal", "value": "true" } } } } });
        });
        assert!(
            m.iter().any(|m| m.contains("constant `value` semantic")),
            "{m:?}"
        );
    }

    fn compose(edit: impl FnOnce(&mut serde_json::Value)) -> Vec<String> {
        let mut c = good();
        composing(&mut c);
        edit(&mut c);
        run(&Rule, &with_calendar(vec![c]))
    }

    #[test]
    fn a_composing_contract_that_resolves_is_clean_now_the_runner_executes_it() {
        let m = compose(|_| {});
        assert!(m.is_empty(), "{m:?}");
    }

    #[test]
    fn a_composed_entry_with_a_when_needs_no_open_facet() {
        let strip = |c: &mut serde_json::Value| {
            c["facets"].as_object_mut().unwrap().remove("open");
            c["overlay"] = json!(null);
        };
        let m = compose(|c| {
            strip(c);
            c["facets"]["shown"] =
                json!({ "from": "isSelected", "values": { "false": false, "true": true } });
            c["composes"]["calendar"]["when"] = json!({ "facet": "shown", "is": "true" });
        });
        assert!(!m.iter().any(|m| m.contains("no facet `open`")), "{m:?}");
    }

    #[test]
    fn a_mixed_composes_host_needs_open_for_its_entry_without_when() {
        let m = compose(|c| {
            c["facets"].as_object_mut().unwrap().remove("open");
            c["overlay"] = json!(null);
            c["composes"]["calendar"]["when"] = json!({ "facet": "shown", "is": "true" });
            c["composes"]["other"] = json!({ "component": "calendar" });
        });
        assert!(m.iter().any(|m| m.contains("no facet `open`")), "{m:?}");
    }

    #[test]
    fn flags_each_unresolved_composition() {
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| c["composes"]["calendar"]["component"] = json!("ghost")),
                "'ghost' as 'calendar', which has no behavior contract",
            ),
            (
                Box::new(|c| c["composes"]["calendar"]["component"] = json!("switch")),
                "composes 'switch' back (a cycle)",
            ),
            (
                Box::new(|c| c["overlay"]["initialFocus"]["part"] = json!("calendar.ghost")),
                "not an anatomy part of 'calendar'",
            ),
            (
                Box::new(|c| c["overlay"]["initialFocus"]["part"] = json!("picker.grid")),
                "`composes` does not declare",
            ),
            (
                Box::new(|c| c["overlay"]["initialFocus"]["part"] = json!("ghost")),
                "not an anatomy part",
            ),
            (
                Box::new(|c| {
                    c["facets"].as_object_mut().unwrap().remove("open");
                    c["overlay"] = json!(null);
                }),
                "no facet `open`",
            ),
        ];
        for (edit, why) in cases {
            let m = compose(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_a_composition_cycle_through_another_contract() {
        let mut g = with_calendar(vec![]);
        let mut c = good();
        composing(&mut c);
        g.behaviors.push(crate::graph::BehaviorRecord {
            component: "switch".into(),
            file: "behaviors/switch.json".into(),
            raw: c,
        });
        g.behaviors[0].raw["composes"] = json!({ "back": { "component": "switch" } });
        let m = run(&Rule, &g);
        assert!(m.iter().any(|m| m.contains("(a cycle)")), "{m:?}");
    }

    #[test]
    fn a_manifest_facet_is_a_registered_facet() {
        use crate::validate::rules::behavior_util::test_util::{good, graph};
        let msgs = |manifest: serde_json::Value, needle: &str| {
            let mut c = good();
            c["facets"]["isMine"] = c["facets"]["checked"].clone();
            let mut g = graph(vec![c]);
            g.apply_platform_manifest(&manifest).unwrap();
            let exceptions = std::collections::HashSet::new();
            let ctx = crate::validate::rule::ValidationContext {
                graph: &g,
                naming_exceptions: &exceptions,
                registry: g.registry(),
                manifest: None,
            };
            crate::validate::rule::ValidationRule::validate(&Rule, &ctx)
                .into_iter()
                .map(|d| d.message)
                .filter(|m| m.contains("'isMine'") && m.contains(needle))
                .count()
        };
        let facet = |values: [&str; 2]| {
            serde_json::json!({"extensions": {"registry": {"facets": [
                {"id": "isMine", "label": "M", "source": "state-group", "values": values}
            ]}}})
        };
        let missing = "not in the facets registry";
        let unlisted = "does not list";
        assert_eq!(msgs(serde_json::json!({}), missing), 1);
        assert_eq!(msgs(facet(["unchecked", "checked"]), missing), 0);
        assert_eq!(msgs(facet(["unchecked", "checked"]), unlisted), 0);
        assert!(msgs(facet(["x", "y"]), unlisted) > 0, "the values are read");
    }
}
