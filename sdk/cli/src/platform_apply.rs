// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `design-data platform diff` and `design-data platform apply`.
//!
//! `diff` compares the foundation with a platform's applied graph (or one platform with
//! another) and names the manifest entry behind every change. `apply` writes the applied graph
//! as a dataset directory the loaders read back: `tokens/`, `relationships/`, `components/`,
//! `mode-sets/`, `visuals/`, `fields/` and `registry/`.

use std::collections::BTreeMap;
use std::path::Path;

use design_data_core::data_source::{self, CliPathOverrides};
use design_data_core::graph::{Layer, TokenGraph};
use design_data_core::legacy::strip_override_provenance;
use design_data_core::manifest;
use design_data_core::platform_diff::{diff_platform, PlatformSide};
use design_data_core::record_diff::{Change, DatasetDiff};
use miette::{IntoDiagnostic, WrapErr};
use serde_json::{json, Value};

use crate::{load_visual_graph_restricted, resolve_data_source, ExitCode};

/// The record kinds `apply` writes, one directory each.
const MANAGED_DIRS: [&str; 7] = [
    "tokens",
    "relationships",
    "components",
    "mode-sets",
    "visuals",
    "fields",
    "registry",
];

/// A platform's applied graph and the merged manifest behind it, or the bare foundation.
struct Loaded {
    graph: TokenGraph,
    manifest: Option<Value>,
    resolved: data_source::ResolvedData,
}

fn load(platform: &str, applied: bool) -> miette::Result<Loaded> {
    let resolved = resolve_data_source(CliPathOverrides {
        platform_id: Some(platform.to_string()),
        ..Default::default()
    })?;
    load_resolved(platform, applied, resolved)
}

fn load_resolved(
    platform: &str,
    applied: bool,
    mut resolved: data_source::ResolvedData,
) -> miette::Result<Loaded> {
    if resolved.platform_manifest.is_none() {
        return Err(miette::miette!(
            "no platform manifest is configured for `{platform}` (register it under `[platforms]`)"
        ));
    }
    let manifest = manifest::load_configured_manifest(&resolved)
        .into_diagnostic()
        .wrap_err("failed to load platform manifest")?;
    if !applied {
        resolved.platform_manifest = None;
    }
    let (graph, _, _, _) = load_visual_graph_restricted(&resolved, None, true)?;
    Ok(Loaded {
        graph,
        manifest: manifest.filter(|_| applied),
        resolved,
    })
}

pub fn run_diff(id: &str, against: Option<&str>, json: bool) -> miette::Result<ExitCode> {
    let head = load(id, true)?;
    let base = match against {
        Some(other) => load(other, true)?,
        None => load(id, false)?,
    };
    let diff = diff_platform(
        PlatformSide {
            graph: &base.graph,
            manifest: base.manifest.as_ref(),
        },
        PlatformSide {
            graph: &head.graph,
            manifest: head.manifest.as_ref(),
        },
    );
    let base_label = against.unwrap_or("foundation");
    if json {
        let out = json!({"base": base_label, "head": id, "diff": diff});
        println!("{}", serde_json::to_string_pretty(&out).into_diagnostic()?);
    } else {
        print!("{}", render_table(base_label, id, &diff));
    }
    Ok(ExitCode::SUCCESS)
}

fn render_table(base: &str, head: &str, diff: &DatasetDiff) -> String {
    let mut out = format!(
        "platform diff: {base} -> {head}: {} change(s), {} alias-resolved value change(s)\n",
        diff.changes.len(),
        diff.resolved.len()
    );
    if diff.changes.is_empty() {
        return out;
    }
    let verb = |c: &Change| format!("{c:?}").to_lowercase();
    let rows: Vec<[String; 4]> = diff
        .changes
        .iter()
        .map(|c| {
            let by = if c.provenance.is_empty() {
                "-".to_string()
            } else {
                c.provenance
                    .iter()
                    .map(|p| format!("{}:{}", format!("{:?}", p.side).to_lowercase(), p.entry))
                    .collect::<Vec<_>>()
                    .join(", ")
            };
            let mut name = match (&c.change, c.before.as_ref().and_then(|b| b.as_str())) {
                (Change::Renamed, Some(old)) => format!("{old} -> {}", c.name),
                _ => c.name.clone(),
            };
            if !c.cascade.is_empty() {
                name.push_str(&format!(" (+{} rolled up)", c.cascade.len()));
            }
            [verb(&c.change), c.kind.to_string(), name, by]
        })
        .collect();
    let mut w = ["CHANGE".len(), "KIND".len(), "NAME".len()];
    for r in &rows {
        for (i, width) in w.iter_mut().enumerate() {
            *width = (*width).max(r[i].chars().count());
        }
    }
    out.push_str(&format!(
        "{:<w0$}  {:<w1$}  {:<w2$}  PROVENANCE\n",
        "CHANGE",
        "KIND",
        "NAME",
        w0 = w[0],
        w1 = w[1],
        w2 = w[2]
    ));
    for r in rows {
        out.push_str(&format!(
            "{:<w0$}  {:<w1$}  {:<w2$}  {}\n",
            r[0],
            r[1],
            r[2],
            r[3],
            w0 = w[0],
            w1 = w[1],
            w2 = w[2]
        ));
    }
    out
}

pub fn run_apply(id: &str, out: &Path, force: bool) -> miette::Result<ExitCode> {
    let loaded = load(id, true)?;
    let counts = write_dataset(&loaded, out, force)?;
    println!("wrote platform `{id}` to {}", out.display());
    for (kind, n) in counts {
        println!("  {kind}: {n}");
    }
    Ok(ExitCode::SUCCESS)
}

fn write_json(path: &Path, value: &Value) -> miette::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).into_diagnostic()?;
    }
    let mut text = serde_json::to_string_pretty(value).into_diagnostic()?;
    text.push('\n');
    std::fs::write(path, text)
        .into_diagnostic()
        .wrap_err_with(|| format!("failed to write {}", path.display()))
}

/// The file a record is written to: its foundation file, or `platform<suffix>` for a record
/// the manifest added or replaced (its `file` is `manifest.json`).
fn file_for(file: &Path, layer: Option<Layer>, suffix: &str) -> String {
    let name = file.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if name.is_empty() || name == "manifest.json" || layer == Some(Layer::Platform) {
        format!("platform{suffix}")
    } else {
        name.to_string()
    }
}

fn copy_dir(from: &Path, to: &Path) -> miette::Result<()> {
    std::fs::create_dir_all(to).into_diagnostic()?;
    for entry in std::fs::read_dir(from).into_diagnostic()? {
        let entry = entry.into_diagnostic()?;
        let target = to.join(entry.file_name());
        if entry.file_type().into_diagnostic()?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), &target).into_diagnostic()?;
        }
    }
    Ok(())
}

/// Resolve symlinks and `..` in a path that may not exist yet: canonicalize the deepest
/// existing ancestor and append the rest.
pub(crate) fn resolve_path(p: &Path) -> std::path::PathBuf {
    let abs = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    let mut rest = Vec::new();
    let mut cur = abs.as_path();
    loop {
        if let Ok(c) = cur.canonicalize() {
            return rest.iter().rev().fold(c, |acc, n| acc.join(n));
        }
        match (cur.parent(), cur.file_name()) {
            (Some(parent), Some(name)) => {
                rest.push(name.to_owned());
                cur = parent;
            }
            _ => return abs,
        }
    }
}

/// `--out` must not be, contain or sit inside the dataset the platform is read from: `--force`
/// deletes the managed directories under it.
fn refuse_dataset_overlap(loaded: &Loaded, out: &Path) -> miette::Result<()> {
    let r = &loaded.resolved;
    let mut sources = vec![r.tokens_root.clone()];
    if let Some(root) = r.tokens_root.parent() {
        sources.push(root.to_path_buf());
    }
    sources.extend(
        [
            &r.mode_sets,
            &r.components,
            &r.fields,
            &r.relationships,
            &r.icons,
            &r.guidelines,
        ]
        .into_iter()
        .flatten()
        .cloned(),
    );
    let out = resolve_path(out);
    for s in sources {
        let s = resolve_path(&s);
        if out.starts_with(&s) || s.starts_with(&out) {
            return Err(miette::miette!(
                "unsafe --out {}: it overlaps the dataset ({}) that platform apply reads",
                out.display(),
                s.display()
            ));
        }
    }
    Ok(())
}

fn write_dataset(
    loaded: &Loaded,
    out: &Path,
    force: bool,
) -> miette::Result<BTreeMap<&'static str, usize>> {
    refuse_dataset_overlap(loaded, out)?;
    if out.exists() {
        let non_empty = out.is_file() || std::fs::read_dir(out).into_diagnostic()?.next().is_some();
        if non_empty && !force {
            return Err(miette::miette!(
                "{} is not empty; pass --force to overwrite its dataset directories",
                out.display()
            ));
        }
        if force {
            for d in MANAGED_DIRS {
                let p = out.join(d);
                if p.is_dir() {
                    std::fs::remove_dir_all(&p).into_diagnostic()?;
                }
            }
        }
    }
    let graph = &loaded.graph;
    let mut counts = BTreeMap::new();

    // tokens
    let mut tokens: BTreeMap<String, Vec<(usize, &str, Value)>> = BTreeMap::new();
    for (key, t) in &graph.tokens {
        tokens
            .entry(file_for(&t.file, Some(t.layer), ".tokens.json"))
            .or_default()
            .push((t.index, key, strip_override_provenance(&t.raw)));
    }
    counts.insert("tokens", graph.tokens.len());
    for (file, mut list) in tokens {
        list.sort_by(|a, b| (a.0, a.1).cmp(&(b.0, b.1)));
        let arr: Vec<Value> = list.into_iter().map(|t| t.2).collect();
        write_json(&out.join("tokens").join(file), &Value::Array(arr))?;
    }

    // relationships
    let mut rels: BTreeMap<String, Vec<(usize, Value)>> = BTreeMap::new();
    for r in &graph.relationships {
        rels.entry(file_for(&r.file, None, ".json"))
            .or_default()
            .push((r.index, r.raw.clone()));
    }
    counts.insert("relationships", graph.relationships.len());
    for (file, mut list) in rels {
        list.sort_by_key(|r| r.0);
        let arr: Vec<Value> = list.into_iter().map(|r| r.1).collect();
        write_json(&out.join("relationships").join(file), &Value::Array(arr))?;
    }

    // components and visuals
    for c in &graph.components {
        let name = c.raw.get("name").and_then(Value::as_str).unwrap_or(&c.name);
        write_json(&out.join("components").join(format!("{name}.json")), &c.raw)?;
    }
    counts.insert("components", graph.components.len());
    for v in &graph.visuals {
        let name = v
            .raw
            .get("component")
            .and_then(Value::as_str)
            .unwrap_or(&v.component);
        write_json(&out.join("visuals").join(format!("{name}.json")), &v.raw)?;
    }
    counts.insert("visuals", graph.visuals.len());

    // mode sets: keep the foundation file's other keys (description) when it can be read
    for m in &graph.mode_sets {
        let mut doc = std::fs::read_to_string(&m.file)
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .filter(|v| v.get("name").and_then(Value::as_str) == Some(&m.name))
            .unwrap_or_else(|| {
                json!({
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/mode-set.schema.json",
                    "specVersion": "1.0.0-draft",
                    "name": m.name,
                })
            });
        let known = graph.identity.mode_sets.get(&m.name);
        let original: Vec<Value> = doc
            .get("modes")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        doc["modes"] = design_data_core::identity::rebuild_modes(&original, &m.modes, known);
        if let Some(u) = known.and_then(|k| k.uuid.as_deref()) {
            doc["uuid"] = json!(u);
        }
        doc["default"] = json!(m.default_mode);
        write_json(
            &out.join("mode-sets").join(format!("{}.json", m.name)),
            &doc,
        )?;
    }
    counts.insert("mode-sets", graph.mode_sets.len());

    write_fields(loaded, out, &mut counts)?;
    write_registry(loaded, out)?;
    Ok(counts)
}

/// The foundation `fields/` catalog, with the manifest's `extensions.fields` entries added
/// or replacing a field of the same name.
fn write_fields(
    loaded: &Loaded,
    out: &Path,
    counts: &mut BTreeMap<&'static str, usize>,
) -> miette::Result<()> {
    let dir = out.join("fields");
    if let Some(src) = loaded.resolved.fields.as_deref().filter(|d| d.is_dir()) {
        copy_dir(src, &dir)?;
    }
    let entries = loaded
        .manifest
        .as_ref()
        .and_then(|m| m.pointer("/extensions/fields"))
        .and_then(Value::as_array);
    for entry in entries.into_iter().flatten() {
        let Some(name) = entry.get("name").and_then(Value::as_str) else {
            continue;
        };
        let mut doc = entry.clone();
        if doc.get("$schema").is_none() {
            doc["$schema"] = json!(
                "https://opensource.adobe.com/spectrum-design-data/schemas/v0/field.schema.json"
            );
            doc["specVersion"] = json!("1.0.0-draft");
        }
        write_json(&dir.join(format!("{name}.json")), &doc)?;
    }
    let n = std::fs::read_dir(&dir)
        .map(|d| d.filter_map(Result::ok).count())
        .unwrap_or(0);
    counts.insert("fields", n);
    Ok(())
}

/// The foundation `registry/` folder, with the terms the manifest adds merged into each
/// registry it names. A term the registry skips (its id or an alias is already held) is not
/// written, so loading the folder gives the registry the applied graph carries.
fn write_registry(loaded: &Loaded, out: &Path) -> miette::Result<()> {
    let dir = out.join("registry");
    let src = loaded
        .resolved
        .tokens_root
        .parent()
        .map(|p| p.join("registry"))
        .filter(|p| p.is_dir());
    if let Some(src) = &src {
        copy_dir(src, &dir)?;
    }
    let by_registry = loaded
        .manifest
        .as_ref()
        .and_then(|m| m.pointer("/extensions/registry"))
        .and_then(Value::as_object);
    let (foundation, _) =
        design_data_core::registry::RegistryData::for_tokens_root(&loaded.resolved.tokens_root);
    for (name, terms) in by_registry.into_iter().flatten() {
        let terms = terms.as_array().map_or(&[][..], Vec::as_slice);
        let (_, skips) = foundation
            .with_extra_terms_reporting(name, terms)
            .map_err(|why| miette::miette!("registry `{name}`: {why}"))?;
        let path = dir.join(format!("{name}.json"));
        let mut doc: Value = std::fs::read_to_string(&path)
            .into_diagnostic()
            .wrap_err_with(|| {
                format!(
                    "the foundation dataset has no registry/{name}.json to add the manifest's terms to"
                )
            })
            .and_then(|t| serde_json::from_str(&t).into_diagnostic())?;
        let values = doc
            .get_mut("values")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| miette::miette!("registry/{name}.json has no `values` array"))?;
        for (i, term) in terms.iter().enumerate() {
            if !skips.iter().any(|s| s.index == i) {
                values.push(term.clone());
            }
        }
        write_json(&path, &doc)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use design_data_core::record_diff::DatasetSnapshot;

    /// Writing an applied graph and loading the directory back gives the same dataset: an empty
    /// record diff and the same count of every record kind.
    #[test]
    fn written_dataset_round_trips_to_an_empty_diff() {
        for platform in ["ios", "react-spectrum", "web-components"] {
            let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
            let resolved = data_source::resolve(
                &repo,
                &CliPathOverrides {
                    platform_id: Some(platform.to_string()),
                    ..Default::default()
                },
            )
            .expect("resolves");
            let loaded = load_resolved(platform, true, resolved).expect("platform loads");
            let out = tempfile::tempdir().unwrap();
            let counts = write_dataset(&loaded, out.path(), false).expect("writes");
            let root = out.path();
            let mut reread = TokenGraph::from_json_dir_with_catalogs(
                &root.join("tokens"),
                Some(&root.join("mode-sets")),
                Some(&root.join("components")),
            )
            .expect("tokens read back");
            reread = reread.with_relationships(
                TokenGraph::load_spec_relationships(&root.join("relationships")).unwrap(),
            );
            reread.visuals = TokenGraph::load_spec_visuals(&root.join("visuals")).unwrap();
            let side = |graph| PlatformSide {
                graph,
                manifest: None,
            };
            let diff = diff_platform(side(&loaded.graph), side(&reread));
            assert!(
                diff.changes.is_empty() && diff.resolved.is_empty(),
                "{platform}: {} change(s), first: {:?}",
                diff.changes.len(),
                diff.changes
                    .first()
                    .map(|c| (c.change, &c.id, &c.kind, &c.name))
            );
            let after = DatasetSnapshot::load(root).expect("reads back");
            assert_eq!(
                after.graph.tokens.len(),
                loaded.graph.tokens.len(),
                "{platform} tokens"
            );
            assert_eq!(
                after.relationships.len(),
                loaded.graph.relationships.len(),
                "{platform} relationships"
            );
            assert_eq!(
                after.components.len(),
                loaded.graph.components.len(),
                "{platform}"
            );
            assert_eq!(
                after.visuals.len(),
                loaded.graph.visuals.len(),
                "{platform} visuals"
            );
            let modes = TokenGraph::load_spec_mode_sets(&out.path().join("mode-sets")).unwrap();
            assert_eq!(
                modes.len(),
                loaded.graph.mode_sets.len(),
                "{platform} mode sets"
            );
            assert_eq!(counts["tokens"], loaded.graph.tokens.len());
            let overridden = std::fs::read_dir(out.path().join("tokens"))
                .unwrap()
                .filter_map(Result::ok)
                .any(|f| {
                    std::fs::read_to_string(f.path())
                        .is_ok_and(|t| t.contains("overriddenBy") || t.contains("overriddenFrom"))
                });
            assert!(
                !overridden,
                "{platform}: override markers must not be written"
            );
        }
    }
}
