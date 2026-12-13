// Copyright 2026 Adobe. All rights reserved.

//! Template sections filled from component data. Each filler replaces a section's placeholder
//! with real blocks when the data backs it, and leaves the placeholder when it does not.

use super::*;

fn component_raw<'a>(graph: &'a TokenGraph, component: &str) -> Option<&'a Value> {
    graph
        .components
        .iter()
        .find(|c| c.name == component)
        .map(|c| &c.raw)
}

fn prose(section: &str, id: String, title: &str) -> Map<String, Value> {
    let mut b = Map::new();
    b.insert("kind".into(), json!("prose"));
    b.insert("id".into(), json!(id));
    b.insert("section".into(), json!(section));
    b.insert("title".into(), json!(title));
    b
}

fn table(section: &str, id: &str, title: &str, columns: &[&str], rows: Vec<Vec<String>>) -> Value {
    json!({
        "kind": "table", "id": id, "section": section, "title": title,
        "columns": columns, "rows": rows,
    })
}

fn placeholder(section: &str, id: &str, title: &str, hint: &str) -> Value {
    json!({"kind": "placeholder", "id": id, "section": section, "title": title, "hint": hint})
}

/// Replaces the blocks of the section `key`.
fn set_blocks(sections: &mut [Value], key: &str, blocks: Vec<Value>) {
    if let Some(sec) = sections.iter_mut().find(|x| x["key"] == key) {
        sec["blocks"] = json!(blocks);
    }
}

/// Usage: one prose block per purpose and guideline, and a do/don't block per do-dont. A
/// guideline's `content` is "Title.\n\nBody": the title is the first line.
fn usage(component: &Value) -> Option<Vec<Value>> {
    let blocks = component.get("documentBlocks").and_then(Value::as_array)?;
    let mut out = Vec::new();
    let mut guidelines = 0;
    let mut do_donts = 0;
    for b in blocks {
        let content = s(b, "content").unwrap_or("").trim();
        match s(b, "type") {
            Some("purpose") if !content.is_empty() => {
                let mut p = prose(
                    "usage",
                    format!("usage--purpose-{}", out.len() + 1),
                    "Purpose",
                );
                p.insert("paragraphs".into(), json!([content]));
                out.push(Value::Object(p));
            }
            Some("guideline") if !content.is_empty() => {
                guidelines += 1;
                let (title, body) = content.split_once("\n\n").unwrap_or((content, ""));
                let title = title.trim();
                let mut p = prose("usage", format!("usage--guideline-{guidelines}"), title);
                if !body.trim().is_empty() {
                    p.insert("paragraphs".into(), json!([body.trim()]));
                }
                out.push(Value::Object(p));
            }
            Some("do-dont") => {
                let (d, n) = (s(b, "do"), s(b, "dont"));
                if d.is_none() && n.is_none() {
                    continue;
                }
                do_donts += 1;
                let mut p = prose(
                    "usage",
                    format!("usage--do-dont-{do_donts}"),
                    if content.is_empty() {
                        "Do and don't"
                    } else {
                        content
                    },
                );
                if let Some(d) = d {
                    p.insert("do".into(), json!([d]));
                }
                if let Some(n) = n {
                    p.insert("dont".into(), json!([n]));
                }
                out.push(Value::Object(p));
            }
            _ => {}
        }
    }
    (!out.is_empty()).then_some(out)
}

fn scalar(v: &Value) -> String {
    match v {
        Value::String(x) => x.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// API table: one row per declared option, as the data states it. `Options` lists the declared
/// values; an option with no `values` leaves it blank.
fn api_table(component: &Value) -> Option<Value> {
    let options = component.get("options").and_then(Value::as_object)?;
    let rows: Vec<Vec<String>> = options
        .iter()
        .map(|(name, o)| {
            let values: Vec<String> = o
                .get("values")
                .and_then(Value::as_array)
                .map(|vs| {
                    vs.iter()
                        .map(|v| scalar(v.get("value").unwrap_or(v)))
                        .collect()
                })
                .unwrap_or_default();
            vec![
                name.clone(),
                s(o, "type").unwrap_or("").to_string(),
                o.get("default").map(scalar).unwrap_or_default(),
                values.join(", "),
            ]
        })
        .collect();
    (!rows.is_empty()).then(|| {
        table(
            "anatomy",
            "anatomy--api",
            "API",
            &["Name", "Type", "Default", "Options"],
            rows,
        )
    })
}

/// The name chain of a token: itself, then each alias hop to the terminal token.
fn alias_chain(graph: &TokenGraph, tok: &Value, property: &str) -> Vec<String> {
    let mut chain = Vec::new();
    let mut cur = tok;
    for _ in 0..8 {
        match s(cur, "$ref").and_then(|next| lookup(graph, next)) {
            Some(n) => {
                chain.push(token_name(n, property));
                cur = n;
            }
            None => break,
        }
    }
    chain
}

/// Tokens table: one row per distinct token the component's relationship records name, in
/// record order. `Alias of` is the whole alias chain to the terminal
/// token. A record with an inline value has no token: its row is named by the relationship
/// property and typed `inline`.
fn tokens_table(graph: &TokenGraph, component: &str) -> Option<Value> {
    let mut seen = BTreeSet::new();
    let mut rows: Vec<Vec<String>> = Vec::new();
    for r in &graph.relationships {
        let scope = r.raw.get("scope");
        if scope.and_then(|c| s(c, "component")) != Some(component) {
            continue;
        }
        let property = scope.and_then(|c| s(c, "property")).unwrap_or("");
        for tok in record_tokens(graph, &r.raw) {
            let name = token_name(tok, property);
            if !seen.insert(name.clone()) {
                continue;
            }
            let inline = s(&r.raw, "$ref").is_none();
            let chain = alias_chain(graph, tok, property);
            let ty = if inline {
                "inline".to_string()
            } else {
                terminal_schema(graph, tok)
                    .rsplit('/')
                    .next()
                    .unwrap_or("")
                    .trim_end_matches(".json")
                    .to_string()
            };
            rows.push(vec![
                name,
                ty,
                if chain.is_empty() { "No" } else { "Yes" }.to_string(),
                chain.join(" \u{2192} "),
            ]);
        }
    }
    if rows.is_empty() {
        return None;
    }
    let title = format!("Tokens ({})", rows.len());
    Some(table(
        "anatomy",
        "anatomy--tokens",
        &title,
        &["Name", "Type", "Alias?", "Alias of"],
        rows,
    ))
}

/// Informative default keys per keyboard intent (spec/accessibility.md); the data declares
/// intent only. The Keyboard table shows them only for a component whose contract names no
/// role the web key bindings cover (see `keyboard_rows`).
const DEFAULT_KEYS: [(&str, &str); 9] = [
    ("activate", "Enter, Space"),
    ("expand", "Space, Enter, ArrowDown"),
    ("collapse", "Escape, ArrowUp"),
    ("navigate-options", "ArrowUp, ArrowDown"),
    ("navigate-items", "ArrowLeft, ArrowRight"),
    ("increment", "ArrowUp, ArrowRight"),
    ("decrement", "ArrowDown, ArrowLeft"),
    ("dismiss", "Escape"),
    ("select-all", "Ctrl+A"),
];

/// The web key bindings are the only platform file; the sheet is a web-facing document.
// shortcut: hard-coded platform, replace when a sheet is built for another platform.
const KEY_PLATFORM: &str = "web";

/// The binding events a keyboard intent is raised by: `activate` is the `press` intent of the
/// part, which a key raises as `press-start` or `press-end`; the navigation intents are
/// `navigate-next` and `navigate-previous`; every other intent is raised under its own name.
fn raised_by(intent: &str) -> Vec<&str> {
    match intent {
        "activate" => vec!["press-start", "press-end", "activate"],
        "navigate-items" | "navigate-options" => vec!["navigate-next", "navigate-previous"],
        other => vec![other],
    }
}

/// The keys `entry` (one role's binding, `{ keyboard: [{ key, down, up }] }`) gives `intent`, in
/// the order of the registry default keys (so a binding that agrees with the default reads the
/// same), then in binding order.
fn bound_keys(entry: &Value, intent: &str) -> Vec<String> {
    let events = raised_by(intent);
    let raises = |e: &Value| {
        ["down", "up"].iter().any(|phase| match e.get(phase) {
            Some(Value::String(i)) => events.contains(&i.as_str()),
            Some(Value::Array(a)) => a
                .iter()
                .filter_map(Value::as_str)
                .any(|i| events.contains(&i)),
            _ => false,
        })
    };
    let mut keys: Vec<String> = Vec::new();
    for e in entry
        .get("keyboard")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|e| raises(e))
    {
        if let Some(k) = e.get("key").and_then(Value::as_str) {
            if !keys.iter().any(|x| x == k) {
                keys.push(k.to_string());
            }
        }
    }
    let default: Vec<&str> = DEFAULT_KEYS
        .iter()
        .find(|d| d.0 == intent)
        .map_or(Vec::new(), |d| d.1.split(", ").collect());
    keys.sort_by_key(|k| default.iter().position(|d| d == k).unwrap_or(usize::MAX));
    keys
}

/// The Keyboard table rows. A role the web key bindings list (even with no keys: `textbox`) is
/// authoritative: an intent is a row only when a binding gives it a key for one of the contract's
/// roles (the root part's and the collection item parts'), with those keys merged in default order without
/// repeats; the note names the roles that gave them. A component whose contract names no such
/// role (no contract, no part role, or no role with a binding) keeps the informative default
/// keys, and an intent with no default is not a row (an empty Keys cell says nothing).
fn keyboard_rows(intents: &[&str], roles: &[String], bindings: Option<&Value>) -> Vec<Vec<String>> {
    let entries: Vec<(&str, &Value)> = bindings
        .map(|b| {
            roles
                .iter()
                .filter_map(|r| {
                    b.get("roles")
                        .and_then(|rs| rs.get(r.as_str()))
                        .map(|e| (r.as_str(), e))
                })
                .collect()
        })
        .unwrap_or_default();
    intents
        .iter()
        .filter_map(|i| {
            if entries.is_empty() {
                return DEFAULT_KEYS.iter().find(|d| d.0 == *i).map(|d| {
                    vec![
                        i.to_string(),
                        d.1.to_string(),
                        "Informative default keys".to_string(),
                    ]
                });
            }
            let mut keys: Vec<String> = Vec::new();
            let mut from: Vec<&str> = Vec::new();
            for (r, e) in &entries {
                let own = bound_keys(e, i);
                if !own.is_empty() {
                    from.push(r);
                }
                for k in own {
                    if !keys.contains(&k) {
                        keys.push(k);
                    }
                }
            }
            let default: Vec<&str> = DEFAULT_KEYS
                .iter()
                .find(|d| d.0 == *i)
                .map_or(Vec::new(), |d| d.1.split(", ").collect());
            keys.sort_by_key(|k| default.iter().position(|d| d == k).unwrap_or(usize::MAX));
            (!keys.is_empty()).then(|| {
                vec![
                    i.to_string(),
                    keys.join(", "),
                    format!("Web key bindings ({})", from.join(", ")),
                ]
            })
        })
        .collect()
}

/// What the collection item adds to a contract's accessibility view, for a component with no
/// `accessibility` block: a role and a roving or tab-stop focus the item parts declare, the
/// keyboard intents of the item's transitions and parts, and `navigate-items` when the
/// collection has a traversal over item parts and no part handles `navigate-options`.
struct ItemView {
    role: Option<String>,
    focusable: Option<bool>,
    item_part: Option<(String, String)>,
    navigates: bool,
    item_intents: Vec<String>,
}

impl ItemView {
    fn keyboard(&self, own: &[String]) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        if self.navigates && !own.iter().any(|i| i == "navigate-options") {
            out.push("navigate-items".into());
        }
        for i in own.iter().chain(&self.item_intents) {
            if !out.contains(i) {
                out.push(i.clone());
            }
        }
        out
    }
}

fn item_view(contract: &Value, virtual_focus: bool) -> ItemView {
    use design_data_core::behavior::INTERACTION_EVENTS;
    let collection = contract.get("collection").filter(|c| c.is_object());
    let item = collection
        .and_then(|c| c.get("item"))
        .filter(|_| !virtual_focus);
    let mut item_intents: Vec<String> = Vec::new();
    let mut add = |i: &str| {
        if !INTERACTION_EVENTS.contains(&i) && !item_intents.iter().any(|k| k == i) {
            item_intents.push(i.to_string());
        }
    };
    for t in item
        .and_then(|i| i.get("transitions"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        t.get("on").and_then(Value::as_str).map(&mut add);
    }
    let parts: Vec<(&String, &Value)> = item
        .and_then(|i| i.get("parts"))
        .and_then(Value::as_object)
        .map(|m| m.iter().collect())
        .unwrap_or_default();
    for (_, p) in &parts {
        p.get("press").and_then(Value::as_str).map(&mut add);
        for h in p
            .get("handles")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
        {
            add(h);
        }
    }
    let roles: Vec<(&String, &str)> = parts
        .iter()
        .filter_map(|(n, p)| p.get("role").and_then(Value::as_str).map(|r| (*n, r)))
        .collect();
    // A multi-role contract names its component role by the root part (`container`) when users
    // focus it (a `tag` is a `listitem`); an unfocusable root (a `dialog` with a button) does not.
    let root = contract.pointer("/parts/container").filter(|p| {
        matches!(
            p.get("focus").and_then(Value::as_str),
            Some("roving" | "tab-stop")
        )
    });
    let root = root
        .and_then(|p| p.get("role"))
        .and_then(Value::as_str)
        .map(String::from);
    let top_focus: Vec<&str> = contract
        .get("parts")
        .and_then(Value::as_object)
        .into_iter()
        .flat_map(|m| m.values())
        .filter_map(|p| p.get("focus").and_then(Value::as_str))
        .collect();
    let focuses = |f: &str| f == "roving" || f == "tab-stop";
    // Items count only when no top part declares a focus: a `none` container over roving items
    // stays unfocusable, as the sheet reads it today.
    let focusable = if top_focus.iter().any(|f| focuses(f)) {
        Some(true)
    } else if top_focus.is_empty() {
        parts
            .iter()
            .filter_map(|(_, p)| p.get("focus").and_then(Value::as_str))
            .any(focuses)
            .then_some(true)
    } else {
        None
    };
    ItemView {
        role: root,
        focusable,
        item_part: match roles.as_slice() {
            [(n, r)]
                if contract
                    .get("parts")
                    .is_none_or(|p| p.as_object().is_some_and(|m| m.is_empty())) =>
            {
                Some((n.to_string(), r.to_string()))
            }
            _ => None,
        },
        navigates: !parts.is_empty() && collection.is_some_and(|c| c.get("traversal").is_some()),
        item_intents,
    }
}

/// Per-part roles the data cannot carry yet (RFC discussions/1995): (component, part, role).
// shortcut: hard-coded annotation, replace when anatomy parts carry `accessibility`.
const PART_ROLES: [(&str, &str, &str); 1] = [("accordion", "header", "button")];

/// The accessibility section. When the component has a behavior contract (A499), role, focus,
/// keyboard intents and WCAG criteria come from it and the `accessibility` block fills only what
/// the contract cannot say; the component-level `intents` labels come from the contract's
/// `intents` when it sets any, else from the block. A field the contract cannot answer exactly
/// keeps the block's.
fn accessibility(graph: &TokenGraph, component: &Value, name: &str) -> Option<Vec<Value>> {
    let block = match component.get("accessibility").and_then(Value::as_object) {
        Some(a) => a.clone(),
        None if graph.behaviors.iter().any(|b| b.component == name) => Default::default(),
        None => return None,
    };
    accessibility_from(graph, block, name)
}

/// The section for `block` (the component's `accessibility` block, empty when it has none) and
/// the contract of `name`.
fn accessibility_from(
    graph: &TokenGraph,
    block: serde_json::Map<String, Value>,
    name: &str,
) -> Option<Vec<Value>> {
    let blockless = block.is_empty();
    let mut a = Value::Object(block);
    let mut item_part: Option<(String, String)> = None;
    let mut contract_roles: Vec<String> = Vec::new();
    let mut intents_source = "Component data";
    if let Some(c) = graph.behaviors.iter().find(|b| b.component == name) {
        let v = design_data_core::behavior::accessibility_view(&c.raw, &graph.behavior_patterns);
        let obj = a.as_object_mut()?;
        contract_roles.extend(v.role.clone());
        // With virtual focus the items never take the key events (the input keeps the focus), so
        // the item roles' keys (Space on an option) do not apply.
        let virtual_focus = c.raw.pointer("/overlay/virtualFocus") == Some(&Value::Bool(true));
        let item_parts = c
            .raw
            .pointer("/collection/item/parts")
            .filter(|_| !virtual_focus);
        for r in item_parts
            .and_then(Value::as_object)
            .into_iter()
            .flat_map(|m| m.values())
            .filter_map(|p| p.get("role").and_then(Value::as_str))
        {
            if !contract_roles.iter().any(|x| x == r) {
                contract_roles.push(r.to_string());
            }
        }
        let ext = blockless.then(|| item_view(&c.raw, virtual_focus));
        if let Some(role) = v
            .role
            .clone()
            .or_else(|| ext.as_ref().and_then(|e| e.role.clone()))
        {
            obj.insert("role".into(), json!(role));
        }
        if let Some(f) = ext.as_ref().and_then(|e| e.focusable).or(v.focusable) {
            obj.insert("focusable".into(), json!(f));
        }
        if !v.intents.is_empty() {
            obj.insert("intents".into(), json!(v.intents));
            intents_source = "Behavior contract";
        }
        let keyboard = ext.as_ref().map_or_else(
            || v.keyboard_intents.clone(),
            |e| e.keyboard(&v.keyboard_intents),
        );
        if !keyboard.is_empty() {
            obj.insert("keyboardIntents".into(), json!(keyboard));
        }
        item_part = ext.and_then(|e| e.item_part);
        if !v.wcag.is_empty() {
            obj.insert("wcag".into(), Value::Array(v.wcag));
        }
    }
    let list = |k: &str| {
        a.get(k)
            .and_then(Value::as_array)
            .map(|v| v.iter().filter_map(Value::as_str).collect::<Vec<_>>())
            .unwrap_or_default()
    };
    let mut rows: Vec<Vec<String>> = vec![vec![
        "Role".into(),
        s(&a, "role").unwrap_or("Not declared").into(),
        "Component data".into(),
    ]];
    for (c, part, role) in PART_ROLES {
        if c == name && !blockless && s(&a, "role").is_none() {
            rows.push(vec![
                format!("Role ({part} part)"),
                role.into(),
                "Annotation, not in component data (no per-part field yet)".into(),
            ]);
        }
    }
    if let Some((part, role)) = item_part.filter(|_| s(&a, "role").is_none()) {
        rows.push(vec![
            format!("Role ({part} part)"),
            role,
            "Behavior contract".into(),
        ]);
    }
    rows.push(vec![
        "Intents".into(),
        list("intents").join(", "),
        intents_source.into(),
    ]);
    if let Some(f) = a.get("focusable").and_then(Value::as_bool) {
        rows.push(vec![
            "Focusable".into(),
            f.to_string(),
            "Component data".into(),
        ]);
    }
    let mut out = vec![table(
        "accessibility",
        "accessibility--summary",
        "Role, intents and focus",
        &["Property", "Value", "Source"],
        rows,
    )];
    let bindings = graph
        .behavior_bindings
        .iter()
        .find(|b| b.platform == KEY_PLATFORM)
        .map(|b| &b.raw);
    let keys = keyboard_rows(&list("keyboardIntents"), &contract_roles, bindings);
    if !keys.is_empty() {
        out.push(table(
            "accessibility",
            "accessibility--keyboard",
            "Keyboard",
            &["Intent", "Keys", "Note"],
            keys,
        ));
    }
    let wcag: Vec<Vec<String>> = a
        .get("wcag")
        .and_then(Value::as_array)
        .map(|w| {
            w.iter()
                .map(|c| {
                    ["criterion", "level", "title"]
                        .map(|k| s(c, k).unwrap_or("").to_string())
                        .to_vec()
                })
                .collect()
        })
        .unwrap_or_default();
    if !wcag.is_empty() {
        out.push(table(
            "accessibility",
            "accessibility--wcag",
            "WCAG criteria",
            &["Criterion", "Level", "Title"],
            wcag,
        ));
    }
    out.push(placeholder(
        "accessibility",
        "accessibility--screen-readers",
        "Screen reader notes",
        "Manual: VoiceOver, TalkBack, Narrator, React Native and TV notes.",
    ));
    Some(out)
}

fn trigger_text(t: Option<&Value>) -> String {
    match t {
        Some(Value::String(x)) => x.clone(),
        Some(o @ Value::Object(_)) => [s(o, "type"), s(o, "prop")]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(": "),
        _ => String::new(),
    }
}

/// States table: each declared state, its trigger, and how many of the component's
/// relationship records mention it.
fn states_table(graph: &TokenGraph, component: &str, raw: &Value) -> Option<Value> {
    let declared = raw.get("states").and_then(Value::as_array)?;
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    for r in &graph.relationships {
        let scope = r.raw.get("scope");
        if scope.and_then(|c| s(c, "component")) != Some(component) {
            continue;
        }
        let mentioned = scope
            .and_then(|c| c.get("options"))
            .and_then(Value::as_object)
            .map(design_data_core::scope::mentioned_states)
            .unwrap_or_default();
        for m in mentioned {
            *counts.entry(m).or_default() += 1;
        }
    }
    let rows: Vec<Vec<String>> = declared
        .iter()
        .filter_map(|st| {
            let name = s(st, "name")?;
            Some(vec![
                name.to_string(),
                trigger_text(st.get("trigger")),
                counts.get(name).copied().unwrap_or(0).to_string(),
            ])
        })
        .collect();
    if rows.is_empty() {
        return None;
    }
    Some(table(
        "states",
        "states--table",
        "States",
        &["State", "Trigger", "Relationship records"],
        rows,
    ))
}

/// The state diagram of the component's behavior contract: the graph found by running the
/// contract (`behavior::explore`), as an SVG, the same edges as a table (the accessible
/// reading of the drawing), and what the diagram leaves out. `None` without a contract, or when
/// it cannot be explored, so the placeholder stays.
fn behavior_graph(graph: &TokenGraph, component: &str) -> Option<Vec<Value>> {
    use design_data_core::behavior::{all_capabilities_in, explore, Limits, Model};
    let contract = graph.behaviors.iter().find(|b| b.component == component)?;
    let contracts: Vec<Value> = graph.behaviors.iter().map(|b| b.raw.clone()).collect();
    let model = Model::new(&contract.raw, &graph.behavior_patterns, &contracts).ok()?;
    let g = explore(
        &model,
        graph.registry(),
        &all_capabilities_in(graph.registry()),
        Limits::default(),
    )
    .ok()?;
    let mut out = vec![json!({
        "kind": "diagram", "id": "states--diagram", "section": "states",
        "title": "State diagram",
        "caption": "Generated by running the behavior contract: each node is a combination of the facet values the contract's transitions move, each edge an intent (with its guard and the events it emits) or a host prop change. Platform keys are not shown.",
        "svg": g.to_svg(),
        "truncated": g.truncated,
    })];
    let rows: Vec<Vec<String>> = g
        .edges
        .iter()
        .map(|e| {
            vec![
                e.from.clone(),
                if e.kind == "host" {
                    format!("host: {}", e.intent)
                } else {
                    let mut i = e.intent.clone();
                    if let Some(n) = e.item {
                        i.push_str(&format!(" (item {n})"));
                    }
                    if let Some(a) = &e.axis {
                        i.push_str(&format!(" ({a})"));
                    }
                    i
                },
                e.when.clone().unwrap_or_default(),
                e.guard.clone().unwrap_or_default(),
                e.emit.join(", "),
                e.to.clone(),
            ]
        })
        .collect();
    if !rows.is_empty() {
        out.push(table(
            "states",
            "states--diagram-edges",
            "State diagram edges",
            &["From", "Intent", "When", "Guard", "Emits", "To"],
            rows,
        ));
    }
    let mut notes = g.notes.clone();
    notes.extend(
        g.blocked
            .iter()
            .map(|b| format!("{} is ignored unless {}.", b.intent, b.unless)),
    );
    if !notes.is_empty() {
        let mut p = prose(
            "states",
            "states--diagram-notes".into(),
            "About the diagram",
        );
        p.insert("bullets".into(), json!(notes));
        out.push(Value::Object(p));
    }
    Some(out)
}

/// Decision log: one row per changelog commit, newest first. Jira link, R&R contacts and the
/// decision with its rationale are authored by hand (decision A10), so they stay blank.
fn decision_log(changelog: &Value) -> Option<Value> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    for rel in changelog.get("releases")?.as_array()? {
        for c in rel
            .get("commits")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let mut classes: Vec<&str> = c
                .get("entries")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|e| s(e, "class"))
                .collect();
            classes.sort();
            classes.dedup();
            let src = c.get("source");
            let details = match src {
                Some(src) => {
                    let title = s(src, "title").unwrap_or("");
                    let pr = src
                        .get("number")
                        .and_then(Value::as_u64)
                        .map(|n| format!(" (#{n})"))
                        .unwrap_or_default();
                    format!("{title}{pr} {}", s(src, "url").unwrap_or(""))
                        .trim()
                        .to_string()
                }
                None => s(c, "commit").unwrap_or("").chars().take(8).collect(),
            };
            rows.push(vec![
                s(c, "date").or_else(|| s(rel, "date")).unwrap_or("").into(),
                s(rel, "version").unwrap_or("").into(),
                classes.join(", "),
                details,
                String::new(),
                String::new(),
                String::new(),
            ]);
        }
    }
    if rows.is_empty() {
        return None;
    }
    rows.reverse();
    Some(table(
        "decision-log",
        "decision-log--table",
        "Decision log",
        &[
            "Date",
            "Version",
            "Class",
            "Details/PR",
            "Jira link",
            "R&R contacts",
            "Decision and rationale",
        ],
        rows,
    ))
}

/// Replaces the placeholders the component data backs.
pub fn fill(
    sections: &mut [Value],
    graph: &TokenGraph,
    component: &str,
    changelog: Option<&Value>,
    gallery: Vec<Value>,
) {
    let Some(raw) = component_raw(graph, component) else {
        return;
    };
    let mut anatomy: Vec<Value> = [api_table(raw), tokens_table(graph, component)]
        .into_iter()
        .flatten()
        .collect();
    let generated = !gallery.is_empty();
    anatomy.extend(gallery);
    if !anatomy.is_empty() {
        let hint = if generated {
            "Structural indicators (nested instances, slots, required vs optional parts). Manual."
        } else {
            "Variants and multi-item board. Manual until generated from component data."
        };
        anatomy.push(placeholder(
            "anatomy",
            "anatomy--placeholder",
            "Anatomy",
            hint,
        ));
        set_blocks(sections, "anatomy", anatomy);
    }
    if let Some(blocks) = accessibility(graph, raw, component) {
        set_blocks(sections, "accessibility", blocks);
    }
    let table = states_table(graph, component, raw);
    let diagram = behavior_graph(graph, component);
    if table.is_some() || diagram.is_some() {
        let mut blocks: Vec<Value> = table.into_iter().collect();
        blocks.extend(diagram.unwrap_or_else(|| {
            vec![placeholder(
                "states",
                "states--placeholder",
                "States, interactions and responsive behavior",
                "State board, interaction flow and responsive behavior. Manual.",
            )]
        }));
        set_blocks(sections, "states", blocks);
    }
    if let Some(log) = changelog.and_then(decision_log) {
        set_blocks(sections, "decision-log", vec![log]);
    }
    if let Some(blocks) = usage(raw) {
        set_blocks(sections, "usage", blocks);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use design_data_core::behavior::accessibility_view;

    fn graph(with_contracts: bool) -> TokenGraph {
        let packages =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../packages/design-data");
        let mut g = TokenGraph::from_json_dir_with_catalogs(
            &packages.join("tokens"),
            Some(&packages.join("mode-sets")),
            Some(&packages.join("components")),
        )
        .unwrap();
        if with_contracts {
            g.behaviors = TokenGraph::load_spec_behaviors(&packages.join("behaviors")).unwrap();
            g.behavior_patterns =
                TokenGraph::load_spec_behavior_patterns(&packages.join("behaviors/patterns"))
                    .unwrap();
        }
        g
    }

    /// A499: for each component with a contract, the accessibility section built from the contract
    /// equals the one built from the `accessibility` block, and the contract answers every field
    /// itself (no fallback to the block) except the component-level `intents` labels. A roving
    /// focus model is not in `accessibility_view` (the plugin's `item_view` reads it).
    #[test]
    fn contract_derived_accessibility_equals_the_block() {
        let (legacy, derived) = (graph(false), graph(true));
        for name in [
            "switch",
            "checkbox",
            "swatch",
            "radio-button",
            "radio-group",
            "action-button",
            "button",
            "close-button",
            "link",
            "clear-button",
            "progress-bar",
            "progress-circle",
            "in-field-progress-circle",
            "meter",
            "button-group",
            "swatch-group",
            "checkbox-group",
            "avatar-group",
            "accordion",
            "tooltip",
        ] {
            let raw = component_raw(&legacy, name).unwrap();
            let contract = derived
                .behaviors
                .iter()
                .find(|b| b.component == name)
                .unwrap();
            let v = accessibility_view(&contract.raw, &derived.behavior_patterns);
            let a = &raw["accessibility"];
            assert_eq!(v.role.as_deref(), a["role"].as_str(), "{name} role");
            // Radio button: `accessibility_view` does not read roving focus. Accordion: its header is a part of the
            // inline item contract, which the view does not read.
            if name == "radio-button" || name == "accordion" {
                assert_eq!(v.focusable, None, "{name}: not in accessibility_view");
            } else {
                assert_eq!(v.focusable, a["focusable"].as_bool(), "{name} focusable");
            }
            // Accordion's block lists expand and collapse, which no contract field answers yet.
            if name == "accordion" || a["keyboardIntents"].is_null() {
                assert!(v.keyboard_intents.is_empty(), "{name} keyboardIntents");
            } else {
                assert_eq!(
                    json!(v.keyboard_intents),
                    a["keyboardIntents"],
                    "{name} keyboardIntents"
                );
            }
            // A block without `wcag` (avatar-group) is a contract without `wcag`.
            assert_eq!(
                json!(v.wcag),
                a.get("wcag").cloned().unwrap_or(json!([])),
                "{name} wcag"
            );
            assert_eq!(
                accessibility(&legacy, raw, name),
                accessibility(&derived, raw, name),
                "{name} section"
            );
        }
    }

    /// The parts of an accessibility section that differ, as tags: a summary row by its label
    /// (`Intents`, `Role`, `Focusable`, `Role (header part)`), then `keyboard` and `wcag`.
    fn section_diff(a: &Option<Vec<Value>>, b: &Option<Vec<Value>>) -> Vec<String> {
        let blocks = |x: &Option<Vec<Value>>| -> std::collections::BTreeMap<String, Value> {
            x.iter()
                .flatten()
                .flat_map(|t| {
                    let id = t["id"].as_str().unwrap_or("").to_string();
                    if id.ends_with("--summary") {
                        t["rows"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .map(|r| (r[0].as_str().unwrap_or("").to_string(), r.clone()))
                            .collect::<Vec<_>>()
                    } else {
                        vec![(
                            id.trim_start_matches("accessibility--").to_string(),
                            t.clone(),
                        )]
                    }
                })
                .collect()
        };
        let (x, y) = (blocks(a), blocks(b));
        let mut keys: Vec<&String> = x.keys().chain(y.keys()).collect();
        keys.sort();
        keys.dedup();
        keys.into_iter()
            .filter(|k| x.get(*k) != y.get(*k))
            .cloned()
            .collect()
    }

    /// E2: a component's accessibility section built from its contract alone (the `accessibility`
    /// block stripped) equals the block-backed one. `RATCHET` lists what still differs and why:
    /// each entry fails when it no longer differs, so the list only shrinks. Most of it is data
    /// the contract does not carry yet: its `intents` labels, a `wcag` list or a keyboard intent
    /// the block has and the contract lacks, or a block that disagrees with the contract.
    #[test]
    fn section_from_the_contract_alone_equals_the_block_backed_one() {
        let g = graph(true);
        let mut found: Vec<(String, Vec<String>)> = Vec::new();
        let mut checked = 0;
        for c in &g.behaviors {
            let name = c.component.as_str();
            let Some(raw) = component_raw(&g, name) else {
                continue;
            };
            if raw.get("accessibility").is_none() {
                continue;
            }
            checked += 1;
            let d = section_diff(
                &accessibility(&g, raw, name),
                &accessibility_from(&g, Default::default(), name),
            );
            if !d.is_empty() {
                found.push((name.to_string(), d));
            }
        }
        assert!(
            checked >= 58,
            "only {checked} contracted components with a block"
        );
        let want: Vec<(String, Vec<String>)> = RATCHET
            .iter()
            .map(|(n, d)| (n.to_string(), d.iter().map(|x| x.to_string()).collect()))
            .collect();
        assert_eq!(found, want, "the ratchet list is out of date");
    }

    // Reasons, by tag. `Intents`: no contract sets `intents` yet (a migrate step). `Role`: the
    // block says `slider` where the contract has no role on color-area and color-wheel (data), and
    // `toolbar` on action-group, whose contract now has an unfocused `toolbar` root plus an
    // overflow-menu `button`, so no part names the component role (needs a decision).
    // `keyboard`: the block lists an intent the contract lacks (expand, collapse, select-all) or
    // the contract adds one the block omits (a pattern's `dismiss`, tabs' `activate`), and
    // side-navigation and tag-group have no traversal over item parts. `Role (<part> part)`:
    // the block-backed sheet draws accordion's row from an annotation, the contract draws one
    // for every component whose only role is on an item part (needs a decision).
    const RATCHET: &[(&str, &[&str])] = &[
        ("accordion", &["Intents", "Role (header part)", "keyboard"]),
        ("action-bar", &["Intents"]),
        ("action-button", &["Intents"]),
        ("action-group", &["Intents", "Role"]),
        ("alert-dialog", &["Intents"]),
        ("breadcrumbs", &["Intents", "keyboard"]),
        ("button-group", &["Intents"]),
        ("button", &["Intents"]),
        ("calendar", &["Intents"]),
        ("checkbox-group", &["Intents"]),
        ("checkbox", &["Intents"]),
        ("clear-button", &["Intents"]),
        ("close-button", &["Intents"]),
        ("coach-mark", &["Intents"]),
        ("color-area", &["Intents", "Role"]),
        ("color-slider", &["Intents"]),
        ("color-wheel", &["Intents", "Role"]),
        ("combo-box", &["Intents"]),
        ("contextual-help", &["Intents"]),
        ("date-picker", &["Intents", "keyboard"]),
        ("drop-zone", &["Intents"]),
        ("link", &["Intents"]),
        ("list-view", &["Intents", "keyboard"]),
        ("menu", &["Intents"]),
        ("number-field", &["Intents"]),
        ("picker", &["Intents"]),
        ("popover", &["Intents"]),
        ("radio-button", &["Intents"]),
        ("radio-group", &["Intents"]),
        ("rating", &["Intents"]),
        ("search-field", &["Intents"]),
        ("segmented-control", &["Intents"]),
        ("select-box-group", &["Intents"]),
        ("select-box", &["Intents"]),
        (
            "side-navigation",
            &["Intents", "Role (row part)", "keyboard"],
        ),
        ("slider", &["Intents"]),
        ("standard-dialog", &["Intents"]),
        ("steplist", &["Intents", "Role (step part)"]),
        ("swatch-group", &["Intents"]),
        ("swatch", &["Intents"]),
        ("switch", &["Intents"]),
        ("table", &["Intents", "keyboard"]),
        ("tabs", &["Intents", "keyboard"]),
        ("tag-field", &["Intents"]),
        ("tag-group", &["Intents", "keyboard"]),
        ("tag", &["Intents"]),
        ("takeover-dialog", &["Intents"]),
        ("text-area", &["Intents"]),
        ("text-field", &["Intents"]),
        ("toast", &["Intents"]),
        ("tree-view", &["Intents"]),
    ];

    /// The contract's `intents` win over the block's, with no merge; without them the block's stay.
    #[test]
    fn a_multi_role_contract_takes_its_role_from_a_focused_root() {
        let contract = |focus: &str| {
            json!({"parts": {
                "container": {"role": "listitem", "focus": focus},
                "clear-button": {"role": "button", "focus": "none"}}})
        };
        for (focus, role, focusable) in [
            ("roving", Some("listitem"), Some(true)),
            ("tab-stop", Some("listitem"), Some(true)),
            ("none", None, None),
        ] {
            let v = item_view(&contract(focus), false);
            assert_eq!(v.role.as_deref(), role, "{focus} role");
            assert_eq!(v.focusable, focusable, "{focus} focusable");
        }
    }

    #[test]
    fn contract_intents_are_read_before_the_block() {
        let mut g = graph(true);
        let row = |g: &TokenGraph| {
            let raw = component_raw(g, "switch").unwrap();
            accessibility(g, raw, "switch").unwrap()[0]["rows"]
                .as_array()
                .unwrap()
                .iter()
                .find(|r| r[0] == "Intents")
                .cloned()
                .unwrap()
        };
        assert_eq!(row(&g), json!(["Intents", "choose", "Component data"]));
        let c = g
            .behaviors
            .iter_mut()
            .find(|b| b.component == "switch")
            .unwrap();
        c.raw["intents"] = json!(["zzintent"]);
        assert_eq!(row(&g), json!(["Intents", "zzintent", "Behavior contract"]));
    }

    /// Mutation guard: a contract that disagrees with the block changes the section.
    #[test]
    fn a_contract_that_disagrees_changes_the_section() {
        let mut g = graph(true);
        let c = g
            .behaviors
            .iter_mut()
            .find(|b| b.component == "switch")
            .unwrap();
        c.raw["parts"]["track"]["focus"] = json!("none");
        let raw = component_raw(&g, "switch").unwrap();
        assert_ne!(
            accessibility(&g, raw, "switch"),
            accessibility(&graph(false), raw, "switch")
        );
    }

    fn bound_graph() -> TokenGraph {
        let mut g = graph(true);
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../packages/design-data/behaviors/bindings");
        g.behavior_bindings = TokenGraph::load_spec_behavior_bindings(&dir).unwrap();
        g
    }

    fn r(role: Option<&str>) -> Vec<String> {
        role.map(String::from).into_iter().collect()
    }

    /// The Keyboard table of `name` as `intent=keys` strings (empty when the sheet has none).
    fn keyboard(g: &TokenGraph, name: &str) -> Vec<String> {
        let raw = component_raw(g, name).unwrap();
        accessibility(g, raw, name)
            .unwrap()
            .iter()
            .filter(|b| b["id"] == "accessibility--keyboard")
            .flat_map(|b| b["rows"].as_array().unwrap().clone())
            .map(|r| format!("{}={}", r[0].as_str().unwrap(), r[1].as_str().unwrap()))
            .collect()
    }

    /// The Keyboard block lists the keys the web binding gives the contract's part role.
    #[test]
    fn keyboard_block_shows_binding_keys_for_the_part_role() {
        let g = bound_graph();
        let want: [(&str, &[&str]); 5] = [
            ("button", &["activate=Enter, Space"]),
            ("checkbox", &["activate=Space"]),
            ("link", &["activate=Enter"]),
            (
                "slider",
                &[
                    "increment=ArrowUp, ArrowRight",
                    "decrement=ArrowDown, ArrowLeft",
                    "increment-page=PageUp",
                    "decrement-page=PageDown",
                    "set-min=Home",
                    "set-max=End",
                ],
            ),
            (
                "number-field",
                &[
                    "increment=ArrowUp, PageUp",
                    "decrement=ArrowDown, PageDown",
                    "set-min=Home",
                    "set-max=End",
                ],
            ),
        ];
        for (name, rows) in want {
            assert_eq!(keyboard(&g, name), rows, "{name}");
        }
    }

    /// Color wheel and color area carry no part role (decision A662 c), so no binding applies:
    /// the value intents keep their default keys and the page and min/max intents, which have no
    /// default, are not rows.
    #[test]
    fn keyboard_block_drops_intents_with_no_key_for_a_part_without_a_role() {
        let g = bound_graph();
        for name in ["color-wheel", "color-area"] {
            assert_eq!(
                keyboard(&g, name),
                [
                    "increment=ArrowUp, ArrowRight",
                    "decrement=ArrowDown, ArrowLeft"
                ],
                "{name}"
            );
        }
    }

    /// A graph with no key bindings loaded keeps the registry default keys (the legacy table).
    #[test]
    fn keyboard_block_without_bindings_uses_the_defaults() {
        assert_eq!(
            keyboard(&graph(true), "checkbox"),
            ["activate=Enter, Space"]
        );
    }

    /// The text roles, against the real web bindings: a textbox binds no key, so `clear` and
    /// `submit` are not rows; a searchbox binds Escape to `clear` and Enter to `submit`.
    #[test]
    fn text_roles_list_only_bound_intents() {
        let g = bound_graph();
        let web = &g
            .behavior_bindings
            .iter()
            .find(|b| b.platform == "web")
            .unwrap()
            .raw;
        let intents = ["clear", "submit"];
        assert!(keyboard_rows(&intents, &r(Some("textbox")), Some(web)).is_empty());
        let rows = keyboard_rows(&intents, &r(Some("searchbox")), Some(web));
        let got: Vec<(&str, &str)> = rows
            .iter()
            .map(|r| (r[0].as_str(), r[1].as_str()))
            .collect();
        assert_eq!(got, [("clear", "Escape"), ("submit", "Enter")]);
        // With no role the registry has no default for either, so no row says nothing.
        assert!(keyboard_rows(&intents, &r(None), Some(web)).is_empty());
    }

    /// Item roles are read too: the calendar's gridcell gives `activate`, its grid root none,
    /// and a key shared by root and item role is listed once.
    #[test]
    fn keyboard_block_reads_item_role_bindings() {
        // A picker's options take the focus (Enter and Space choose); a combo box keeps the focus
        // on the input, so only the combobox Enter binding (`activate`) is documented.
        let g = bound_graph();
        assert!(keyboard(&g, "picker").contains(&"activate=Enter, Space".to_string()));
        assert!(keyboard(&g, "combo-box").contains(&"activate=Enter".to_string()));

        let g = bound_graph();
        assert_eq!(
            keyboard(&g, "calendar"),
            [
                "navigate-items=ArrowLeft, ArrowRight, ArrowDown, ArrowUp",
                "activate=Enter, Space"
            ]
        );
        let web = json!({ "roles": {
            "grid": { "keyboard": [{ "key": "Enter", "down": "press-start" }] },
            "gridcell": { "keyboard": [
                { "key": "Enter", "down": "press-start" },
                { "key": "Space", "down": "press-start" }
            ] }
        } });
        let roles = ["grid".to_string(), "gridcell".to_string()];
        let rows = keyboard_rows(&["activate"], &roles, Some(&web));
        assert_eq!(
            rows,
            [[
                "activate",
                "Enter, Space",
                "Web key bindings (grid, gridcell)"
            ]]
        );
    }

    /// Mutation guard: a binding change moves the row, and an unbound key drops it.
    #[test]
    fn keyboard_block_follows_the_binding() {
        let mut g = bound_graph();
        let set = |g: &mut TokenGraph, keyboard: Value| {
            let web = g
                .behavior_bindings
                .iter_mut()
                .find(|b| b.platform == "web")
                .unwrap();
            web.raw["roles"]["switch"]["keyboard"] = keyboard;
        };
        set(&mut g, json!([{ "key": "Enter", "down": "press-start" }]));
        assert_eq!(keyboard(&g, "switch"), ["activate=Enter"]);
        set(&mut g, json!([]));
        assert!(keyboard(&g, "switch").is_empty());
    }

    /// `activate` is raised by either press event, in either phase; the navigation intents by
    /// the `navigate-*` events. No web role pairs them with a contract intent yet, so inline
    /// bindings stand in.
    #[test]
    fn activate_and_navigation_intents_read_their_event_names() {
        let web = json!({ "roles": { "r": { "keyboard": [
            { "key": "Enter", "up": "press-end" },
            { "key": "ArrowRight", "down": "navigate-next" },
            { "key": "ArrowLeft", "down": ["navigate-previous"] },
            { "key": "x", "down": "blur" }
        ] } } });
        let rows = keyboard_rows(
            &["activate", "navigate-items", "dismiss"],
            &r(Some("r")),
            Some(&web),
        );
        let got: Vec<(&str, &str)> = rows
            .iter()
            .map(|r| (r[0].as_str(), r[1].as_str()))
            .collect();
        assert_eq!(
            got,
            [
                ("activate", "Enter"),
                ("navigate-items", "ArrowLeft, ArrowRight")
            ]
        );
    }

    /// A key that two entries bind is listed once, keys sort by the registry default order and
    /// then by binding order, and the Note names the role.
    #[test]
    fn keys_are_deduplicated_ordered_and_the_note_names_the_role() {
        let web = json!({ "roles": { "r": { "keyboard": [
            { "key": "End", "down": "set-max" },
            { "key": "ArrowRight", "down": "increment" },
            { "key": "PageUp", "down": "increment" },
            { "key": "ArrowUp", "down": "increment" },
            { "key": "ArrowRight", "up": "increment" },
            { "key": "Home", "down": "set-max" }
        ] } } });
        let rows = keyboard_rows(&["increment", "set-max"], &r(Some("r")), Some(&web));
        assert_eq!(
            rows,
            [
                [
                    "increment",
                    "ArrowUp, ArrowRight, PageUp",
                    "Web key bindings (r)"
                ],
                ["set-max", "End, Home", "Web key bindings (r)"],
            ]
        );
    }

    /// The state diagram reads the graph's registry: a tooltip transition that `needs` a
    /// capability is drawn only when the graph's registry lists it.
    #[test]
    fn state_diagram_reads_the_graph_registry_capabilities() {
        use design_data_core::registry::RegistryData;
        let registry = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../packages/design-data/registry");
        let dir = std::env::temp_dir().join(format!("sdd-s4-registry-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for e in std::fs::read_dir(&registry).unwrap() {
            let e = e.unwrap();
            std::fs::copy(e.path(), dir.join(e.file_name())).unwrap();
        }
        let caps = dir.join("capabilities.json");
        let mut v: Value = serde_json::from_str(&std::fs::read_to_string(&caps).unwrap()).unwrap();
        v["values"]
            .as_array_mut()
            .unwrap()
            .retain(|c| c["id"] == "pointer-hover");
        std::fs::write(&caps, serde_json::to_string(&v).unwrap()).unwrap();
        let (reduced, warnings) = RegistryData::from_dataset_dir(&dir);
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(warnings.is_empty(), "{warnings:?}");

        let with_gated_edge = || {
            let mut g = graph(true);
            let tooltip = g
                .behaviors
                .iter_mut()
                .find(|b| b.component == "tooltip")
                .unwrap();
            tooltip.raw["transitions"] = json!([{
                "on": "activate", "needs": ["keyboard"],
                "guard": {"facet": "open", "is": "false"},
                "do": {"set": {"isOpen": true}}, "emit": "change"
            }]);
            g
        };
        let has_edge = |g: &TokenGraph| {
            behavior_graph(g, "tooltip").unwrap()[1]["rows"]
                .as_array()
                .unwrap()
                .iter()
                .any(|r| r[1] == "activate")
        };
        let full = with_gated_edge();
        let mut narrow = with_gated_edge();
        narrow.set_registry(std::sync::Arc::new(reduced));
        assert!(has_edge(&full));
        assert!(!has_edge(&narrow));
    }

    const GUARD: &str = "disabled=false and readOnly=false";

    /// The state diagram block of checkbox: the diagram, the table of the same edges and the notes.
    #[test]
    fn checkbox_states_block_is_the_generated_diagram() {
        let g = graph(true);
        let blocks = behavior_graph(&g, "checkbox").unwrap();
        let kinds: Vec<&str> = blocks.iter().map(|b| b["kind"].as_str().unwrap()).collect();
        assert_eq!(kinds, ["diagram", "table", "prose"]);
        let svg = blocks[0]["svg"].as_str().unwrap();
        assert!(svg.starts_with("<svg ") && svg.ends_with("</svg>"));
        assert!(svg.contains("indeterminate") && svg.contains("activate"));
        assert_eq!(blocks[0]["truncated"], false);
        assert_eq!(
            blocks[1]["rows"],
            json!([
                ["unchecked", "activate", "", GUARD, "change", "checked"],
                [
                    "unchecked",
                    "host: isIndeterminate = true",
                    "",
                    "",
                    "",
                    "indeterminate"
                ],
                ["checked", "activate", "", GUARD, "change", "unchecked"],
                [
                    "checked",
                    "host: isIndeterminate = true",
                    "",
                    "",
                    "",
                    "indeterminate"
                ],
                [
                    "indeterminate",
                    "activate",
                    "isSelected=false",
                    GUARD,
                    "change",
                    "checked"
                ],
                [
                    "indeterminate",
                    "host: isIndeterminate = false",
                    "isSelected=false",
                    "",
                    "",
                    "unchecked"
                ],
                [
                    "indeterminate",
                    "activate",
                    "isSelected=true",
                    GUARD,
                    "change",
                    "unchecked"
                ],
                [
                    "indeterminate",
                    "host: isIndeterminate = false",
                    "isSelected=true",
                    "",
                    "",
                    "checked"
                ],
            ])
        );
        let notes = blocks[2]["bullets"].as_array().unwrap();
        assert!(notes
            .iter()
            .any(|n| n.as_str().unwrap().contains("separate layer")));
        assert_eq!(
            blocks,
            behavior_graph(&g, "checkbox").unwrap(),
            "deterministic"
        );
    }

    /// `fill` puts the diagram in the states section; with no contract the placeholder (and the
    /// words "Manual") stay.
    #[test]
    fn states_section_has_the_diagram_only_with_a_contract() {
        let with = |g: &TokenGraph, name: &str| {
            let mut sections = template_sections();
            fill(&mut sections, g, name, None, Vec::new());
            let s = sections.iter().find(|s| s["key"] == "states").unwrap();
            s["blocks"].as_array().unwrap().clone()
        };
        let blocks = with(&graph(true), "checkbox");
        assert!(blocks.iter().any(|b| b["kind"] == "diagram"));
        assert!(blocks.iter().all(|b| b["kind"] != "placeholder"));
        let blocks = with(&graph(false), "checkbox");
        assert!(blocks.iter().all(|b| b["kind"] != "diagram"));
        assert!(blocks
            .iter()
            .any(|b| b["kind"] == "placeholder" && b["hint"].as_str().unwrap().contains("Manual")));
    }

    /// A contracted component without an `accessibility` block gets a section from the contract
    /// alone; a component with neither block nor contract gets none.
    #[test]
    fn blockless_contracted_component_gets_a_section() {
        let g = graph(true);
        let mut blockless = 0;
        for c in &g.behaviors {
            let name = c.component.as_str();
            let Some(raw) = component_raw(&g, name) else {
                continue;
            };
            if raw.get("accessibility").is_none() {
                blockless += 1;
                assert!(accessibility(&g, raw, name).is_some(), "{name} section");
            }
        }
        assert!(blockless >= 1, "no block-less contracted component left");
        let raw = component_raw(&g, "switch").unwrap();
        assert!(accessibility(&graph(false), raw, "switch").is_some());
        let mut bare = raw.clone();
        bare.as_object_mut().unwrap().remove("accessibility");
        assert!(accessibility(&g, &bare, "no-such-contract").is_none());
        assert!(accessibility(&graph(false), &bare, "switch").is_none());
        assert!(accessibility(&g, &bare, "switch").is_some());
    }
}
