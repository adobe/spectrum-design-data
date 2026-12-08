// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The group half of the reference runner: a contract with a `collection` block
//! (spec/behavior-contract.md, "Collections"). The group is one machine `Run`; each item is
//! another `Run` of the item contract, and a logical focus index says which item the arrows
//! are on. Items are addressed by index only. Whether the adapter moves DOM focus, scrolls or
//! types ahead is not modeled.

use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::session::Held;
use super::{aria_state, holds, init_options, option, show, tree_items, Machine, Run};
use crate::registry::RegistryData;

/// Intents a group with a `collection` resolves itself instead of running a transition.
pub(super) const NAVIGATION: &[&str] = &[
    "navigate-next",
    "navigate-previous",
    "navigate-first",
    "navigate-last",
    "navigate-in",
    "navigate-out",
    "navigate-page-next",
    "navigate-page-previous",
    "navigate-year-next",
    "navigate-year-previous",
];

pub(super) struct Group<'a> {
    contract: Held<'a, Value>,
    item_m: Held<'a, Machine>,
    items: Vec<Run<'a>>,
    focus: usize,
    /// Index of each item's parent (`None` for a top-level item); all `None` without `children`.
    parent: Vec<Option<usize>>,
    /// The item facet that says whether an item is expanded, from `traversal.hierarchy`.
    hierarchy: Option<String>,
    /// Whether `traversal.skipAll` holds for the group's facets on the move in progress.
    all_skipped: bool,
    /// The intent that is running was `navigate-previous`: a popup that opens on it opens at the
    /// last item (when nothing is selected).
    pub(super) edge_last: bool,
    /// An item chose while the collection's `selectAndClose` holds: the host closes the popup.
    close_pending: bool,
    /// `overlay.virtualFocus`: the item the group is on is only virtually focused, and
    /// `aria-activedescendant` names it once `active`.
    virtual_focus: bool,
    /// A virtually focused item exists (an arrow key or an open on one chose it): typing, a close
    /// and an open by anything else leave none.
    pub(super) active: bool,
    /// The intent that is running is a `navigate-*`: a popup that opens on it focuses an item
    /// virtually.
    pub(super) navigated: bool,
    /// The characters typed since the clock last reset the buffer, and the clock when the last
    /// one arrived (`collection.typeahead`).
    typed: String,
    typed_at: u64,
}

/// A literal or a `{ "facet": id }` reference, read as the string the facet value or literal
/// stands for (`true` and `false` read as "true" and "false").
fn resolve(spec: Option<&Value>, facets: &BTreeMap<String, String>) -> Option<String> {
    match spec? {
        Value::String(s) => Some(s.clone()),
        Value::Bool(b) => Some(b.to_string()),
        Value::Object(o) => facets.get(o.get("facet")?.as_str()?).cloned(),
        _ => None,
    }
}

impl<'a> Group<'a> {
    fn col(&self) -> &Value {
        &self.contract["collection"]
    }

    pub(super) fn new(
        contract: Held<'a, Value>,
        item_m: Held<'a, Machine>,
        registry: &'a RegistryData,
        caps: Held<'a, std::collections::HashSet<String>>,
        start: &Map<String, Value>,
    ) -> Result<Self, String> {
        let col = contract
            .get("collection")
            .ok_or("the contract has no `collection`")?;
        let hierarchy = match col.pointer("/traversal/hierarchy") {
            None => None,
            Some(h) => Some(
                h.get("expanded")
                    .and_then(Value::as_str)
                    .ok_or("`traversal.hierarchy` names no `expanded` facet")?
                    .to_string(),
            ),
        };
        let nodes = tree_items(
            start
                .get("items")
                .and_then(Value::as_array)
                .map_or(&[][..], Vec::as_slice),
        );
        let mut items = Vec::new();
        let mut parent = Vec::new();
        for (i, (node, up)) in nodes.into_iter().enumerate() {
            let mut options = node
                .as_object()
                .cloned()
                .ok_or_else(|| format!("start item {i} is not an object of options"))?;
            if let Some(kids) = options.remove("children") {
                if hierarchy.is_none() {
                    return Err(format!(
                        "start item {i} has `children`, but the collection's traversal declares no `hierarchy`"
                    ));
                }
                if !kids.is_array() {
                    return Err(format!("start item {i}: `children` is not a list of items"));
                }
            }
            if let Some(k) = options
                .keys()
                .find(|k| !item_m.state.contains(k) && registry.environment_property(k).is_none())
            {
                return Err(format!(
                    "start item {i} sets '{k}', which the item contract does not list in `state`"
                ));
            }
            parent.push(up);
            items.push(Run {
                m: item_m.clone(),
                registry,
                caps: caps.clone(),
                options: init_options(registry, options)?,
                interaction: item_m
                    .published
                    .iter()
                    .map(|p| (p.clone(), false))
                    .collect(),
                depth: 0,
                in_group: true,
                pending: Vec::new(),
                position: None,
                axis: None,
                clock: 0,
            });
        }
        let focus = start.get("focused").and_then(Value::as_u64).unwrap_or(0) as usize;
        if focus >= items.len().max(1) {
            return Err(format!(
                "starts focused on item {focus}, but there are {} items",
                items.len()
            ));
        }
        let group = Group {
            contract: contract.clone(),
            item_m,
            items,
            focus,
            parent,
            hierarchy,
            all_skipped: false,
            edge_last: false,
            close_pending: false,
            virtual_focus: contract
                .pointer("/overlay/virtualFocus")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            active: false,
            navigated: false,
            typed: String::new(),
            typed_at: 0,
        };
        if !group.items.is_empty() && !group.visible()?.contains(&focus) {
            return Err(format!(
                "starts focused on item {focus}, which is inside a collapsed item"
            ));
        }
        Ok(group)
    }

    fn children(&self, i: usize) -> Vec<usize> {
        (0..self.items.len())
            .filter(|c| self.parent[*c] == Some(i))
            .collect()
    }

    /// Whether item `i` is expanded: the `hierarchy` facet reads `expanded`.
    fn expanded(&self, i: usize) -> Result<bool, String> {
        let Some(name) = &self.hierarchy else {
            return Ok(false);
        };
        let facets = self.items[i].facets();
        let got = facets.get(name).ok_or_else(|| {
            format!("`traversal.hierarchy` reads facet '{name}', which item {i} has no value for")
        })?;
        Ok(got == "expanded")
    }

    /// The items traversal can reach, in document order: those with no collapsed ancestor.
    fn visible(&self) -> Result<Vec<usize>, String> {
        let mut shown = vec![false; self.items.len()];
        let mut out = Vec::new();
        for i in 0..self.items.len() {
            shown[i] = match self.parent[i] {
                None => true,
                Some(p) => shown[p] && self.expanded(p)?,
            };
            if shown[i] {
                out.push(i);
            }
        }
        Ok(out)
    }

    /// The nearest visible ancestor (or itself): where the focus goes when its item is hidden.
    fn settle_focus(&mut self) -> Result<(), String> {
        if self.items.is_empty() {
            return Ok(());
        }
        let visible = self.visible()?;
        while !visible.contains(&self.focus) {
            self.focus =
                self.parent[self.focus].ok_or("the focused item has no visible ancestor")?;
        }
        Ok(())
    }

    /// `aria-level`, `aria-setsize` and `aria-posinset` of item `i`, counted from the nesting.
    fn structure(&self, i: usize) -> [(&'static str, String); 3] {
        let mut level = 1;
        let mut up = self.parent[i];
        while let Some(p) = up {
            level += 1;
            up = self.parent[p];
        }
        let siblings: Vec<usize> = (0..self.items.len())
            .filter(|s| self.parent[*s] == self.parent[i])
            .collect();
        let pos = siblings.iter().position(|s| *s == i).unwrap_or(0) + 1;
        [
            ("aria-level", level.to_string()),
            ("aria-setsize", siblings.len().to_string()),
            ("aria-posinset", pos.to_string()),
        ]
    }

    /// Whether the traversal `mirror` guard holds: the runner then swaps ArrowLeft and ArrowRight
    /// before it looks the key up in the bindings.
    pub(super) fn mirrors(&self, group_facets: &BTreeMap<String, String>) -> Result<bool, String> {
        match self.col().pointer("/traversal/mirror") {
            Some(g) => holds(g, group_facets),
            None => Ok(false),
        }
    }

    /// `selectAndClose` as `(option, event)` when an item chose since the last call: the host
    /// sets the option to `false` and raises the event.
    pub(super) fn take_close(&mut self) -> Option<(String, String)> {
        if !std::mem::take(&mut self.close_pending) {
            return None;
        }
        let c = self.col().get("selectAndClose")?;
        Some((
            c.get("option")?.as_str()?.to_string(),
            c.get("emit")?.as_str()?.to_string(),
        ))
    }

    /// The role of the items now, from `itemRole` and the group's facets.
    pub(super) fn item_role(&self, group_facets: &BTreeMap<String, String>) -> Option<String> {
        let r = self.col().get("itemRole")?;
        let v = group_facets.get(r.get("facet")?.as_str()?)?;
        Some(r.get("values")?.get(v)?.as_str()?.to_string())
    }

    /// A popup opened: the logical focus goes to the selected item, else the first (the last
    /// when it opened on `navigate-previous`), over the items traversal does not skip.
    pub(super) fn focus_on_open(&mut self) -> Result<bool, String> {
        self.all_skipped = false;
        let visible = self.visible()?;
        let chosen = self
            .item_m
            .transitions
            .iter()
            .find_map(|t| t.pointer("/do/choose").and_then(Value::as_str))
            .map(|o| self.on_set(o))
            .unwrap_or_default();
        let mut order = visible.clone();
        if self.edge_last {
            order.reverse();
        }
        let mut target = None;
        for at in chosen
            .into_iter()
            .filter(|i| visible.contains(i))
            .chain(order)
        {
            if !self.skipped(at)? {
                target = Some(at);
                break;
            }
        }
        if let Some(at) = target {
            self.focus = at;
        }
        Ok(target.is_some())
    }

    pub(super) fn virtual_focus(&self) -> bool {
        self.virtual_focus
    }

    /// The press intent of the item part, the one a choose runs.
    fn item_press(&self) -> Option<String> {
        self.item_m
            .parts
            .values()
            .find_map(|p| p.get("press").and_then(Value::as_str))
            .map(String::from)
    }

    /// Enter on a virtually focused item: the host's `activate` chooses it instead of running
    /// the host's own transition. `None` when no item is virtually focused.
    pub(super) fn choose_virtual(
        &mut self,
        group_facets: &BTreeMap<String, String>,
    ) -> Result<Option<Vec<Value>>, String> {
        if !self.virtual_focus || !self.active {
            return Ok(None);
        }
        let press = self.item_press().ok_or(
            "`virtualFocus` chooses the focused item, but no part of the item declares `press`",
        )?;
        let at = self.focus;
        self.item_step(group_facets, at, &press, Some("keyboard"))
            .map(Some)
    }

    /// An arrow key on a popup with no virtually focused item: it focuses the selected item, else
    /// the first (the last on `navigate-previous`), as an open on that key does.
    pub(super) fn focus_virtually(&mut self) -> Result<bool, String> {
        self.active = self.focus_on_open()?;
        Ok(self.active)
    }

    /// The host is an overlay (its `open` facet shows the items).
    pub(super) fn popup(&self) -> bool {
        self.contract.get("overlay").is_some()
    }

    pub(super) fn item_machine(&self) -> &Machine {
        &self.item_m
    }

    fn on_set(&self, opt: &str) -> Vec<usize> {
        (0..self.items.len())
            .filter(|i| option(&self.items[*i].options, opt) == Value::Bool(true))
            .collect()
    }

    /// An intent addressed to item `i`, with the group's `choose` applied to what it asked for.
    pub(super) fn item_step(
        &mut self,
        group_facets: &BTreeMap<String, String>,
        i: usize,
        intent: &str,
        via: Option<&str>,
    ) -> Result<Vec<Value>, String> {
        if i >= self.items.len() {
            return Err(format!(
                "addresses item {i}, but there are {} items",
                self.items.len()
            ));
        }
        let mut raised = self.items[i].step(intent, via)?;
        let pending = std::mem::take(&mut self.items[i].pending);
        if !pending.is_empty()
            && resolve(self.col().pointer("/choose/mode"), group_facets).as_deref() == Some("none")
        {
            if let Some(name) = self
                .col()
                .pointer("/choose/emitWhenNone")
                .and_then(Value::as_str)
            {
                raised.push(json!({ name: { "item": i } }));
            }
        }
        if !pending.is_empty()
            && self.col().get("selectAndClose").is_some()
            && resolve(self.col().pointer("/choose/mode"), group_facets).as_deref()
                == Some("single")
        {
            self.close_pending = true;
        }
        for (opt, emit) in pending {
            let before = self.on_set(&opt);
            self.choose(group_facets, i, &opt);
            let after = self.on_set(&opt);
            if before != after {
                if let Some(name) = emit {
                    raised.push(json!({ name: { opt: after } }));
                }
            }
        }
        // Collapsing an item that holds the focus (or an ancestor of it) hides the focus.
        self.settle_focus()?;
        Ok(raised)
    }

    /// `do.choose` for item `i` and option `opt`, by the group's `choose` mode.
    fn choose(&mut self, group_facets: &BTreeMap<String, String>, i: usize, opt: &str) {
        let mode = resolve(self.col().pointer("/choose/mode"), group_facets);
        let allows_empty = resolve(self.col().pointer("/choose/allowsEmpty"), group_facets)
            .as_deref()
            == Some("true");
        let on = option(&self.items[i].options, opt) == Value::Bool(true);
        let set = |g: &mut Self, at: usize, v: bool| {
            g.items[at].options.insert(opt.to_string(), Value::Bool(v));
        };
        match mode.as_deref() {
            Some("single") => {
                if on && !allows_empty {
                    return;
                }
                for at in 0..self.items.len() {
                    set(self, at, !on && at == i);
                }
            }
            Some("multiple") => {
                if on && !allows_empty && self.on_set(opt).len() <= 1 {
                    return;
                }
                set(self, i, !on);
            }
            _ => {}
        }
    }

    fn skipped(&self, i: usize) -> Result<bool, String> {
        if self.all_skipped {
            return Ok(true);
        }
        match self.col().pointer("/traversal/skip") {
            Some(g) => holds(g, &self.items[i].facets()),
            None => Ok(false),
        }
    }

    /// A `navigate-*` intent: move the logical focus by index, over items the `skip` guard does
    /// not skip, then select on move when the traversal says so.
    pub(super) fn navigate(
        &mut self,
        group_facets: &BTreeMap<String, String>,
        registry: &RegistryData,
        intent: &str,
        axis: Option<&str>,
    ) -> Result<Vec<Value>, String> {
        // A collection with no `traversal` declares no navigation: `navigate-*` does nothing.
        if self.col().get("traversal").is_none() {
            return Ok(vec![]);
        }
        if group_facets.iter().any(|(name, value)| {
            value == "true"
                && registry
                    .facet(name)
                    .is_some_and(|f| f.blocks_interaction.contains(intent))
        }) {
            return Ok(vec![]);
        }
        self.all_skipped = match self.col().pointer("/traversal/skipAll") {
            Some(g) => holds(g, group_facets)?,
            None => false,
        };
        let visible = self.visible()?;
        if visible.is_empty() {
            return Ok(vec![]);
        }
        let pos = visible
            .iter()
            .position(|v| *v == self.focus)
            .ok_or("the focus is on an item inside a collapsed item")? as i64;
        let wrap = self.col().pointer("/traversal/wrap") == Some(&Value::Bool(true));
        let flag =
            |k: &str| self.col().pointer(&format!("/traversal/{k}")) == Some(&Value::Bool(true));
        let mut target = None;
        // A grid: the line the move runs along (the whole list, a row, or a column).
        let columns = self
            .col()
            .pointer("/traversal/columns")
            .and_then(Value::as_u64)
            .filter(|_| self.col().pointer("/traversal/kind") == Some(&json!("grid")))
            .map(|c| c as usize);
        if columns.is_some() {
            let range = |unit: &str, dir: &str| {
                vec![json!({ "visible-range-change": { "direction": dir, "unit": unit } })]
            };
            if let Some(dir) = intent.strip_prefix("navigate-page-") {
                return Ok(range("page", dir));
            }
            if let Some(dir) = intent.strip_prefix("navigate-year-") {
                return Ok(range("year", dir));
            }
        }
        let mut line: Vec<usize> = visible.clone();
        let mut pos = pos;
        if let Some(c) = columns {
            let (p, row_start) = (pos as usize, pos as usize / c * c);
            match axis {
                None => {}
                Some("column") if intent == "navigate-first" || intent == "navigate-last" => {
                    line = visible[row_start..(row_start + c).min(visible.len())].to_vec();
                    pos = (p - row_start) as i64;
                }
                Some("row") => {
                    line = visible.iter().skip(p % c).step_by(c).copied().collect();
                    pos = (p / c) as i64;
                }
                Some("column") => {}
                Some(other) => {
                    return Err(format!(
                        "the grid has no axis '{other}' (use `row` or `column`)"
                    ))
                }
            }
        }
        let n = line.len() as i64;
        let visible = line;
        match intent {
            "navigate-next" | "navigate-previous" => {
                let dir: i64 = if intent == "navigate-next" { 1 } else { -1 };
                for k in 1..n {
                    let at = pos + dir * k;
                    let at = if wrap {
                        at.rem_euclid(n)
                    } else if (0..n).contains(&at) {
                        at
                    } else {
                        break;
                    };
                    let at = visible[at as usize];
                    if !self.skipped(at)? {
                        target = Some(at);
                        break;
                    }
                }
            }
            "navigate-first" | "navigate-last" => {
                let first = intent == "navigate-first";
                if flag(if first { "first" } else { "last" }) {
                    let order: Vec<usize> = if first {
                        visible.clone()
                    } else {
                        visible.iter().rev().copied().collect()
                    };
                    for at in order {
                        if !self.skipped(at)? {
                            target = Some(at);
                            break;
                        }
                    }
                }
            }
            "navigate-in" | "navigate-out" if self.hierarchy.is_some() => {
                let from = self.focus;
                let kids = self.children(from);
                let open = !kids.is_empty() && self.expanded(from)?;
                if intent == "navigate-in" {
                    if kids.is_empty() {
                        return Ok(vec![]);
                    }
                    if !open {
                        return self.item_step(group_facets, from, "expand", Some("keyboard"));
                    }
                    for k in kids {
                        if !self.skipped(k)? {
                            target = Some(k);
                            break;
                        }
                    }
                } else if open {
                    return self.item_step(group_facets, from, "collapse", Some("keyboard"));
                } else if let Some(p) = self.parent[from] {
                    if !self.skipped(p)? {
                        target = Some(p);
                    }
                }
            }
            _ => {}
        }
        self.land(group_facets, target)
    }

    /// Moves the focus to `target` (a move that found none keeps it), then selects on move when
    /// the traversal says so.
    fn land(
        &mut self,
        group_facets: &BTreeMap<String, String>,
        target: Option<usize>,
    ) -> Result<Vec<Value>, String> {
        self.active |= self.virtual_focus && target.is_some();
        let Some(at) = target.filter(|t| *t != self.focus) else {
            return Ok(vec![]);
        };
        self.focus = at;
        if resolve(self.col().pointer("/traversal/selectOnMove"), group_facets).as_deref()
            == Some("true")
        {
            let press = self
                .item_press()
                .ok_or("`selectOnMove` but no part of the item declares `press`")?;
            return self.item_step(group_facets, at, &press, Some("keyboard"));
        }
        Ok(vec![])
    }

    /// Whether the collection declares `typeahead`.
    pub(super) fn has_typeahead(&self) -> bool {
        self.col().get("typeahead").is_some()
    }

    /// A closed popup has no list to search: the buffer starts over.
    pub(super) fn clear_typed(&mut self) {
        self.typed.clear();
    }

    /// The `typeahead` intent for one typed character at clock `now`. The buffer starts over once
    /// `typeahead.resetMs` have passed since the last character; the focus then moves to the
    /// first item, from the focused one on and wrapping past the end, whose `typeahead.option`
    /// (its label) starts with the buffer, ignoring ASCII case and skipping what `traversal.skip`
    /// skips. With no match the focus stays.
    pub(super) fn typeahead(
        &mut self,
        group_facets: &BTreeMap<String, String>,
        ch: char,
        now: u64,
    ) -> Result<Vec<Value>, String> {
        let reset = self
            .col()
            .pointer("/typeahead/resetMs")
            .and_then(Value::as_u64)
            .ok_or("`typeahead` names no `resetMs`")?;
        let label = self
            .col()
            .pointer("/typeahead/option")
            .and_then(Value::as_str)
            .ok_or("`typeahead` names no `option`")?
            .to_string();
        if now.saturating_sub(self.typed_at) >= reset {
            self.typed.clear();
        }
        self.typed.push(ch.to_ascii_lowercase());
        self.typed_at = now;
        let skip_all = |g: &Self| -> Result<bool, String> {
            match g.col().pointer("/traversal/skipAll") {
                Some(guard) => holds(guard, group_facets),
                None => Ok(false),
            }
        };
        self.all_skipped = skip_all(self)?;
        // A virtually focused list with no item focused (it just opened) starts where an open
        // would put the focus, not where it was when the list closed.
        let kept = self.focus;
        if self.virtual_focus && !self.active {
            self.focus_on_open()?;
            self.all_skipped = skip_all(self)?;
        }
        let visible = self.visible()?;
        let from = visible.iter().position(|v| *v == self.focus).unwrap_or(0);
        let mut target = None;
        for k in 0..visible.len() {
            let at = visible[(from + k) % visible.len()];
            let starts = option(&self.items[at].options, &label)
                .as_str()
                .is_some_and(|l| l.to_ascii_lowercase().starts_with(&self.typed));
            if starts && !self.skipped(at)? {
                target = Some(at);
                break;
            }
        }
        if target.is_none() {
            self.focus = kept;
        }
        self.land(group_facets, target)
    }

    /// The attributes item `r` exposes: its `semantics`, minus the entries whose `when` does not
    /// hold for the group's facets.
    fn item_aria(
        &self,
        r: &Run,
        group_facets: &BTreeMap<String, String>,
    ) -> Result<BTreeMap<String, Option<String>>, String> {
        let mut aria = aria_state(&self.item_m, &r.options, &r.facets(), None);
        for sem in self
            .item_m
            .semantics
            .values()
            .filter_map(Value::as_object)
            .flat_map(Map::values)
        {
            let (Some(when), Some(attr)) = (sem.get("when"), sem["ariaState"].as_str()) else {
                continue;
            };
            if !holds(when, group_facets)? {
                aria.insert(attr.to_string(), None);
            }
        }
        Ok(aria)
    }

    /// The focused index and each item's state, for a trace.
    pub(super) fn trace(&self, group_facets: &BTreeMap<String, String>) -> super::GroupTrace {
        super::GroupTrace {
            focused: self.focus,
            active_descendant: self
                .virtual_focus
                .then(|| self.active.then_some(self.focus)),
            items: self
                .items
                .iter()
                .map(|r| {
                    let facets = r.facets();
                    super::ItemTrace {
                        aria: self.item_aria(r, group_facets).unwrap_or_default(),
                        options: r.options.clone(),
                        facets,
                    }
                })
                .collect(),
        }
    }

    /// Check `expect.items` and `expect.focused` of one expectation.
    pub(super) fn check(
        &self,
        n: usize,
        e: &Value,
        group_facets: &BTreeMap<String, String>,
        failures: &mut Vec<String>,
    ) {
        if let Some(want) = e.get("itemRole").and_then(Value::as_str) {
            let got = self.item_role(group_facets);
            if got.as_deref() != Some(want) {
                failures.push(format!(
                    "after step {n}: item role want {want} got {}",
                    got.as_deref().unwrap_or("none")
                ));
            }
        }
        if let Some(want) = e.get("activeDescendant") {
            if !self.virtual_focus {
                failures.push(format!(
                    "after step {n}: expects `activeDescendant`, but the overlay declares no `virtualFocus`"
                ));
            } else {
                let got = self.active.then_some(self.focus);
                if want != &got.map_or(Value::Null, |g| json!(g)) {
                    failures.push(format!(
                        "after step {n}: activedescendant want {want} got {}",
                        got.map_or("none".to_string(), |g| g.to_string())
                    ));
                }
            }
        }
        if let Some(want) = e.get("focused").and_then(Value::as_u64) {
            if want as usize != self.focus {
                failures.push(format!(
                    "after step {n}: focused item want {want} got {}",
                    self.focus
                ));
            }
        }
        for (i, want) in e
            .get("items")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            let Some(want) = want.as_object() else {
                continue;
            };
            let Some(item) = self.items.get(i) else {
                failures.push(format!(
                    "after step {n}: expects item {i}, which does not exist"
                ));
                continue;
            };
            let facets = item.facets();
            for (f, want) in want {
                match facets.get(f) {
                    None => {
                        failures.push(format!("after step {n}: item {i} facet '{f}' has no value"))
                    }
                    Some(got) if *got != show(want) => failures.push(format!(
                        "after step {n}: item {i} facet '{f}' want {} got {got}",
                        show(want)
                    )),
                    _ => {}
                }
            }
        }
        for (i, want) in e
            .get("itemAria")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            let Some(want) = want.as_object() else {
                continue;
            };
            let Some(item) = self.items.get(i) else {
                failures.push(format!(
                    "after step {n}: expects item {i}, which does not exist"
                ));
                continue;
            };
            let mut aria = match self.item_aria(item, group_facets) {
                Ok(a) => a,
                Err(e) => {
                    failures.push(format!("after step {n}: item {i}: {e}"));
                    continue;
                }
            };
            if let Some(facet) = &self.hierarchy {
                // An item with no children is not expandable: it exposes no `aria-expanded`.
                if self.children(i).is_empty() {
                    for entries in self.item_m.semantics.values().filter_map(Value::as_object) {
                        if let Some(attr) = entries
                            .get(facet)
                            .and_then(|s| s.get("ariaState"))
                            .and_then(Value::as_str)
                        {
                            aria.insert(attr.to_string(), None);
                        }
                    }
                }
                for (attr, value) in self.structure(i) {
                    aria.insert(attr.to_string(), Some(value));
                }
            }
            for (attr, want) in want {
                let want = want.as_str();
                match aria.get(attr) {
                    None => failures.push(format!(
                        "after step {n}: item {i}'s semantics expose no attribute '{attr}'"
                    )),
                    Some(got) if got.as_deref() != want => failures.push(format!(
                        "after step {n}: item {i} '{attr}' want {} got {}",
                        want.unwrap_or("absent"),
                        got.as_deref().unwrap_or("absent")
                    )),
                    _ => {}
                }
            }
        }
    }
}
