// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-120: behavior-vectors-well-formed
//!
//! Warning. A conformance vector names its own component, registered capabilities and
//! registered intents in its steps, starts from declared options, and expects only facets the
//! contract can read, with values those facets have, after a step that exists. A step `in` and an
//! expectation `composed` name an alias the contract's `composes` declares.

use serde_json::Value;

use crate::behavior::tree_items;
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::behavior_util::{
    collection_item, composed_part_problem, facet_values, facet_values_of, option_names,
    part_names, warning,
};

pub struct Rule;

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-120"
    }

    fn name(&self) -> &'static str {
        "behavior-vectors-well-formed"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for b in &ctx.graph.behaviors {
            let options = option_names(ctx.graph, b);
            for (n, v) in b
                .raw
                .get("vectors")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .enumerate()
            {
                let name = v.get("name").and_then(Value::as_str).unwrap_or("(unnamed)");
                let mut problem = |path: &str, msg: String| {
                    out.push(warning(
                        self.id(),
                        b,
                        &format!("/vectors/{n}{path}"),
                        format!("Vector '{name}' of '{}' {msg}", b.component),
                    ));
                };
                if let Some(c) = v
                    .get("component")
                    .and_then(Value::as_str)
                    .filter(|c| *c != b.component)
                {
                    problem(
                        "/component",
                        format!("names component '{c}', not the contract's"),
                    );
                }
                for c in v
                    .get("needs")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                {
                    if !ctx.registry.capabilities().contains(c) {
                        problem(
                            "/needs",
                            format!("needs '{c}', which is not in the capabilities registry"),
                        );
                    }
                }
                if let Some(options) = &options {
                    for k in v
                        .get("start")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys())
                        .filter(|k| !matches!(k.as_str(), "items" | "focused"))
                    {
                        match ctx.registry.environment_property(k) {
                            Some(env) => {
                                let v = v["start"][k].as_str().unwrap_or_default();
                                if !env.values.contains(v) {
                                    problem(
                                        "/start",
                                        format!("starts environment property '{k}' at '{v}', which the environment registry does not list"),
                                    );
                                }
                            }
                            None if !options.contains(k) => problem(
                                "/start",
                                format!("starts '{k}', which is not an option of the component or a registered environment property"),
                            ),
                            None => {}
                        }
                    }
                }
                let nodes = tree_items(
                    v.pointer("/start/items")
                        .and_then(Value::as_array)
                        .map_or(&[][..], Vec::as_slice),
                );
                let items = nodes.len();
                if v.get("start").is_some_and(|s| s.get("items").is_some()) {
                    let item = collection_item(ctx.graph, b);
                    if b.raw.get("collection").is_none() {
                        problem(
                            "/start",
                            "starts `items`, but the contract has no `collection`".into(),
                        );
                    }
                    for (i, (o, _)) in nodes.iter().enumerate() {
                        if o.get("children").is_some()
                            && b.raw.pointer("/collection/traversal/hierarchy").is_none()
                        {
                            problem("/start/items", format!("starts item {i} with `children`, but the collection's traversal declares no `hierarchy`"));
                        }
                        let known = item.as_ref().and_then(|i| i.options.as_ref());
                        for k in o
                            .as_object()
                            .into_iter()
                            .flat_map(|o| o.keys())
                            .filter(|k| *k != "children")
                        {
                            if known.is_some_and(|known| !known.contains(k)) {
                                problem("/start/items", format!("starts item {i} with '{k}', which is not an option of the item"));
                            }
                        }
                    }
                    if let Some(f) = v
                        .pointer("/start/focused")
                        .and_then(Value::as_u64)
                        .filter(|f| *f as usize >= items)
                    {
                        problem(
                            "/start/focused",
                            format!("starts focused on item {f}, but has {items} items"),
                        );
                    }
                    for at in v
                        .get("steps")
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                        .filter(|s| s.get("in").is_none() && s.pointer("/input/in").is_none())
                        .filter_map(|s| s.get("item")?.as_u64())
                        .filter(|at| *at as usize >= items)
                    {
                        problem(
                            "/steps",
                            format!("has a step on item {at}, but has {items} items"),
                        );
                    }
                    for (i, want) in v
                        .get("expect")
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                        .flat_map(|e| {
                            e.get("items")
                                .and_then(Value::as_array)
                                .into_iter()
                                .flatten()
                                .enumerate()
                        })
                    {
                        let Some(item) = &item else { continue };
                        if i >= items {
                            problem(
                                "/expect",
                                format!("expects item {i}, but has {items} items"),
                            );
                        }
                        for (facet, value) in want.as_object().into_iter().flatten() {
                            match facet_values_of(ctx.graph, &item.raw, ctx.registry, facet) {
                                None => problem("/expect", format!("expects facet '{facet}' of item {i}, which the item contract does not declare")),
                                Some(values) => {
                                    let x = match value {
                                        Value::Bool(b) => Some(b.to_string()),
                                        v => v.as_str().map(String::from),
                                    };
                                    if let Some(x) = x.filter(|x| !values.contains(x)) {
                                        problem("/expect", format!("expects facet '{facet}' of item {i} to be '{x}', which is not one of its values"));
                                    }
                                }
                            }
                        }
                    }
                }
                let steps = v.get("steps").and_then(Value::as_array).map_or(0, Vec::len);
                for i in v
                    .get("steps")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(|s| s.get("intent")?.as_str())
                {
                    if !ctx.registry.intents().contains(i) {
                        problem("/steps", format!("has a step with intent '{i}', which is not in the intents registry"));
                    }
                }
                let declared = |alias: &str| {
                    b.raw
                        .get("composes")
                        .is_some_and(|c| c.get(alias).is_some())
                };
                for alias in v
                    .get("steps")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(|s| s.get("in").or_else(|| s.pointer("/input/in"))?.as_str())
                    .filter(|a| !declared(a))
                {
                    problem(
                        "/steps",
                        format!("has a step in '{alias}', which `composes` does not declare"),
                    );
                }
                for e in v
                    .get("expect")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    for alias in e
                        .get("composed")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys())
                        .filter(|a| !declared(a))
                    {
                        problem(
                            "/expect",
                            format!(
                                "expects composed '{alias}', which `composes` does not declare"
                            ),
                        );
                    }
                    if let Some(after) = e
                        .get("after")
                        .and_then(Value::as_u64)
                        .filter(|a| *a as usize > steps)
                    {
                        problem(
                            "/expect",
                            format!("expects after step {after}, but has {steps} steps"),
                        );
                    }
                    if let Some(f) = e.get("focus").and_then(Value::as_str) {
                        if b.raw.get("overlay").is_none() {
                            problem(
                                "/expect",
                                format!("expects focus '{f}', but the contract has no `overlay`"),
                            );
                        } else if let Some((alias, p)) = f.split_once('.') {
                            if let Some(why) = composed_part_problem(ctx.graph, b, alias, p) {
                                problem("/expect", format!("expects focus '{f}', which {why}"));
                            }
                        } else if !matches!(f, "trigger" | "first")
                            && part_names(ctx.graph, b).is_some_and(|p| !p.contains(f))
                        {
                            problem("/expect", format!("expects focus '{f}', which is neither 'trigger', 'first' nor an anatomy part"));
                        }
                    }
                    for (facet, value) in e
                        .get("facets")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flatten()
                    {
                        match facet_values(ctx.graph, b, ctx.registry, facet) {
                            None => problem(
                                "/expect",
                                format!(
                                    "expects facet '{facet}', which the contract does not declare"
                                ),
                            ),
                            Some(values) => {
                                let x = match value {
                                    Value::Bool(b) => Some(b.to_string()),
                                    v => v.as_str().map(String::from),
                                };
                                if let Some(x) = x.filter(|x| !values.contains(x)) {
                                    problem("/expect", format!("expects facet '{facet}' to be '{x}', which is not one of its values"));
                                }
                            }
                        }
                    }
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
    fn a_well_formed_vector_is_clean() {
        assert!(check(|_| {}).is_empty());
    }

    #[test]
    fn flags_each_bad_vector() {
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| c["vectors"][0]["component"] = json!("checkbox")),
                "not the contract's",
            ),
            (
                Box::new(|c| c["vectors"][0]["needs"] = json!(["telepathy"])),
                "capabilities registry",
            ),
            (
                Box::new(|c| c["vectors"][0]["start"] = json!({ "isGhost": true })),
                "not an option",
            ),
            (
                Box::new(|c| c["vectors"][0]["start"] = json!({ "direction": "sideways" })),
                "environment registry",
            ),
            (
                Box::new(|c| c["vectors"][0]["steps"][0]["intent"] = json!("tap")),
                "intents registry",
            ),
            (
                Box::new(|c| c["vectors"][0]["expect"][0]["after"] = json!(2)),
                "has 1 steps",
            ),
            (
                Box::new(|c| c["vectors"][0]["expect"][0]["facets"] = json!({ "glow": "on" })),
                "does not declare",
            ),
            (
                Box::new(|c| {
                    c["vectors"][0]["expect"][0]["facets"] = json!({ "checked": "mixed" })
                }),
                "not one of its values",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn items_are_numbered_per_expectation() {
        let group = |c: &mut serde_json::Value| {
            c["collection"] = json!({ "slot": "default", "item": "switch" });
            c["vectors"][0]["start"] = json!({ "items": [{}, {}, {}] });
            c["vectors"][0]["steps"] =
                json!([{ "intent": "navigate-next" }, { "intent": "navigate-next" }]);
        };
        let three = || json!([{ "checked": "unchecked" }, {}, {}]);
        let m = check(|c| {
            group(c);
            c["vectors"][0]["expect"] = json!([
                { "after": 1, "items": three() },
                { "after": 2, "items": three() }
            ]);
        });
        assert!(m.is_empty(), "{m:?}");
        let m = check(|c| {
            group(c);
            c["vectors"][0]["expect"] = json!([
                { "after": 1, "items": three() },
                { "after": 2, "items": [{}, {}, {}, {}] }
            ]);
        });
        assert!(
            m.iter()
                .any(|m| m.contains("expects item 3, but has 3 items")),
            "{m:?}"
        );
        assert_eq!(m.len(), 1, "{m:?}");
    }

    #[test]
    fn flags_a_bad_group_vector() {
        let group = |c: &mut serde_json::Value| {
            c["collection"] = json!({ "slot": "default", "item": "switch" });
        };
        let cases: Vec<Case> = vec![
            (
                Box::new(move |c| {
                    group(c);
                    c["vectors"][0]["start"] = json!({ "items": [{ "isGhost": true }] });
                }),
                "not an option of the item",
            ),
            (
                Box::new(move |c| {
                    group(c);
                    c["vectors"][0]["start"] = json!({ "items": [{}], "focused": 2 });
                }),
                "starts focused on item 2",
            ),
            (
                Box::new(move |c| {
                    group(c);
                    c["vectors"][0]["start"] = json!({ "items": [{}] });
                    c["vectors"][0]["steps"][0]["item"] = json!(3);
                }),
                "step on item 3",
            ),
            (
                Box::new(move |c| {
                    group(c);
                    c["vectors"][0]["start"] = json!({ "items": [{}] });
                    c["vectors"][0]["expect"][0]["items"] = json!([{ "checked": "mixed" }]);
                }),
                "not one of its values",
            ),
            (
                Box::new(|c| c["vectors"][0]["start"] = json!({ "items": [{}] })),
                "no `collection`",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn nested_start_items_count_in_document_order() {
        let tree = |c: &mut serde_json::Value, hierarchy: bool| {
            c["collection"] = json!({ "slot": "default", "item": "switch" });
            if hierarchy {
                c["collection"]["traversal"] = json!({ "hierarchy": { "expanded": "checked" } });
            }
            c["vectors"][0]["start"] =
                json!({ "items": [{ "children": [{}, { "children": [{}] }] }, {}], "focused": 4 });
            c["vectors"][0]["steps"] = json!([{ "item": 4, "intent": "navigate-next" }]);
        };
        let m = check(|c| tree(c, true));
        assert!(m.is_empty(), "{m:?}");
        let m = check(|c| {
            tree(c, true);
            c["vectors"][0]["start"]["focused"] = json!(5);
        });
        assert!(
            m.iter()
                .any(|m| m.contains("starts focused on item 5, but has 5 items")),
            "{m:?}"
        );
        let m = check(|c| {
            tree(c, true);
            c["vectors"][0]["start"]["items"][0]["children"][0] = json!({ "isGhost": true });
        });
        assert!(
            m.iter().any(|m| m.contains("starts item 1 with 'isGhost'")),
            "{m:?}"
        );
        let m = check(|c| tree(c, false));
        assert!(
            m.iter().any(|m| m.contains("declares no `hierarchy`")),
            "{m:?}"
        );
    }

    #[test]
    fn expected_focus_must_be_a_target_of_an_overlay() {
        let with = |c: &mut serde_json::Value, focus: serde_json::Value| {
            c["facets"]["open"] =
                json!({ "from": "isSelected", "values": { "false": false, "true": true } });
            c["overlay"] =
                json!({ "modal": false, "initialFocus": "container", "restoreFocus": true });
            c["vectors"][0]["expect"][0]["focus"] = focus;
        };
        for ok in ["trigger", "first", "handle"] {
            assert!(check(|c| with(c, json!(ok))).is_empty(), "{ok}");
        }
        let m = check(|c| with(c, json!("ghost")));
        assert!(m.iter().any(|m| m.contains("neither 'trigger'")), "{m:?}");
        let m = check(|c| c["vectors"][0]["expect"][0]["focus"] = json!("trigger"));
        assert!(m.iter().any(|m| m.contains("has no `overlay`")), "{m:?}");
    }

    #[test]
    fn composed_aliases_and_parts_must_resolve() {
        let compose = |edit: Box<dyn FnOnce(&mut serde_json::Value)>| {
            let mut c = good();
            composing(&mut c);
            edit(&mut c);
            run(&Rule, &with_calendar(vec![c]))
        };
        let ok = compose(Box::new(|c| {
            c["vectors"][0]["steps"][0]["in"] = json!("calendar");
            c["vectors"][0]["expect"][0]["composed"] = json!({ "calendar": { "facets": {} } });
            c["vectors"][0]["expect"][0]["focus"] = json!("calendar.grid");
        }));
        assert!(ok.is_empty(), "{ok:?}");
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| c["vectors"][0]["steps"][0]["in"] = json!("ghost")),
                "step in 'ghost', which `composes` does not declare",
            ),
            (
                Box::new(|c| c["vectors"][0]["expect"][0]["composed"] = json!({ "ghost": {} })),
                "expects composed 'ghost', which `composes` does not declare",
            ),
            (
                Box::new(|c| c["vectors"][0]["expect"][0]["focus"] = json!("calendar.ghost")),
                "not an anatomy part of 'calendar'",
            ),
            (
                Box::new(|c| c["vectors"][0]["expect"][0]["focus"] = json!("ghost.grid")),
                "`composes` does not declare",
            ),
        ];
        for (edit, why) in cases {
            let m = compose(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn a_ghost_alias_on_an_input_step_warns() {
        let mut c = good();
        composing(&mut c);
        c["vectors"][0]["steps"][0] =
            json!({ "input": { "key": "Enter", "phase": "down", "in": "ghost" } });
        let m = run(&Rule, &with_calendar(vec![c]));
        assert!(m.iter().any(|m| m.contains("step in 'ghost'")), "{m:?}");
    }

    #[test]
    fn a_step_in_a_composed_session_is_not_bounded_by_the_host_items() {
        let build = |step: serde_json::Value| {
            let mut c = good();
            composing(&mut c);
            c["collection"] = json!({ "slot": "default", "item": "switch" });
            c["vectors"][0]["start"] = json!({ "items": [{}, {}, {}] });
            c["vectors"][0]["steps"][0] = step;
            run(&Rule, &with_calendar(vec![c]))
        };
        let m = build(json!({ "intent": "activate", "in": "calendar", "item": 5 }));
        assert!(!m.iter().any(|m| m.contains("step on item")), "{m:?}");
        let m = build(json!({ "intent": "activate", "item": 5 }));
        assert!(m.iter().any(|m| m.contains("step on item 5")), "{m:?}");
    }
}
