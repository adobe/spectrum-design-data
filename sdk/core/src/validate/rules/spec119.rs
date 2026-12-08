// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! SPEC-119: behavior-transitions-well-formed
//!
//! Warning. Each transition and each part `press` names a registered intent, `needs` names
//! registered capabilities, a guard reads only facets the contract can read (declared, or an
//! interaction facet) with a value that facet has, and `do` changes only options in `state`. A
//! pattern's transitions are checked the same way, except that `do` may change only the
//! interaction facets the pattern (or one it extends) publishes, and only to `true` or `false`.

use std::collections::HashSet;

use serde_json::Value;

use crate::behavior::{flatten, raises_event, INTERACTION_EVENTS};
use crate::graph::BehaviorRecord;
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};
use crate::validate::rules::behavior_util::{
    collection_item, composed_component, extends_of, facet_values, facet_values_of,
    focus_on_when_alias, state_ids, warning,
};

pub struct Rule;

const INERT: &str =
    "has a transition with an empty `do` and no `emit`, which changes nothing and raises nothing";

/// An empty `do` is only meaningful on a transition that emits (`submit`).
fn inert(t: &Value) -> bool {
    t.get("do")
        .and_then(Value::as_object)
        .is_some_and(|d| d.is_empty())
        && t.get("emit").is_none()
}

fn guard_facets<'a>(guard: &'a Value, out: &mut Vec<(&'a str, Option<&'a str>)>) {
    if let Some(f) = guard.get("facet").and_then(Value::as_str) {
        out.push((f, guard.get("is").and_then(Value::as_str)));
    }
    for key in ["all", "any"] {
        for g in guard
            .get(key)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            guard_facets(g, out);
        }
    }
    if let Some(g) = guard.get("not") {
        guard_facets(g, out);
    }
}

/// [`raises_event`] over a loaded contract: its patterns flattened and its collection item resolved.
fn contract_raises(ctx: &ValidationContext<'_>, b: &BehaviorRecord, event: &str) -> bool {
    let Ok(machine) = flatten(&b.raw, &ctx.graph.behavior_patterns) else {
        return true;
    };
    let item = collection_item(ctx.graph, b)
        .and_then(|i| flatten(&i.raw, &ctx.graph.behavior_patterns).ok());
    raises_event(&machine, b.raw.get("collection"), item.as_ref(), event)
}

impl ValidationRule for Rule {
    fn id(&self) -> &'static str {
        "SPEC-119"
    }

    fn name(&self) -> &'static str {
        "behavior-transitions-well-formed"
    }

    fn validate(&self, ctx: &ValidationContext<'_>) -> Vec<Diagnostic> {
        let mut out = Vec::new();
        for b in &ctx.graph.behaviors {
            let state = state_ids(b);
            let mut problem = |path: String, msg: String| {
                out.push(warning(
                    self.id(),
                    b,
                    &path,
                    format!("Behavior contract of '{}' {msg}", b.component),
                ));
            };
            for (part, p) in b
                .raw
                .get("parts")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                for i in p
                    .get("handles")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .filter(|i| !ctx.registry.intents().contains(*i))
                {
                    problem(
                        format!("/parts/{part}/handles"),
                        format!(
                            "has part '{part}' handling '{i}', which is not in the intents registry"
                        ),
                    );
                }
                if let Some(i) = p
                    .get("press")
                    .and_then(Value::as_str)
                    .filter(|i| !ctx.registry.intents().contains(*i))
                {
                    problem(
                        format!("/parts/{part}/press"),
                        format!(
                            "has part '{part}' press '{i}', which is not in the intents registry"
                        ),
                    );
                }
            }
            for o in state
                .iter()
                .filter(|o| ctx.registry.facet(o).is_some_and(|f| f.interaction))
            {
                problem(
                    "/state".into(),
                    format!("lists option '{o}', which is also an interaction facet"),
                );
            }
            if let Some(overlay) = b.raw.get("overlay") {
                let at = "/overlay";
                match facet_values(ctx.graph, b, ctx.registry, "open") {
                    Some(v) if v.contains("true") && v.contains("false") => {}
                    _ => problem(
                        at.into(),
                        "has an `overlay`, which reads facet 'open': the contract must declare it with the values 'false' and 'true'".into(),
                    ),
                }
                let modal = overlay.get("modal") == Some(&Value::Bool(true));
                let exposes = b
                    .raw
                    .get("semantics")
                    .and_then(Value::as_object)
                    .into_iter()
                    .flat_map(|p| p.values())
                    .filter_map(Value::as_object)
                    .flat_map(|e| e.values())
                    .any(|s| {
                        s.get("ariaState").and_then(Value::as_str) == Some("aria-modal")
                            && s.get("value").and_then(Value::as_str) == Some("true")
                    });
                if modal && !exposes {
                    problem(at.into(), "has a modal `overlay`, but exposes no `aria-modal` with the constant 'true'".into());
                }
                if !modal && exposes {
                    problem(
                        at.into(),
                        "has a non-modal `overlay`, but exposes `aria-modal` as 'true'".into(),
                    );
                }
                let outside = b
                    .raw
                    .get("transitions")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .any(|t| t.get("on").and_then(Value::as_str) == Some("press-outside"));
                if modal && outside {
                    problem("/transitions".into(), "has a modal `overlay` and a transition on 'press-outside', which only a non-modal popup may have".into());
                }
            }
            for (alias, spec) in b
                .raw
                .get("composes")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
            {
                let at = format!("/composes/{alias}/when");
                let mut guards = Vec::new();
                if let Some(g) = spec.get("when") {
                    guard_facets(g, &mut guards);
                }
                for (facet, is) in guards {
                    match facet_values(ctx.graph, b, ctx.registry, facet) {
                        None => problem(at.clone(), format!("composes '{alias}' with a `when` reading facet '{facet}', which the contract does not declare")),
                        Some(values) => {
                            if let Some(is) = is.filter(|is| !values.contains(*is)) {
                                problem(at.clone(), format!("composes '{alias}' with a `when` testing facet '{facet}' for '{is}', which is not one of its values"));
                            }
                        }
                    }
                }
            }
            if let Some(alias) = focus_on_when_alias(b) {
                problem(
                    "/overlay/initialFocus/part".into(),
                    format!("has an `initialFocus` in '{alias}', whose composes entry has a `when`: the focus can dangle once the session is discarded"),
                );
            }
            let raises = |raw: &Value| {
                raw.get("transitions")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .any(|t| t.pointer("/do/raise").is_some())
            };
            let patterns: Vec<&Value> = extends_of(&b.raw)
                .iter()
                .filter_map(|n| ctx.graph.behavior_patterns.iter().find(|p| &p.pattern == n))
                .map(|p| &p.raw)
                .collect();
            let has_press = |raw: &Value| {
                raw.get("parts")
                    .and_then(Value::as_object)
                    .is_some_and(|o| o.values().any(|p| p.get("press").is_some()))
            };
            if (raises(&b.raw) || patterns.iter().any(|p| raises(p)))
                && !has_press(&b.raw)
                && !patterns.iter().any(|p| has_press(p))
            {
                problem(
                    "/parts".into(),
                    "raises `press` but no part declares `press`".into(),
                );
            }
            for (n, t) in b
                .raw
                .get("transitions")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .enumerate()
            {
                let at = format!("/transitions/{n}");
                if inert(t) {
                    problem(format!("{at}/do"), INERT.to_string());
                }
                if let Some(i) = t.get("on").and_then(Value::as_str) {
                    if let Some((alias, event)) = i.split_once('.') {
                        match composed_component(b, alias) {
                            None => problem(
                                format!("{at}/on"),
                                format!("has a transition on '{i}', but `composes` does not declare '{alias}'"),
                            ),
                            Some(c) => {
                                let child = ctx.graph.behaviors.iter().find(|x| x.component == c);
                                if child.is_some_and(|x| !contract_raises(ctx, x, event)) {
                                    problem(
                                        format!("{at}/on"),
                                        format!("has a transition on '{i}', but the contract of '{c}' never raises '{event}'"),
                                    );
                                }
                            }
                        }
                    } else if !ctx.registry.intents().contains(i) {
                        problem(
                            format!("{at}/on"),
                            format!(
                                "has a transition on '{i}', which is not in the intents registry"
                            ),
                        );
                    }
                }
                for c in t
                    .get("needs")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                {
                    if !ctx.registry.capabilities().contains(c) {
                        problem(format!("{at}/needs"), format!("has a transition needing '{c}', which is not in the capabilities registry"));
                    }
                }
                if let Some(i) = t
                    .get("on")
                    .and_then(Value::as_str)
                    .filter(|i| t.pointer("/do/raise").is_some() && !INTERACTION_EVENTS.contains(i))
                {
                    problem(
                        format!("{at}/do/raise"),
                        format!("has a transition raising `press` on '{i}', which is not an event intent"),
                    );
                }
                let mut guards = Vec::new();
                if let Some(g) = t.get("guard") {
                    guard_facets(g, &mut guards);
                }
                if let Some(set) = t.pointer("/do/set").and_then(Value::as_object) {
                    for v in set.values().filter_map(|v| v.get("not")) {
                        guard_facets(v, &mut guards);
                    }
                }
                for (facet, is) in guards {
                    match facet_values(ctx.graph, b, ctx.registry, facet) {
                        None => problem(format!("{at}/guard"), format!("has a transition reading facet '{facet}', which the contract does not declare")),
                        Some(values) => {
                            if let Some(is) = is.filter(|is| !values.contains(*is)) {
                                problem(format!("{at}/guard"), format!("has a transition testing facet '{facet}' for '{is}', which is not one of its values"));
                            }
                        }
                    }
                }
                let mut changed: Vec<&str> = t
                    .pointer("/do/toggle")
                    .and_then(Value::as_str)
                    .into_iter()
                    .collect();
                changed.extend(
                    t.pointer("/do/set")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys().map(String::as_str)),
                );
                changed.extend(t.pointer("/do/choose").and_then(Value::as_str));
                for o in changed.into_iter().filter(|o| !state.contains(*o)) {
                    problem(
                        format!("{at}/do"),
                        format!("has a transition changing '{o}', which is not in `state`"),
                    );
                }
            }
        }
        for b in &ctx.graph.behaviors {
            let Some(t) = b.raw.pointer("/collection/typeahead") else {
                continue;
            };
            let at = "/collection/typeahead";
            let option = t.get("option").and_then(Value::as_str).unwrap_or_default();
            if let Some(options) = collection_item(ctx.graph, b).and_then(|i| i.options) {
                if !options.contains(option) {
                    out.push(warning(
                        self.id(),
                        b,
                        at,
                        format!("Behavior contract of '{}' has a `typeahead` reading item option '{option}', which the item contract does not list in `state`", b.component),
                    ));
                }
            }
            if t.get("resetMs")
                .and_then(Value::as_u64)
                .is_none_or(|n| n < 1)
            {
                out.push(warning(
                    self.id(),
                    b,
                    at,
                    format!("Behavior contract of '{}' has a `typeahead` whose `resetMs` is not a positive whole number", b.component),
                ));
            }
        }
        for b in &ctx.graph.behaviors {
            let Some(traversal) = b.raw.pointer("/collection/traversal") else {
                continue;
            };
            let item = collection_item(ctx.graph, b);
            let grid = traversal.get("kind").and_then(Value::as_str) == Some("grid");
            let columns = traversal.get("columns");
            let mut grid_problem = |msg: &str| {
                out.push(warning(
                    self.id(),
                    b,
                    "/collection/traversal",
                    format!(
                        "Behavior contract of '{}' has a traversal {msg}",
                        b.component
                    ),
                ));
            };
            match columns {
                Some(c) if !grid => grid_problem(&format!(
                    "with `columns` ({c}), but its `kind` is not 'grid'"
                )),
                Some(c) if c.as_u64().is_none_or(|n| n < 1) => grid_problem(&format!(
                    "with `columns` {c}, which is not a positive whole number"
                )),
                None if grid => grid_problem("of `kind` 'grid' with no `columns`"),
                _ => {}
            }
            for (key, on_item) in [("mirror", false), ("skipAll", false), ("skip", true)] {
                let mut guards = Vec::new();
                if let Some(g) = traversal.get(key) {
                    guard_facets(g, &mut guards);
                }
                for (facet, is) in guards {
                    let values = if on_item {
                        let Some(i) = &item else { continue };
                        facet_values_of(ctx.graph, &i.raw, ctx.registry, facet)
                    } else {
                        facet_values(ctx.graph, b, ctx.registry, facet)
                    };
                    let whose = if on_item { "item" } else { "group" };
                    let at = format!("/collection/traversal/{key}");
                    match values {
                        None => out.push(warning(
                            self.id(),
                            b,
                            &at,
                            format!("Behavior contract of '{}' has a traversal `{key}` reading facet '{facet}', which the {whose} contract does not declare", b.component),
                        )),
                        Some(values) => {
                            if let Some(is) = is.filter(|is| !values.contains(*is)) {
                                out.push(warning(
                                    self.id(),
                                    b,
                                    &at,
                                    format!("Behavior contract of '{}' has a traversal `{key}` testing facet '{facet}' for '{is}', which is not one of its values", b.component),
                                ));
                            }
                        }
                    }
                }
            }
            if let (Some(h), Some(i)) = (traversal.get("hierarchy"), &item) {
                let at = "/collection/traversal/hierarchy";
                let facet = h
                    .get("expanded")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                match facet_values_of(ctx.graph, &i.raw, ctx.registry, facet) {
                    None => out.push(warning(
                        self.id(),
                        b,
                        at,
                        format!("Behavior contract of '{}' has a traversal `hierarchy` reading facet '{facet}', which the item contract does not declare", b.component),
                    )),
                    Some(values) => {
                        if !(values.contains("expanded") && values.contains("collapsed")) {
                            out.push(warning(
                                self.id(),
                                b,
                                at,
                                format!("Behavior contract of '{}' has a traversal `hierarchy` reading facet '{facet}', which must have the values 'expanded' and 'collapsed'", b.component),
                            ));
                        }
                    }
                }
                for intent in ["expand", "collapse"] {
                    let handled = i
                        .raw
                        .get("transitions")
                        .and_then(Value::as_array)
                        .is_some_and(|ts| {
                            ts.iter()
                                .any(|t| t.get("on").and_then(Value::as_str) == Some(intent))
                        });
                    if !handled {
                        out.push(warning(
                            self.id(),
                            b,
                            at,
                            format!("Behavior contract of '{}' has a traversal `hierarchy`, but its item contract has no transition on '{intent}'", b.component),
                        ));
                    }
                }
            }
        }
        for b in &ctx.graph.behaviors {
            for (part, key, sem) in b
                .raw
                .pointer("/collection/item/semantics")
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .flat_map(|(p, e)| {
                    e.as_object()
                        .into_iter()
                        .flatten()
                        .map(move |(k, s)| (p, k, s))
                })
            {
                let mut guards = Vec::new();
                if let Some(w) = sem.get("when") {
                    guard_facets(w, &mut guards);
                }
                for (facet, is) in guards {
                    let bad = match facet_values(ctx.graph, b, ctx.registry, facet) {
                        None => Some(format!(
                            "reads facet '{facet}', which the group contract does not declare"
                        )),
                        Some(v) => is.filter(|is| !v.contains(*is)).map(|is| {
                            format!(
                                "tests facet '{facet}' for '{is}', which is not one of its values"
                            )
                        }),
                    };
                    if let Some(bad) = bad {
                        out.push(warning(
                            self.id(),
                            b,
                            &format!("/collection/item/semantics/{part}/{key}/when"),
                            format!("Behavior contract of '{}' has an item semantic `{key}` whose `when` {bad}", b.component),
                        ));
                    }
                }
            }
        }
        for b in &ctx.graph.behaviors {
            let state = state_ids(b);
            let range = b.raw.get("range");
            let ranges = b.raw.get("ranges").and_then(Value::as_object);
            if range.is_some() && ranges.is_some() {
                out.push(warning(
                    self.id(),
                    b,
                    "/ranges",
                    format!(
                        "Behavior contract of '{}' has both `range` and `ranges`",
                        b.component
                    ),
                ));
            }
            let blocks = range.into_iter().map(|r| ("/range".to_string(), r)).chain(
                ranges
                    .into_iter()
                    .flatten()
                    .map(|(a, r)| (format!("/ranges/{a}"), r)),
            );
            let mut values: Vec<&str> = Vec::new();
            for (at, r) in blocks {
                for k in ["value", "min", "max", "step"] {
                    let Some(o) = r.get(k).and_then(Value::as_str) else {
                        continue;
                    };
                    if !state.contains(o) {
                        out.push(warning(
                            self.id(),
                            b,
                            &format!("{at}/{k}"),
                            format!("Behavior contract of '{}' has a `range` naming '{o}', which is not in `state`", b.component),
                        ));
                    }
                }
                if let Some(o) = r.get("value").and_then(Value::as_str) {
                    if values.contains(&o) {
                        out.push(warning(
                            self.id(),
                            b,
                            &format!("{at}/value"),
                            format!("Behavior contract of '{}' has two axes holding their value in '{o}'", b.component),
                        ));
                    }
                    values.push(o);
                }
                let wrap = r.get("wrap");
                if !matches!(wrap, None | Some(Value::Bool(_)))
                    && wrap.and_then(Value::as_str) != Some("inclusive")
                {
                    out.push(warning(
                        self.id(),
                        b,
                        &format!("{at}/wrap"),
                        format!("Behavior contract of '{}' has a `wrap` range with a value that is neither a boolean nor \"inclusive\"", b.component),
                    ));
                }
                if (wrap == Some(&Value::Bool(true))
                    || wrap.and_then(Value::as_str) == Some("inclusive"))
                    && (r.get("min").is_none() || r.get("max").is_none())
                {
                    out.push(warning(
                        self.id(),
                        b,
                        &format!("{at}/wrap"),
                        format!("Behavior contract of '{}' has a `wrap` range without a `min` and a `max` option: a cycle needs both bounds", b.component),
                    ));
                }
            }
            let flat = crate::behavior::flatten(&b.raw, &ctx.graph.behavior_patterns).ok();
            let adjusts: Vec<&Value> = flat
                .iter()
                .flat_map(|m| &m.transitions)
                .filter_map(|t| t.pointer("/do/adjust"))
                .collect();
            if !adjusts.is_empty() && range.is_none() && ranges.is_none() {
                out.push(warning(
                    self.id(),
                    b,
                    "/range",
                    format!("Behavior contract of '{}' has a transition with `do.adjust` and no `range` block", b.component),
                ));
            }
            for axis in adjusts
                .iter()
                .filter_map(|a| a.get("axis").and_then(Value::as_str))
            {
                if !ranges.is_some_and(|r| r.contains_key(axis)) {
                    out.push(warning(
                        self.id(),
                        b,
                        "/ranges",
                        format!("Behavior contract of '{}' has a `do.adjust` on axis '{axis}', which its `ranges` do not declare", b.component),
                    ));
                }
            }
        }
        for b in &ctx.graph.behaviors {
            let state = state_ids(b);
            let own = b
                .raw
                .get("transitions")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            let Ok(m) = crate::behavior::flatten(&b.raw, &ctx.graph.behavior_patterns) else {
                continue;
            };
            for t in m.transitions.iter().skip(own) {
                let mut changed: Vec<&str> = t
                    .pointer("/do/toggle")
                    .and_then(Value::as_str)
                    .into_iter()
                    .collect();
                changed.extend(
                    t.pointer("/do/set")
                        .and_then(Value::as_object)
                        .into_iter()
                        .flat_map(|o| o.keys().map(String::as_str)),
                );
                changed.extend(t.pointer("/do/choose").and_then(Value::as_str));
                for o in changed
                    .into_iter()
                    .filter(|o| !state.contains(*o) && !m.published.iter().any(|p| p == o))
                {
                    out.push(warning(
                        self.id(),
                        b,
                        "/extends",
                        format!(
                            "Behavior contract of '{}' extends a pattern whose transition changes '{o}', which is not in `state`",
                            b.component
                        ),
                    ));
                }
            }
        }
        for p in &ctx.graph.behavior_patterns {
            let mut published: HashSet<String> = HashSet::new();
            let mut seen: HashSet<String> = HashSet::new();
            let mut queue = vec![p.pattern.clone()];
            while let Some(name) = queue.pop() {
                if !seen.insert(name.clone()) {
                    continue;
                }
                for q in ctx
                    .graph
                    .behavior_patterns
                    .iter()
                    .filter(|q| q.pattern == name)
                {
                    published.extend(
                        q.raw
                            .get("publishes")
                            .and_then(Value::as_array)
                            .into_iter()
                            .flatten()
                            .filter_map(|v| v.as_str().map(String::from)),
                    );
                    queue.extend(extends_of(&q.raw));
                }
            }
            for (n, t) in p
                .raw
                .get("transitions")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .enumerate()
            {
                let mut problems: Vec<(String, String)> = Vec::new();
                let at = format!("/transitions/{n}");
                if inert(t) {
                    problems.push((format!("{at}/do"), INERT.to_string()));
                }
                if let Some(i) = t
                    .get("on")
                    .and_then(Value::as_str)
                    .filter(|i| !ctx.registry.intents().contains(*i))
                {
                    problems.push((
                        format!("{at}/on"),
                        format!("has a transition on '{i}', which is not in the intents registry"),
                    ));
                }
                for c in t
                    .get("needs")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .filter(|c| !ctx.registry.capabilities().contains(*c))
                {
                    problems.push((format!("{at}/needs"), format!("has a transition needing '{c}', which is not in the capabilities registry")));
                }
                if let Some(i) = t
                    .get("on")
                    .and_then(Value::as_str)
                    .filter(|i| t.pointer("/do/raise").is_some() && !INTERACTION_EVENTS.contains(i))
                {
                    problems.push((format!("{at}/do/raise"), format!("has a transition raising `press` on '{i}', which is not an event intent")));
                }
                let mut guards = Vec::new();
                if let Some(g) = t.get("guard") {
                    guard_facets(g, &mut guards);
                }
                for (facet, is) in guards {
                    match facet_values_of(ctx.graph, &p.raw, ctx.registry, facet) {
                        None => problems.push((format!("{at}/guard"), format!("has a transition reading facet '{facet}', which the pattern neither declares nor publishes"))),
                        Some(values) => {
                            if let Some(is) = is.filter(|is| !values.contains(*is)) {
                                problems.push((format!("{at}/guard"), format!("has a transition testing facet '{facet}' for '{is}', which is not one of its values")));
                            }
                        }
                    }
                }
                if let Some(set) = t.pointer("/do/set").and_then(Value::as_object) {
                    for (o, v) in set {
                        if published.contains(o) && !v.is_boolean() {
                            problems.push((format!("{at}/do"), format!("has a transition setting interaction facet '{o}' to a value other than true or false")));
                        }
                    }
                }
                for (path, msg) in problems {
                    out.push(Diagnostic {
                        file: p.file.clone(),
                        token: None,
                        rule_id: Some(self.id().to_string()),
                        severity: crate::report::Severity::Warning,
                        message: format!("Behavior pattern '{}' {msg}", p.pattern),
                        instance_path: Some(path),
                        schema_path: None,
                    });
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
    use crate::validate::rules::behavior_util::test_util::{good, graph, run, Case};

    fn check(edit: impl FnOnce(&mut serde_json::Value)) -> Vec<String> {
        let mut c = good();
        edit(&mut c);
        run(&Rule, &graph(vec![c]))
    }

    #[test]
    fn well_formed_transitions_are_clean() {
        assert!(check(|_| {}).is_empty());
        assert!(check(|c| {
            c["transitions"][0]["guard"] = json!({ "all": [{ "facet": "disabled", "is": "false" }, { "not": { "facet": "hovered", "is": "true" } }] });
            c["transitions"][0]["needs"] = json!(["pointer-hover"]);
        })
        .is_empty());
    }

    #[test]
    fn a_bubbled_event_names_a_declared_alias() {
        let found = check(|c| c["transitions"][0]["on"] = json!("ghost.change"));
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].contains("does not declare 'ghost'"), "{found:?}");
    }

    /// A host on `calendar.<event>` over a calendar contract the test edits.
    fn bubbled(event: &str, calendar: serde_json::Value) -> Vec<String> {
        use crate::graph::{BehaviorPatternRecord, BehaviorRecord};
        use crate::validate::rules::behavior_util::test_util::{composing, with_calendar};
        let mut host = good();
        composing(&mut host);
        host["transitions"]
            .as_array_mut()
            .unwrap()
            .push(json!({ "on": format!("calendar.{event}"), "do": { "toggle": "isSelected" } }));
        let mut g = with_calendar(vec![host]);
        g.behavior_patterns.push(BehaviorPatternRecord {
            pattern: "toggle".into(),
            file: "behaviors/patterns/toggle.json".into(),
            raw: json!({ "pattern": "toggle", "transitions": [{ "on": "activate", "do": { "toggle": "isSelected" }, "emit": "change" }] }),
        });
        g.behaviors.push(BehaviorRecord {
            component: "radio-button".into(),
            file: "behaviors/radio-button.json".into(),
            raw: json!({ "component": "radio-button", "extends": ["toggle"] }),
        });
        g.behaviors
            .iter_mut()
            .find(|b| b.component == "calendar")
            .unwrap()
            .raw = calendar;
        run(&Rule, &g)
            .into_iter()
            .filter(|m| m.contains("never raises") || m.contains("does not declare"))
            .collect()
    }

    #[test]
    fn a_bubbled_event_must_be_one_the_composed_contract_raises() {
        let bare = json!({ "component": "calendar" });
        let found = bubbled("change", bare.clone());
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].contains("never raises 'change'"), "{found:?}");
        let own = json!({ "component": "calendar", "transitions": [{ "on": "activate", "do": {}, "emit": "change" }] });
        assert!(bubbled("change", own).is_empty());
        // The event comes from an extended pattern, a named item contract and the grid.
        let from_pattern = json!({ "component": "calendar", "extends": ["toggle"] });
        assert!(bubbled("change", from_pattern).is_empty());
        let from_item =
            json!({ "component": "calendar", "collection": { "item": "radio-button" } });
        assert!(bubbled("change", from_item).is_empty());
        let grid = json!({ "component": "calendar", "collection": { "traversal": { "kind": "grid", "columns": 7 } } });
        assert!(bubbled("visible-range-change", grid).is_empty());
        assert_eq!(bubbled("visible-range-change", bare).len(), 1);
    }

    #[test]
    fn a_composed_when_reads_declared_facets_and_values() {
        use crate::validate::rules::behavior_util::test_util::{composing, with_calendar};
        let check = |when: serde_json::Value| {
            let mut host = good();
            composing(&mut host);
            host["composes"]["calendar"]["when"] = when;
            run(&Rule, &with_calendar(vec![host]))
                .into_iter()
                .filter(|m| !m.contains("can dangle"))
                .collect::<Vec<_>>()
        };
        assert!(check(json!({ "facet": "open", "is": "true" })).is_empty());
        let m = check(json!({ "not": { "facet": "ghost", "is": "true" } }));
        assert!(
            m.iter().any(|m| m.contains("reading facet 'ghost'")),
            "{m:?}"
        );
        let m = check(json!({ "facet": "open", "is": "maybe" }));
        assert!(m.iter().any(|m| m.contains("for 'maybe'")), "{m:?}");
    }

    #[test]
    fn an_initial_focus_in_a_when_session_warns() {
        use crate::validate::rules::behavior_util::test_util::{composing, with_calendar};
        let check = |when: bool| {
            let mut host = good();
            composing(&mut host);
            if when {
                host["composes"]["calendar"]["when"] = json!({ "facet": "open", "is": "true" });
            }
            run(&Rule, &with_calendar(vec![host]))
                .into_iter()
                .filter(|m| m.contains("can dangle"))
                .count()
        };
        assert_eq!(check(true), 1);
        assert_eq!(check(false), 0);
    }

    fn pattern_graph(edit: impl FnOnce(&mut serde_json::Value)) -> Vec<String> {
        let mut g = graph(vec![]);
        let mut raw = json!({
            "pattern": "interactive",
            "publishes": ["hovered", "pressed"],
            "transitions": [
                { "on": "press-start", "do": { "set": { "pressed": true } } },
                { "on": "press-end", "guard": { "facet": "pressed", "is": "true" }, "do": { "set": { "pressed": false }, "raise": "press" } }
            ]
        });
        edit(&mut raw);
        g.behavior_patterns[0].raw = raw;
        run(&Rule, &g)
    }

    #[test]
    fn pattern_transitions_are_checked() {
        assert!(pattern_graph(|_| {}).is_empty());
        let cases: Vec<Case> = vec![
            (
                Box::new(|p| p["transitions"][0]["do"] = json!({})),
                "empty `do` and no `emit`",
            ),
            (
                Box::new(|p| p["transitions"][0]["on"] = json!("tap")),
                "not in the intents registry",
            ),
            (
                Box::new(|p| p["transitions"][0]["needs"] = json!(["telepathy"])),
                "capabilities registry",
            ),
            (
                Box::new(|p| p["transitions"][0]["do"] = json!({ "set": { "pressed": "yes" } })),
                "other than true or false",
            ),
            (
                Box::new(|p| p["transitions"][1]["guard"]["facet"] = json!("focusVisible")),
                "neither declares nor publishes",
            ),
            (
                Box::new(|p| p["transitions"][1]["guard"]["is"] = json!("maybe")),
                "not one of its values",
            ),
        ];
        for (edit, why) in cases {
            let m = pattern_graph(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn a_pattern_may_change_state_the_extending_contract_lists() {
        let toggle = json!({
            "pattern": "toggle",
            "extends": ["interactive"],
            "facets": { "disabled": { "from": "isDisabled", "values": { "false": false, "true": true } } },
            "transitions": [{ "on": "activate", "guard": { "facet": "disabled", "is": "false" }, "do": { "toggle": "isSelected" } }]
        });
        let mut ok = good();
        ok["extends"] = json!(["toggle"]);
        ok["transitions"] = json!([]);
        let mut g = graph(vec![ok.clone()]);
        g.behavior_patterns
            .push(crate::graph::BehaviorPatternRecord {
                pattern: "toggle".into(),
                file: "behaviors/patterns/toggle.json".into(),
                raw: toggle.clone(),
            });
        assert!(run(&Rule, &g).is_empty(), "{:?}", run(&Rule, &g));
        ok["state"] = json!(["isDisabled"]);
        let mut g = graph(vec![ok]);
        g.behavior_patterns
            .push(crate::graph::BehaviorPatternRecord {
                pattern: "toggle".into(),
                file: "behaviors/patterns/toggle.json".into(),
                raw: toggle,
            });
        let m = run(&Rule, &g);
        assert!(
            m.iter().any(|m| m.contains("changes 'isSelected'")),
            "{m:?}"
        );
    }

    #[test]
    fn flags_each_bad_transition() {
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| {
                    c["transitions"][0]["do"] = json!({});
                    c["transitions"][0].as_object_mut().unwrap().remove("emit");
                }),
                "empty `do` and no `emit`",
            ),
            (
                Box::new(|c| c["transitions"][0]["on"] = json!("tap")),
                "not in the intents registry",
            ),
            (
                Box::new(|c| c["parts"]["track"]["press"] = json!("tap")),
                "not in the intents registry",
            ),
            (
                Box::new(|c| c["parts"]["track"]["handles"] = json!(["navigate-sideways"])),
                "handling 'navigate-sideways'",
            ),
            (
                Box::new(|c| c["transitions"][0]["needs"] = json!(["telepathy"])),
                "capabilities registry",
            ),
            (
                Box::new(|c| c["transitions"][0]["guard"]["facet"] = json!("readOnly")),
                "does not declare",
            ),
            (
                Box::new(|c| c["transitions"][0]["guard"]["is"] = json!("maybe")),
                "not one of its values",
            ),
            (
                Box::new(|c| {
                    c["transitions"][0]["do"] =
                        json!({ "set": { "isSelected": true }, "raise": "press" })
                }),
                "not an event intent",
            ),
            (
                Box::new(|c| {
                    c["transitions"] = json!([{ "on": "press-end", "do": { "raise": "press" } }]);
                    c["parts"]["track"].as_object_mut().unwrap().remove("press");
                }),
                "no part declares `press`",
            ),
            (
                Box::new(|c| c["state"] = json!(["isSelected", "isDisabled", "pressed"])),
                "also an interaction facet",
            ),
            (
                Box::new(|c| c["transitions"][0]["do"] = json!({ "toggle": "isGhost" })),
                "not in `state`",
            ),
            (
                Box::new(
                    |c| c["transitions"][0]["do"] = json!({ "set": { "isSelected": { "not": { "facet": "checked", "is": "mixed" } } } }),
                ),
                "not one of its values",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_a_typeahead_that_reads_no_item_option_or_never_resets() {
        let with = |t: serde_json::Value| {
            check(move |c| {
                c["collection"] = json!({
                    "slot": "default",
                    "item": { "state": ["label"] },
                    "typeahead": t
                })
            })
        };
        assert!(with(json!({ "option": "label", "resetMs": 500 })).is_empty());
        let m = with(json!({ "option": "title", "resetMs": 500 }));
        assert!(m.iter().any(|m| m.contains("item option 'title'")), "{m:?}");
        let m = with(json!({ "option": "label", "resetMs": 0 }));
        assert!(m.iter().any(|m| m.contains("`resetMs`")), "{m:?}");
    }

    #[test]
    fn flags_a_range_option_outside_state_and_adjust_without_a_range() {
        let m = check(|c| {
            c["range"] = json!({ "value": "isGhost" });
        });
        assert!(m.iter().any(|m| m.contains("naming 'isGhost'")), "{m:?}");
        let m = check(|c| c["transitions"][0]["do"] = json!({ "adjust": { "to": "min" } }));
        assert!(
            m.iter().any(|m| m.contains("`do.adjust` and no `range`")),
            "{m:?}"
        );
        assert!(check(|c| c["range"] = json!({ "value": "isSelected" })).is_empty());
    }

    #[test]
    fn flags_axis_and_wrap_mistakes_in_ranges() {
        fn axes(c: &mut serde_json::Value) {
            c["ranges"] = json!({
                "x": { "value": "isSelected", "min": "isSelected", "max": "isSelected" },
                "y": { "value": "isDisabled" }
            });
        }
        assert!(check(axes).is_empty());
        assert!(check(|c| {
            axes(c);
            c["transitions"][0]["do"] = json!({ "adjust": { "to": "min", "axis": "y" } });
        })
        .is_empty());
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| {
                    axes(c);
                    c["range"] = json!({ "value": "isSelected" });
                }),
                "both `range` and `ranges`",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["y"]["value"] = json!("isSelected");
                }),
                "two axes holding their value in 'isSelected'",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["x"]["step"] = json!("isGhost");
                }),
                "naming 'isGhost'",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["y"]["wrap"] = json!(true);
                }),
                "`wrap` range without a `min` and a `max`",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["y"]["wrap"] = json!(true);
                    c["ranges"]["y"]["min"] = json!("isDisabled");
                }),
                "`wrap` range without a `min` and a `max`",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["y"]["wrap"] = json!(true);
                    c["ranges"]["y"]["max"] = json!("isDisabled");
                }),
                "`wrap` range without a `min` and a `max`",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["y"]["wrap"] = json!("inclusive");
                }),
                "`wrap` range without a `min` and a `max`",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["ranges"]["x"]["wrap"] = json!("closed");
                }),
                "neither a boolean nor \"inclusive\"",
            ),
            (
                Box::new(|c| {
                    axes(c);
                    c["transitions"][0]["do"] = json!({ "adjust": { "to": "min", "axis": "z" } });
                }),
                "axis 'z', which its `ranges` do not declare",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_an_item_semantic_when_that_does_not_resolve() {
        let with = |when: serde_json::Value| {
            check(move |c| {
                c["collection"] = json!({ "slot": "default", "item": { "semantics": { "p": {
                    "selected": { "ariaState": "aria-checked", "map": {}, "when": when } } } } })
            })
        };
        assert!(with(json!({ "facet": "disabled", "is": "false" })).is_empty());
        let m = with(json!({ "not": { "facet": "ghost", "is": "true" } }));
        assert!(
            m.iter().any(|m| m.contains("`when` reads facet 'ghost'")),
            "{m:?}"
        );
        let m = with(json!({ "facet": "disabled", "is": "maybe" }));
        assert!(
            m.iter().any(|m| m.contains("not one of its values")),
            "{m:?}"
        );
        let mut c = good();
        c["collection"] = json!({ "slot": "default", "item": { "semantics": { "p": {
            "selected": { "ariaState": "aria-checked", "map": {}, "when": { "facet": "ghost", "is": "x" } } } } } });
        let g = graph(vec![c]);
        let exceptions = std::collections::HashSet::new();
        let ctx = crate::validate::rule::ValidationContext {
            graph: &g,
            naming_exceptions: &exceptions,
            registry: crate::registry::RegistryData::embedded(),
            manifest: None,
        };
        let paths: Vec<_> = crate::validate::rule::ValidationRule::validate(&Rule, &ctx)
            .into_iter()
            .filter_map(|d| d.instance_path)
            .collect();
        assert!(
            paths.contains(&"/collection/item/semantics/p/selected/when".to_string()),
            "{paths:?}"
        );
    }

    #[test]
    fn flags_a_collection_traversal_and_choose_that_do_not_resolve() {
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| {
                    c["collection"] = json!({ "slot": "default", "item": "switch",
                        "traversal": { "skip": { "facet": "ghost", "is": "true" } } })
                }),
                "traversal `skip` reading facet 'ghost'",
            ),
            (
                Box::new(|c| {
                    c["collection"] = json!({ "slot": "default", "item": "switch",
                        "traversal": { "skipAll": { "facet": "ghost", "is": "true" } } })
                }),
                "traversal `skipAll` reading facet 'ghost'",
            ),
            (
                Box::new(|c| {
                    c["collection"] = json!({ "slot": "default", "item": "switch",
                        "traversal": { "mirror": { "facet": "disabled", "is": "maybe" } } })
                }),
                "not one of its values",
            ),
            (
                Box::new(|c| c["transitions"][0]["do"] = json!({ "choose": "isGhost" })),
                "changing 'isGhost'",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    fn tree(c: &mut serde_json::Value) {
        c["collection"] = json!({ "slot": "default",
            "item": {
                "state": ["isExpanded"],
                "facets": { "expanded": { "from": "isExpanded", "values": { "collapsed": false, "expanded": true } } },
                "transitions": [
                    { "on": "expand", "do": { "set": { "isExpanded": true } }, "emit": "change" },
                    { "on": "collapse", "do": { "set": { "isExpanded": false } }, "emit": "change" }
                ]
            },
            "traversal": { "hierarchy": { "expanded": "expanded" } } });
    }

    #[test]
    fn flags_a_grid_traversal_that_is_not_well_formed() {
        let grid = |c: &mut serde_json::Value, t: serde_json::Value| {
            tree(c);
            c["collection"]["traversal"] = t;
        };
        assert!(check(|c| grid(c, json!({ "kind": "grid", "columns": 7 }))).is_empty());
        let cases: Vec<Case> = vec![
            (
                Box::new(move |c| grid(c, json!({ "kind": "grid" }))),
                "'grid' with no `columns`",
            ),
            (
                Box::new(move |c| grid(c, json!({ "columns": 7 }))),
                "its `kind` is not 'grid'",
            ),
            (
                Box::new(move |c| grid(c, json!({ "kind": "list", "columns": 7 }))),
                "its `kind` is not 'grid'",
            ),
            (
                Box::new(move |c| grid(c, json!({ "kind": "grid", "columns": 0 }))),
                "not a positive whole number",
            ),
            (
                Box::new(move |c| grid(c, json!({ "kind": "grid", "columns": 2.5 }))),
                "not a positive whole number",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
    }

    #[test]
    fn flags_a_traversal_hierarchy_that_does_not_resolve() {
        assert!(check(tree).is_empty());
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| {
                    tree(c);
                    c["collection"]["traversal"]["hierarchy"]["expanded"] = json!("ghost");
                }),
                "`hierarchy` reading facet 'ghost'",
            ),
            (
                Box::new(|c| {
                    tree(c);
                    c["collection"]["item"]["facets"]["expanded"]["values"] =
                        json!({ "closed": false, "open": true });
                }),
                "must have the values 'expanded' and 'collapsed'",
            ),
            (
                Box::new(|c| {
                    tree(c);
                    c["collection"]["item"]["transitions"][0]["on"] = json!("activate");
                }),
                "no transition on 'expand'",
            ),
            (
                Box::new(|c| {
                    tree(c);
                    c["collection"]["item"]["transitions"][1]["on"] = json!("activate");
                }),
                "no transition on 'collapse'",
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
    fn flags_an_overlay_that_contradicts_its_contract() {
        assert!(check(|c| overlay(c, true)).is_empty());
        assert!(check(|c| overlay(c, false)).is_empty());
        let cases: Vec<Case> = vec![
            (
                Box::new(|c| {
                    overlay(c, true);
                    c["facets"].as_object_mut().unwrap().remove("open");
                }),
                "must declare it with the values 'false' and 'true'",
            ),
            (
                Box::new(|c| {
                    overlay(c, true);
                    c["semantics"]["track"]
                        .as_object_mut()
                        .unwrap()
                        .remove("modal");
                }),
                "exposes no `aria-modal`",
            ),
            (
                Box::new(|c| {
                    overlay(c, true);
                    c["overlay"]["modal"] = json!(false);
                }),
                "non-modal `overlay`, but exposes `aria-modal`",
            ),
            (
                Box::new(|c| {
                    overlay(c, true);
                    c["transitions"].as_array_mut().unwrap().push(
                        json!({ "on": "press-outside", "do": { "set": { "isSelected": false } } }),
                    );
                }),
                "only a non-modal popup may have",
            ),
        ];
        for (edit, why) in cases {
            let m = check(edit);
            assert!(m.iter().any(|m| m.contains(why)), "{why}: {m:?}");
        }
        assert!(check(|c| {
            overlay(c, false);
            c["transitions"]
                .as_array_mut()
                .unwrap()
                .push(json!({ "on": "press-outside", "do": { "set": { "isSelected": false } } }));
        })
        .is_empty());
    }
}
