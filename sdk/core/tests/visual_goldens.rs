// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Golden SVGs, committed per component under
//! `tests/fixtures/components/<component>/goldens/<case>.svg`, so a change to a recipe,
//! token, relationship or the layout engine shows up in review as an SVG diff.
//!
//! Every recipe gets the generic cases (`default`, `all-on-dark-mobile`,
//! `first-values-wireframe`, and `demo` when its slots declare one). Its own cases are data:
//! `tests/fixtures/components/<component>/golden-cases.json` is an array of
//! `{ "name": ..., <render request fields> }`, each overlaid on the `default` case. The fields
//! are the render-request fields (`size`, `states`, `options`, `label`, `width`, `icon`,
//! `slots`) plus `colorScheme` and `scale` for the mode. Adding a case is a data edit.
//!
//! The harness is `libtest-mimic` (`harness = false`): one test per recipe, named after its
//! visuals file, plus the checks below. Run or regenerate one recipe with `-- <name> --exact`
//! (one filter; without `--exact` it matches a substring).
//!
//! After an intended change, regenerate (all recipes, or add `-- <name> --exact`):
//! `VISUAL_PARITY_UPDATE=1 cargo test -p design-data-core --test visual_goldens`

use std::collections::HashMap;
use std::path::PathBuf;

use design_data_core::graph::TokenGraph;
use design_data_core::visual::{
    build_scene_cached, scene_to_svg, RenderRequest, SceneCache, SlotFill,
};
use serde_json::Value;

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data")
}

fn components_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/components")
}

fn golden_dir(name: &str) -> PathBuf {
    components_dir().join(name).join("goldens")
}

fn cases_path(name: &str) -> PathBuf {
    components_dir().join(name).join("golden-cases.json")
}

/// Applies the recipe's `golden-cases.json` to the generic cases in `out`. A case named like a
/// generic case (`default`, `all-on-dark-mobile`, `first-values-wireframe`) changes that case;
/// any other name adds a case built on the generic `default`. Each field given replaces the
/// field it names.
fn apply_cases(name: &str, out: &mut Vec<(String, RenderRequest)>) {
    let path = cases_path(name);
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return,
        Err(e) => panic!("read {}: {e}", path.display()),
    };
    let base = out[0].1.clone();
    let mut seen = std::collections::BTreeSet::new();
    let cases: Vec<serde_json::Map<String, Value>> =
        serde_json::from_str(&text).unwrap_or_else(|e| panic!("parse {}: {e}", path.display()));
    for mut case in cases {
        {
            let golden = match case.remove("name") {
                Some(Value::String(n)) => n,
                other => panic!(
                    "{}: a case needs a string \"name\", got {other:?}",
                    path.display()
                ),
            };
            assert!(
                seen.insert(golden.clone()),
                "{}: two cases are named {golden}",
                path.display()
            );
            let at = |field: &str| format!("{}: case {golden}: {field}", path.display());
            let existing = out.iter().position(|(g, _)| *g == golden);
            let mut r = existing.map_or_else(|| base.clone(), |i| out[i].1.clone());
            for (field, value) in case {
                match field.as_str() {
                    "size" | "label" | "colorScheme" | "scale" => {
                        let v = value
                            .as_str()
                            .unwrap_or_else(|| panic!("{} is not a string", at(&field)))
                            .to_string();
                        match field.as_str() {
                            "size" => r.size = v,
                            "label" => r.label = v,
                            mode => {
                                r.mode.insert(mode.to_string(), v);
                            }
                        }
                    }
                    "states" => {
                        r.states = serde_json::from_value(value)
                            .unwrap_or_else(|e| panic!("{}: {e}", at("states")))
                    }
                    "options" => {
                        let options: HashMap<String, Value> = serde_json::from_value(value)
                            .unwrap_or_else(|e| panic!("{}: {e}", at("options")));
                        r.options = options;
                    }
                    "width" => {
                        r.width = Some(
                            value
                                .as_f64()
                                .unwrap_or_else(|| panic!("{} is not a number", at("width"))),
                        )
                    }
                    "icon" => {
                        r.icon = Some(
                            serde_json::from_value(value)
                                .unwrap_or_else(|e| panic!("{}: {e}", at("icon"))),
                        )
                    }
                    "slots" => {
                        r.slots = serde_json::from_value(value)
                            .unwrap_or_else(|e| panic!("{}: {e}", at("slots")))
                    }
                    other => panic!("{}: unknown field {other:?}", path.display()),
                }
            }
            match existing {
                Some(i) => out[i].1 = r,
                None => out.push((golden, r)),
            }
        }
    }
}

fn read_json(path: PathBuf) -> Value {
    serde_json::from_str(
        &std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{path:?}: {e}")),
    )
    .unwrap_or_else(|e| panic!("{path:?}: {e}"))
}

fn load_graph() -> TokenGraph {
    let d = data_dir();
    TokenGraph::from_json_dir_with_catalogs(
        &d.join("tokens"),
        Some(&d.join("mode-sets")),
        Some(&d.join("components")),
    )
    .expect("graph")
    .with_relationships(
        TokenGraph::load_spec_relationships(&d.join("relationships")).expect("rels"),
    )
    .with_icons(TokenGraph::load_spec_icons(&d.join("icons")).expect("icons"))
    .with_visuals(TokenGraph::load_spec_visuals(&d.join("visuals")).expect("visuals"))
    .with_behaviors_dir(&d.join("behaviors"))
    .expect("behaviors")
}

/// The option values for one golden: `pick` maps an option definition to a value or skips it.
fn pick(
    options: &serde_json::Map<String, Value>,
    f: impl Fn(&Value) -> Option<Value>,
) -> HashMap<String, Value> {
    options
        .iter()
        .filter(|(n, _)| n.as_str() != "size")
        .filter_map(|(n, def)| f(def).map(|v| (n.clone(), v)))
        .collect()
}

fn enum_at(first: bool) -> impl Fn(&Value) -> Option<Value> {
    move |def| {
        let vals = def.get("values")?.as_array()?;
        let v = if first { vals.first() } else { vals.last() }?;
        Some(v.get("value").cloned().unwrap_or_else(|| v.clone()))
    }
}

fn bools(def: &Value) -> Option<Value> {
    (def.get("type").and_then(Value::as_str) == Some("boolean")).then_some(Value::Bool(true))
}

/// The `demo` fills of a component's slots, as a render request's `slots`.
fn demo_slots(component: &Value) -> HashMap<String, Vec<SlotFill>> {
    component
        .get("slots")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|s| s.get("collection").is_none())
        .filter_map(|s| {
            let fills = serde_json::from_value(s.get("demo")?.clone()).expect("demo fills");
            Some((s.get("name")?.as_str()?.to_string(), fills))
        })
        .collect()
}

/// The `demo` of a component's collection slots: the collection option's array value.
fn demo_options(component: &Value) -> Vec<(String, Value)> {
    component
        .get("slots")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| {
            Some((
                s.get("collection")?.as_str()?.to_string(),
                s.get("demo")?.clone(),
            ))
        })
        .collect()
}

fn requests(name: &str, recipe: &Value, component: &Value) -> Vec<(String, RenderRequest)> {
    let none = serde_json::Map::new();
    let options = component
        .get("options")
        .and_then(Value::as_object)
        .unwrap_or(&none);
    let size = options
        .get("size")
        .and_then(|s| s.get("default"))
        .and_then(Value::as_str)
        .map(String::from)
        .or_else(|| {
            recipe
                .get("sizeScale")
                .and_then(Value::as_object)
                .and_then(|m| m.keys().next().cloned())
        })
        .expect("size");
    let state = component
        .get("states")
        .and_then(Value::as_array)
        .and_then(|a| {
            a.iter()
                .filter_map(|s| s.get("name").and_then(Value::as_str))
                .find(|n| *n != "disabled")
        })
        .map(String::from);
    let req = |states: Vec<String>, options: HashMap<String, Value>, scheme: &str, scale: &str| {
        RenderRequest {
            component: name.into(),
            size: size.clone(),
            states,
            options,
            mode: [("colorScheme", scheme), ("scale", scale)]
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
            label: "Label".into(),
            icon: None,
            text_metrics: None,
            slots: Default::default(),
            icon_rotation: None,
            width: None,
        }
    };
    let mut all_on = pick(options, enum_at(false));
    all_on.extend(pick(options, bools));
    let mut out: Vec<(String, RenderRequest)> = vec![
        (
            "default".into(),
            req(vec![], HashMap::new(), "light", "desktop"),
        ),
        (
            "all-on-dark-mobile".into(),
            req(state.into_iter().collect(), all_on, "dark", "mobile"),
        ),
        (
            "first-values-wireframe".into(),
            req(vec![], pick(options, enum_at(true)), "wireframe", "desktop"),
        ),
    ];
    // Per-component cases (tests/fixtures/components/<name>/golden-cases.json): changes to the
    // generic cases above and extra cases built on `default`.
    apply_cases(name, &mut out);
    // A component whose slots declare a `demo` draws it: the content every host shows.
    let demo = demo_slots(component);
    let demo_opts = demo_options(component);
    if !demo.is_empty() || !demo_opts.is_empty() {
        let mut r = req(vec![], HashMap::new(), "light", "desktop");
        r.slots = demo;
        for (option, entries) in demo_opts {
            r.options.insert(option, entries);
        }
        out.push(("demo".into(), r));
    }
    out
}

/// Every demo fill is drawn: no diagnostics, and each slot's recipe part holds exactly as many
/// nested items as the slot's `demo` lists, within its `max`.
fn demo_slots_draw_every_fill_they_declare() {
    let graph = load_graph();
    let cache = SceneCache::default();
    let mut hosts = 0;
    for (name, recipe, component, req) in std::fs::read_dir(data_dir().join("components"))
        .expect("components dir")
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.path().file_stem()?.to_string_lossy().into_owned();
            let component = read_json(e.path());
            if demo_slots(&component).is_empty() {
                return None;
            }
            let recipe = read_json(data_dir().join(format!("visuals/{name}.json")));
            let (_, req) = requests(&name, &recipe, &component)
                .into_iter()
                .find(|(g, _)| *g == "demo")?;
            Some((name, recipe, component, req))
        })
    {
        hosts += 1;
        let scene = build_scene_cached(&graph, &recipe, &req, &cache).expect("scene");
        assert!(
            scene.diagnostics.is_empty(),
            "{name}: {:?}",
            scene.diagnostics
        );
        for slot in component["slots"].as_array().unwrap() {
            let Some(demo) = slot.get("demo").and_then(Value::as_array) else {
                continue;
            };
            let part = slot["part"].as_str().unwrap();
            let drawn = (1..=demo.len() + 1)
                .filter(|n| {
                    let id = format!("{part}-{n}");
                    scene.nodes.iter().any(|node| node.part == id)
                })
                .count();
            assert_eq!(drawn, demo.len(), "{name}/{}: fills drawn", slot["name"]);
            if let Some(max) = slot.get("max").and_then(Value::as_u64) {
                assert!(drawn as u64 <= max, "{name}/{}: over max", slot["name"]);
            }
        }
    }
    assert_eq!(hosts, 17);
}

/// A collection slot's demo reaches the request as the array option: the repeated part is
/// drawn once per entry, and the scene has no diagnostics.
fn collection_demos_draw_one_copy_per_entry() {
    let graph = load_graph();
    let cache = SceneCache::default();
    let mut hosts = 0;
    for name in ["date-field", "time-field", "segmented-text-field"] {
        let component = read_json(data_dir().join(format!("components/{name}.json")));
        let recipe = read_json(data_dir().join(format!("visuals/{name}.json")));
        let (_, req) = requests(name, &recipe, &component)
            .into_iter()
            .find(|(g, _)| *g == "demo")
            .expect("demo request");
        let scene = build_scene_cached(&graph, &recipe, &req, &cache).expect("scene");
        assert!(
            scene.diagnostics.is_empty(),
            "{name}: {:?}",
            scene.diagnostics
        );
        let slot = &component["slots"][0];
        let entries = slot["demo"].as_array().unwrap();
        let drawn = (1..=entries.len() + 1)
            .filter(|n| {
                let id = format!("{}-{n}", slot["part"].as_str().unwrap());
                scene.nodes.iter().any(|node| node.part == id)
            })
            .count();
        assert_eq!(drawn, entries.len(), "{name}: segment copies drawn");
        hosts += 1;
    }
    assert_eq!(hosts, 3);
}

fn recipe_names() -> Vec<String> {
    let mut recipes: Vec<String> = std::fs::read_dir(data_dir().join("visuals"))
        .expect("visuals dir")
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let p = e.path();
            (p.extension().is_some_and(|x| x == "json"))
                .then(|| p.file_stem().unwrap().to_string_lossy().into_owned())
        })
        .collect();
    recipes.sort();
    assert!(!recipes.is_empty());
    recipes
}

fn updating() -> bool {
    std::env::var("VISUAL_PARITY_UPDATE").is_ok_and(|v| v == "1")
}

/// Renders every case of one recipe and compares it with its golden SVG, or writes the SVGs
/// when VISUAL_PARITY_UPDATE=1.
fn check_recipe(name: &str) {
    let graph = load_graph();
    let cache = SceneCache::default();
    let recipe = read_json(data_dir().join(format!("visuals/{name}.json")));
    let component = read_json(data_dir().join(format!("components/{name}.json")));
    let mut seen = std::collections::BTreeSet::new();
    let mut problems = Vec::new();
    for (golden, req) in requests(name, &recipe, &component) {
        assert!(
            seen.insert(golden.clone()),
            "{name}: two cases are named {golden}"
        );
        let svg = scene_to_svg(
            &build_scene_cached(&graph, &recipe, &req, &cache)
                .unwrap_or_else(|e| panic!("{name}/{golden}: {e}")),
        );
        let file = golden_dir(name).join(format!("{golden}.svg"));
        if updating() {
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(&file, &svg).unwrap();
            continue;
        }
        match std::fs::read_to_string(&file) {
            Ok(g) if g == svg => {}
            Ok(_) => problems.push(format!("{name}/{golden}: differs from the golden")),
            Err(_) => problems.push(format!(
                "{name}/{golden}: missing golden; run with VISUAL_PARITY_UPDATE=1 (add `-- {name} --exact` for this recipe only)"
            )),
        }
    }
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}

/// Every golden SVG belongs to a case of an existing recipe, and every golden-cases.json
/// belongs to an existing recipe, so a renamed or removed case leaves no stale file.
fn check_golden_files() {
    let recipes = recipe_names();
    let mut problems = Vec::new();
    for entry in std::fs::read_dir(components_dir())
        .expect("components dir")
        .filter_map(|e| e.ok())
    {
        let Some(name) = entry.file_name().to_str().map(String::from) else {
            continue;
        };
        let has_cases = cases_path(&name).is_file();
        let goldens = golden_dir(&name);
        if !has_cases && !goldens.is_dir() {
            continue;
        }
        if !recipes.contains(&name) {
            problems.push(format!("{name}: golden-cases.json or goldens/ for a component without a recipe (delete them)"));
            continue;
        }
        if updating() || !goldens.is_dir() {
            continue; // the recipe's own test writes or reports missing goldens
        }
        let recipe = read_json(data_dir().join(format!("visuals/{name}.json")));
        let component = read_json(data_dir().join(format!("components/{name}.json")));
        let cases: std::collections::BTreeSet<String> = requests(&name, &recipe, &component)
            .into_iter()
            .map(|(g, _)| g)
            .collect();
        for svg in std::fs::read_dir(&goldens)
            .expect("goldens dir")
            .filter_map(|e| e.ok())
        {
            let file = svg.file_name().to_string_lossy().into_owned();
            match file.strip_suffix(".svg") {
                Some(case) if cases.contains(case) => {}
                _ => problems.push(format!(
                    "{name}/goldens/{file}: no case draws it (delete it)"
                )),
            }
        }
    }
    problems.sort();
    assert!(problems.is_empty(), "\n{}\n", problems.join("\n"));
}

/// A recipe that reads `facets` draws what the option form draws. This graph loads the contracts,
/// so the clause resolves; without them it would never match.
fn a_facets_clause_draws_the_same_scene_as_the_option_form() {
    let g = load_graph();
    let faceted = g
        .visual_recipe("switch")
        .expect("switch recipe")
        .raw
        .clone();
    let mut recipe = faceted.clone();
    *recipe
        .pointer_mut("/parts/track/props/strokeWidth/1/when")
        .expect("track stroke-width rule") =
        serde_json::json!({ "options": { "isSelected": true } });
    assert_ne!(recipe, faceted);
    let svg = |recipe: &Value, selected: bool| {
        let req = RenderRequest {
            component: "switch".into(),
            size: "m".into(),
            options: HashMap::from([("isSelected".to_string(), Value::Bool(selected))]),
            mode: HashMap::from([
                ("colorScheme".to_string(), "light".to_string()),
                ("scale".to_string(), "desktop".to_string()),
            ]),
            label: "Label".into(),
            ..Default::default()
        };
        let scene = build_scene_cached(&g, recipe, &req, &SceneCache::default()).expect("scene");
        scene_to_svg(&scene)
    };
    assert_eq!(svg(&recipe, true), svg(&faceted, true));
    assert_eq!(svg(&recipe, false), svg(&faceted, false));
    assert_ne!(svg(&faceted, true), svg(&faceted, false));
}

/// Runs a check as a libtest-mimic trial: a panic (an assert) becomes the test's failure.
fn trial(
    name: String,
    check: impl FnOnce() + Send + std::panic::UnwindSafe + 'static,
) -> libtest_mimic::Trial {
    libtest_mimic::Trial::test(name, move || {
        std::panic::catch_unwind(check).map_err(|panic| {
            let msg = panic
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| panic.downcast_ref::<&str>().map(|s| s.to_string()))
                .unwrap_or_else(|| "test panicked".into());
            libtest_mimic::Failed::from(msg)
        })
    })
}

fn main() {
    let args = libtest_mimic::Arguments::from_args();
    let mut trials = vec![
        trial("golden_files_match_cases".into(), check_golden_files),
        trial(
            "demo_slots_draw_every_fill_they_declare".into(),
            demo_slots_draw_every_fill_they_declare,
        ),
        trial(
            "collection_demos_draw_one_copy_per_entry".into(),
            collection_demos_draw_one_copy_per_entry,
        ),
        trial(
            "a_facets_clause_draws_the_same_scene_as_the_option_form".into(),
            a_facets_clause_draws_the_same_scene_as_the_option_form,
        ),
    ];
    trials.extend(
        recipe_names()
            .into_iter()
            .map(|name| trial(name.clone(), move || check_recipe(&name))),
    );
    libtest_mimic::run(&args, trials).exit();
}
