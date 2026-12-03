// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Write a static, server-free component explorer: HTML plus a vanilla JS renderer
//! over recipes whose token bindings were resolved at build time.

use std::collections::HashMap;
use std::path::Path;

mod behavior;
pub use behavior::{behavior_files, BehaviorSource};

use design_data_core::graph::{Layer, TokenGraph};
use design_data_core::manifest::PlatformIdentity;
use design_data_core::naming::extract_legacy_key;
use design_data_core::text_metrics::{DEFAULT_TABLE_JSON, DEFAULT_TABLE_LICENSE};
use design_data_core::visual;
use design_data_figma as figma;

const INDEX: &str = include_str!("../assets/index.html");
const BACKEND: &str = include_str!("../assets/backend.js");
const CONTENT: &str = include_str!("../assets/content-controls.js");
const CONSTRAINTS: &str = include_str!("../assets/constraints.js");
const REPLAY: &str = include_str!("../assets/behavior-replay.js");
const PLAY: &str = include_str!("../assets/behavior-play.js");
const SWITCHER: &str = include_str!("../assets/platform-switcher.js");
const CONTROLS: &str = include_str!("../assets/spectrum-controls.js");
const NOTICES: &str = include_str!("../assets/THIRD-PARTY-NOTICES.txt");

/// The files of the slim engine's `pkg/web` output that the site serves from `engine/`.
const ENGINE_FILES: [&str; 2] = [
    "design_data_wasm_visual.js",
    "design_data_wasm_visual_bg.wasm",
];

/// Write the site for `components` (all when empty) to `out`. Returns the number
/// of components that had a visual recipe. `engine` is the slim engine's web build
/// (`sdk/wasm-visual` `pkg/web`), copied to `engine/`; without it the site has no renderer.
/// Each variant is its own file, `variants/<component>/<size>-<scheme>-<scale>.json`,
/// which the engine reads whole. Recipes come from `graph.visuals`; under a
/// platform, only components the platform implements are listed, and `componentAliases`
/// lists the alias key with its target's data and hides the target.
#[allow(clippy::too_many_arguments)]
pub fn write_site(
    graph: &TokenGraph,
    restrictions: &HashMap<String, Vec<String>>,
    components: &[String],
    out: &Path,
    platform: Option<&PlatformIdentity>,
    text_metrics: Option<&str>,
    engine: Option<&Path>,
    behavior: Option<&BehaviorSource>,
) -> Result<usize, String> {
    let allowed = |set: &str, mode: &str| {
        restrictions
            .get(set)
            .is_none_or(|a| a.iter().any(|m| m == mode))
    };
    let modes: Vec<HashMap<String, String>> = ["light", "dark", "wireframe"]
        .iter()
        .filter(|cs| allowed("colorScheme", cs))
        .flat_map(|cs| {
            ["desktop", "mobile"]
                .iter()
                .filter(|sc| allowed("scale", sc))
                .map(move |sc| {
                    HashMap::from([
                        ("colorScheme".to_string(), cs.to_string()),
                        ("scale".to_string(), sc.to_string()),
                    ])
                })
        })
        .collect();

    let mut list = Vec::new();
    let mut by_name = serde_json::Map::new();
    let mut compiled = serde_json::Map::new();
    let mut behavior_names = Vec::new();
    let mut comps: Vec<_> = graph.components.iter().collect();
    comps.sort_by(|a, b| a.name.cmp(&b.name));
    for c in comps {
        if !components.is_empty() && !components.contains(&c.name) {
            continue;
        }
        if graph.is_alias_target(&c.name) {
            continue;
        }
        let canonical = graph.canonical_component(&c.name);
        if platform.is_some_and(|p| !implemented_by(graph, canonical, &p.id)) {
            continue;
        }
        let display = c
            .raw
            .get("displayName")
            .and_then(|v| v.as_str())
            .unwrap_or(&c.name)
            .to_string();
        let recipe = graph.visual_recipe(&c.name);
        let mut entry = serde_json::json!({
            "name": c.name, "displayName": display, "hasVisual": recipe.is_some()
        });
        if c.raw.get("subcomponent").and_then(|v| v.as_bool()) == Some(true) {
            entry["subcomponent"] = true.into();
        }
        let hosts = graph.component_hosts(&c.name);
        if !hosts.is_empty() {
            entry["usedIn"] = hosts.into();
        }
        if platform.is_some() {
            let platform_owned =
                recipe.map_or(c.layer == Layer::Platform, |r| r.layer == Layer::Platform);
            entry["source"] = if platform_owned {
                "platform"
            } else {
                "foundation"
            }
            .into();
            if canonical != c.name {
                entry["aliasOf"] = canonical.into();
            }
        }
        list.push(entry);
        let Some(recipe) = recipe.map(|r| &r.raw) else {
            continue;
        };
        let (used, structural) = visual::recipe_options_in(graph, recipe, canonical);
        let mut def = graph
            .components
            .iter()
            .find(|x| x.name == canonical)
            .unwrap_or(c)
            .raw
            .clone();
        def["recipe"] = serde_json::json!({
            "sizeScale": recipe.get("sizeScale"),
            "used": used,
            "structural": structural,
            "notVisual": recipe.get("notVisual"),
        });
        behavior_names.push((c.name.clone(), canonical.to_string()));
        by_name.insert(c.name.clone(), def);
        compiled.insert(
            c.name.clone(),
            visual::compile_recipe(graph, recipe, canonical, &modes)
                .map_err(|e| format!("{}: {e}", c.name))?,
        );
    }
    let behavior_files = match behavior {
        Some(b) => behavior::behavior_files(b, &behavior_names)?,
        None => Vec::new(),
    };
    for entry in &mut list {
        let file = format!(
            "behavior/{}.json",
            entry["name"].as_str().unwrap_or_default()
        );
        if behavior_files.iter().any(|(rel, _)| *rel == file) {
            entry["hasBehavior"] = true.into();
        }
    }
    let engine_files = match engine {
        Some(dir) => ENGINE_FILES
            .iter()
            .map(|f| {
                std::fs::read(dir.join(f))
                    .map(|b| (*f, b))
                    .map_err(|e| format!("engine file {}: {e}", dir.join(f).display()))
            })
            .collect::<Result<Vec<_>, _>>()?,
        None => Vec::new(),
    };
    list.sort_by(|a, b| a["displayName"].as_str().cmp(&b["displayName"].as_str()));
    let figma = figma_names(graph, &compiled)?;
    let variants = split_variants(&compiled)?;
    let mut data = serde_json::json!({
        "components": list, "byName": by_name, "compiled": summaries(&compiled), "figma": figma,
        "icons": workflow_icons(graph),
    });
    if let Some(p) = platform {
        data["platform"] = serde_json::json!({ "id": p.id, "name": p.name });
    }

    std::fs::create_dir_all(out).map_err(|e| format!("failed to create {}: {e}", out.display()))?;
    let write = |name: &str, body: &str| -> Result<(), String> {
        std::fs::write(out.join(name), body).map_err(|e| format!("failed to write {name}: {e}"))
    };
    let table = text_metrics.unwrap_or(DEFAULT_TABLE_JSON);
    let data_json = serde_json::to_string(&data).map_err(|e| e.to_string())?;
    let fixed = [
        INDEX,
        BACKEND,
        CONTENT,
        CONSTRAINTS,
        SWITCHER,
        REPLAY,
        PLAY,
        CONTROLS,
        table,
        &data_json,
    ];
    let id = build_id(
        fixed
            .iter()
            .map(|s| s.as_bytes())
            .chain(variants.iter().map(|(_, b)| b.as_bytes()))
            .chain(behavior_files.iter().map(|(_, b)| b.as_bytes()))
            .chain(engine_files.iter().map(|(_, b)| b.as_slice())),
    );
    write("index.html", &INDEX.replace("__BUILD_ID__", &id))?;
    write("backend.js", BACKEND)?;
    write("spectrum-controls.js", CONTROLS)?;
    write("THIRD-PARTY-NOTICES.txt", NOTICES)?;
    write("constraints.js", CONSTRAINTS)?;
    write("content-controls.js", CONTENT)?;
    write("platform-switcher.js", SWITCHER)?;
    write("behavior-replay.js", REPLAY)?;
    write("behavior-play.js", PLAY)?;
    // The caller validated an override; with none, ship the default table and its license.
    write("text-metrics.json", table)?;
    if text_metrics.is_none() {
        write("OFL-SourceSans3.txt", DEFAULT_TABLE_LICENSE)?;
    }
    write("data.json", &data_json)?;
    write(".nojekyll", "")?;
    for (rel, body) in variants.iter().chain(&behavior_files) {
        let path = out.join(rel);
        std::fs::create_dir_all(path.parent().unwrap_or(out))
            .and_then(|()| std::fs::write(&path, body))
            .map_err(|e| format!("failed to write {rel}: {e}"))?;
    }
    if !engine_files.is_empty() {
        std::fs::create_dir_all(out.join("engine")).map_err(|e| e.to_string())?;
        for (name, bytes) in engine_files {
            std::fs::write(out.join("engine").join(name), bytes)
                .map_err(|e| format!("failed to write engine/{name}: {e}"))?;
        }
    }
    Ok(compiled.len())
}

/// Content hash (FNV-1a, 64 bits) of everything the page loads. `index.html` stamps it into
/// every script, data and engine URL (`?v=<id>`), so a redeploy that keeps file names still
/// makes browsers fetch the new files. Deterministic: same inputs, same id.
fn build_id<'a>(chunks: impl Iterator<Item = &'a [u8]>) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for chunk in chunks {
        // JSON is hashed with sorted keys: the generator's map order varies run to run, and the
        // id must change only when content does.
        let canon = serde_json::from_slice::<serde_json::Value>(chunk)
            .ok()
            .map(|v| sorted(&v));
        for b in canon.as_deref().unwrap_or(chunk).iter().chain(&[0xff]) {
            h = (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3);
        }
    }
    format!("{h:016x}")
}

fn sorted(v: &serde_json::Value) -> Vec<u8> {
    use serde_json::Value;
    match v {
        Value::Object(m) => {
            let mut keys: Vec<_> = m.keys().collect();
            keys.sort();
            let mut out = b"{".to_vec();
            for k in keys {
                out.extend(format!("{k:?}:").bytes());
                out.extend(sorted(&m[k]));
                out.push(b',');
            }
            out.push(b'}');
            out
        }
        Value::Array(a) => {
            let mut out = b"[".to_vec();
            for x in a {
                out.extend(sorted(x));
                out.push(b',');
            }
            out.push(b']');
            out
        }
        other => other.to_string().into_bytes(),
    }
}

/// One `(relative path, JSON)` per component, size, color scheme and scale: the document
/// `Engine` reads, so the page fetches only the variant it draws.
fn split_variants(
    compiled: &serde_json::Map<String, serde_json::Value>,
) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for (name, c) in compiled {
        for key in c["variants"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(k, _)| k)
        {
            let doc = visual::CompiledVariant::from_compiled(c, key)
                .map_err(|e| format!("{name} {key}: {e}"))?
                .to_value();
            out.push((
                format!("variants/{name}/{}.json", key.replace('|', "-")),
                serde_json::to_string(&doc).map_err(|e| e.to_string())?,
            ));
        }
    }
    Ok(out)
}

/// What `data.json` keeps of a compiled recipe: its variant keys, option defaults and what
/// the demo can change (label text, a swappable content icon), without the variants.
fn summaries(
    compiled: &serde_json::Map<String, serde_json::Value>,
) -> serde_json::Map<String, serde_json::Value> {
    compiled
        .iter()
        .map(|(name, c)| {
            let variants = c["variants"].as_object();
            let parts: Vec<&serde_json::Value> = variants
                .into_iter()
                .flat_map(|v| v.values())
                .flat_map(|p| p.as_object().into_iter().flat_map(|p| p.values()))
                .collect();
            let icons: Vec<_> = parts.iter().filter(|p| p["icon"]["content"] == true).collect();
            let icon = if icons.is_empty() {
                serde_json::Value::Null
            } else {
                serde_json::json!({ "optional": icons.iter().all(|p| p["icon"]["optional"] == true) })
            };
            let keys: Vec<&String> = variants.into_iter().flat_map(|v| v.keys()).collect();
            let mut summary = serde_json::json!({
                "root": c["root"], "sizeScale": c["sizeScale"],
                "optionDefaults": c["optionDefaults"], "variants": keys,
                "content": { "label": parts.iter().any(|p| p["kind"] == "text"), "icon": icon },
            });
            if !c["impliesState"].is_null() {
                summary["impliesState"] = c["impliesState"].clone();
            }
            (name.clone(), summary)
        })
        .collect()
}

/// The demo workflow icons (one drawing each), keyed `workflow:<name>` like a compiled
/// recipe's `drawings`, so the explorer can swap a content icon without the catalog.
fn workflow_icons(graph: &TokenGraph) -> serde_json::Map<String, serde_json::Value> {
    graph
        .icons
        .iter()
        .filter(|s| s.set == "workflow")
        .filter_map(|s| s.raw.get("icons")?.as_object())
        .flatten()
        .map(|(name, icon)| {
            (
                format!("workflow:{name}"),
                serde_json::json!({ "viewBox": icon.get("viewBox"), "paths": icon.get("paths") }),
            )
        })
        .collect()
}

/// Whether `component` has an implementation row the platform's manifest owns (the
/// cascade stamps each merged row's `implementation` with the platform id).
fn implemented_by(graph: &TokenGraph, component: &str, platform_id: &str) -> bool {
    graph
        .components
        .iter()
        .find(|c| c.name == component)
        .and_then(|c| c.raw.get("implementations"))
        .and_then(|rows| rows.as_array())
        .is_some_and(|rows| {
            rows.iter()
                .any(|r| r.get("implementation").and_then(|v| v.as_str()) == Some(platform_id))
        })
}

/// Collect the token labels (and alias-chain hops) a compiled recipe refers to.
fn referenced_labels(v: &serde_json::Value, out: &mut std::collections::HashSet<String>) {
    match v {
        serde_json::Value::Object(m) => {
            for (k, val) in m {
                match (k.as_str(), val) {
                    ("token", serde_json::Value::String(s)) => {
                        out.insert(s.clone());
                    }
                    ("chain", serde_json::Value::Array(a)) => {
                        out.extend(a.iter().filter_map(|x| x.as_str().map(String::from)));
                    }
                    _ => referenced_labels(val, out),
                }
            }
        }
        serde_json::Value::Array(a) => a.iter().for_each(|x| referenced_labels(x, out)),
        _ => {}
    }
}

/// Figma collection and variable name for each token the compiled recipes use.
fn figma_names(
    graph: &TokenGraph,
    compiled: &serde_json::Map<String, serde_json::Value>,
) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let mut labels = std::collections::HashSet::new();
    compiled
        .values()
        .for_each(|c| referenced_labels(c, &mut labels));
    let specs = figma::mapping::collection_specs(&graph.mode_sets).map_err(|e| e.to_string())?;
    let tokens = figma::mapping::export_tokens(graph).map_err(|e| e.to_string())?;
    let names = figma::mapping::variable_names(&tokens, &specs, None);
    let mut out = serde_json::Map::new();
    for rec in graph.tokens.values() {
        let label = visual::token_label(rec);
        if !labels.contains(&label) || out.contains_key(&label) {
            continue;
        }
        let Some(key) = rec.raw.get("name").and_then(extract_legacy_key) else {
            continue;
        };
        if let Some(n) = names.get(&key) {
            out.insert(
                label,
                serde_json::json!({ "collection": n.collection, "name": n.name }),
            );
        }
    }
    Ok(out)
}
