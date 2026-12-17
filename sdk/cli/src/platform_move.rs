// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `design-data platform promote` and `design-data platform demote` (`spec/artifact-moves.md`).
//!
//! The planner is `design_data_core::move_plan`; this module loads what it reads, checks the
//! proposal, and writes the plan into the **source** files: one record moves, every other
//! record of a file keeps its text. `platform apply` is not used as a writer (it serializes a
//! whole applied graph); only its loaders are.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use design_data_core::data_source::{self, CliPathOverrides, PlatformManifestEntry};
use design_data_core::graph::TokenGraph;
use design_data_core::manifest;
use design_data_core::move_plan::{
    plan_move, plan_platform_move, Direction, Edit, Finding, Kind, MoveInput, MovePlan,
    PlatformDoc, PlatformMoveInput, Records, Severity,
};
use miette::{IntoDiagnostic, WrapErr};
use serde_json::{json, Value};

use crate::platform_apply::resolve_path;
use crate::{resolve_data_source, with_relationships_for_theme, ExitCode};

/// What the user asked for.
pub struct MoveArgs {
    pub direction: Direction,
    pub platform: String,
    pub entry: String,
    pub proposal: PathBuf,
    pub version: String,
    pub date: Option<String>,
    pub to_file: Option<String>,
    pub dry_run: bool,
    pub json: bool,
}

/// A platform of this checkout, or one whose manifest lives elsewhere.
struct PlatformCtx {
    doc: PlatformDoc,
    /// The directory of a local manifest.
    dir: Option<PathBuf>,
    ext_dir: Option<PathBuf>,
    resolved: Option<data_source::ResolvedData>,
}

fn read_json(path: &Path) -> miette::Result<Value> {
    let text = std::fs::read_to_string(path)
        .into_diagnostic()
        .wrap_err_with(|| format!("failed to read {}", path.display()))?;
    serde_json::from_str(&text)
        .into_diagnostic()
        .wrap_err_with(|| format!("failed to parse {}", path.display()))
}

fn rel_name(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

fn json_files(dir: &Path, suffix: &str) -> miette::Result<Vec<PathBuf>> {
    if !dir.is_dir() {
        return Ok(vec![]);
    }
    let mut files: Vec<PathBuf> = design_data_core::discovery::discover_json_files(dir)
        .into_diagnostic()?
        .into_iter()
        .filter(|p| p.to_string_lossy().ends_with(suffix))
        .collect();
    files.sort();
    Ok(files)
}

fn records_of(dir: &Path, suffix: &str) -> miette::Result<Vec<Records>> {
    let mut out = Vec::new();
    for f in json_files(dir, suffix)? {
        let records = match read_json(&f)? {
            Value::Array(a) => a,
            v @ Value::Object(_) => vec![v],
            _ => continue,
        };
        out.push(Records {
            file: rel_name(dir, &f),
            records,
        });
    }
    Ok(out)
}

/// Names (or ids, or uuids) of the records in a directory of one-record JSON files.
fn names_in(dir: &Path) -> Vec<String> {
    let mut out = Vec::new();
    for f in json_files(dir, ".json").unwrap_or_default() {
        let Ok(v) = read_json(&f) else { continue };
        let items = match v {
            Value::Array(a) => a,
            v => vec![v],
        };
        for item in items {
            for key in ["name", "uuid"] {
                if let Some(s) = item.get(key).and_then(Value::as_str) {
                    out.push(s.to_string());
                }
            }
            if let Some(values) = item.get("values").and_then(Value::as_array) {
                out.extend(
                    values
                        .iter()
                        .filter_map(|t| t.get("id").and_then(Value::as_str).map(str::to_string)),
                );
            }
        }
    }
    out
}

fn load_platform(id: &str, entry: &PlatformManifestEntry) -> miette::Result<PlatformCtx> {
    let local = matches!(entry, PlatformManifestEntry::Path(_));
    if !local {
        return Ok(PlatformCtx {
            doc: PlatformDoc {
                id: id.to_string(),
                local: false,
                manifest: json!({}),
                tokens: vec![],
                relationships: vec![],
                ships: None,
            },
            dir: None,
            ext_dir: None,
            resolved: None,
        });
    }
    let resolved = resolve_data_source(CliPathOverrides {
        platform_id: Some(id.to_string()),
        ..Default::default()
    })?;
    let manifest_path = resolved.platform_manifest.clone().ok_or_else(|| {
        miette::miette!(
            "no platform manifest is configured for `{id}` (register it under `[platforms]`)"
        )
    })?;
    let merged = manifest::load_configured_manifest(&resolved)
        .into_diagnostic()
        .wrap_err_with(|| format!("failed to load the `{id}` platform manifest"))?
        .unwrap_or_else(|| json!({}));
    let dir = manifest_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();
    let ext_name = read_json(&manifest_path)?
        .get("extensionsDir")
        .and_then(Value::as_str)
        .unwrap_or("extensions")
        .to_string();
    let ext_dir = dir.join(ext_name);
    Ok(PlatformCtx {
        doc: PlatformDoc {
            id: id.to_string(),
            local: true,
            manifest: merged,
            tokens: records_of(&ext_dir.join("tokens"), ".tokens.json")?,
            relationships: records_of(&ext_dir.join("relationships"), ".json")?,
            ships: None,
        },
        dir: Some(dir),
        ext_dir: Some(ext_dir),
        resolved: Some(resolved),
    })
}

fn applied_graph(resolved: &data_source::ResolvedData) -> miette::Result<TokenGraph> {
    let graph = TokenGraph::open_cached_with_catalogs(
        &resolved.tokens_root,
        resolved.mode_sets.as_deref(),
        resolved.components.as_deref(),
    )
    .into_diagnostic()?;
    let mut graph = with_relationships_for_theme(graph, resolved)?;
    manifest::apply_configured(&mut graph, resolved)
        .into_diagnostic()
        .wrap_err("failed to apply a platform manifest")?;
    Ok(graph)
}

fn holds(graph: &TokenGraph, kind: Kind, uuid: &str) -> bool {
    match kind {
        Kind::Token => graph
            .tokens
            .values()
            .any(|t| t.uuid.as_deref() == Some(uuid)),
        Kind::Relationship => graph
            .relationships
            .iter()
            .any(|r| r.uuid.as_deref() == Some(uuid)),
    }
}

/// The proposal must be a file under `docs/proposals/` of the project: that is the value
/// recorded as `lifecycle.moves[].proposal`.
fn check_proposal(root: &Path, proposal: &Path) -> miette::Result<String> {
    let dir = resolve_path(&root.join("docs/proposals"));
    let file = resolve_path(proposal);
    if !file.is_file() || !file.starts_with(&dir) || file == dir {
        return Err(miette::miette!(
            "--proposal must be an existing file under {} (got {}): a move records its \
             proposal, and refuses without one",
            root.join("docs/proposals").display(),
            proposal.display()
        ));
    }
    Ok(rel_name(&resolve_path(root), &file))
}

/// Refuse a move whose platform directory is, contains or sits inside a foundation directory:
/// the writer replaces records in both, so they must be separate trees.
fn refuse_overlap(foundation: &[PathBuf], platforms: &[(String, PathBuf)]) -> miette::Result<()> {
    for (id, pdir) in platforms {
        let p = resolve_path(pdir);
        for f in foundation {
            let f = resolve_path(f);
            if p.starts_with(&f) || f.starts_with(&p) {
                return Err(miette::miette!(
                    "unsafe move: the `{id}` manifest directory {} overlaps the foundation \
                     directory {}",
                    p.display(),
                    f.display()
                ));
            }
        }
    }
    Ok(())
}

/// A name, uuid or term id that is a kind this slice does not move.
fn other_kind(
    entry: &str,
    resolved: &data_source::ResolvedData,
    ext_dir: Option<&Path>,
) -> Option<&'static str> {
    let root = resolved.tokens_root.parent();
    let mut places: Vec<(&'static str, Vec<PathBuf>)> = vec![
        (
            "component",
            [
                resolved.components.clone(),
                ext_dir.map(|d| d.join("components")),
            ]
            .into_iter()
            .flatten()
            .collect(),
        ),
        (
            "mode set",
            [
                resolved.mode_sets.clone(),
                ext_dir.map(|d| d.join("mode-sets")),
            ]
            .into_iter()
            .flatten()
            .collect(),
        ),
        (
            "field",
            [resolved.fields.clone(), ext_dir.map(|d| d.join("fields"))]
                .into_iter()
                .flatten()
                .collect(),
        ),
        (
            "registry term",
            [
                root.map(|r| r.join("registry")),
                ext_dir.map(|d| d.join("registry")),
            ]
            .into_iter()
            .flatten()
            .collect(),
        ),
    ];
    // Registry terms live one directory deeper in an extensions tree: `registry/<name>.json`.
    places.retain(|(_, dirs)| !dirs.is_empty());
    for (label, dirs) in places {
        if dirs.iter().any(|d| names_in(d).iter().any(|n| n == entry)) {
            return Some(label);
        }
    }
    None
}

/// What `platform move` was asked for.
pub struct PlatformMoveArgs {
    pub from: String,
    pub to: String,
    pub entry: String,
    pub proposal: PathBuf,
    pub version: Option<String>,
    pub date: Option<String>,
    pub dry_run: bool,
    pub json: bool,
}

/// Refuse two manifests whose directories (the manifest's own and its extensions tree) are, contain
/// or sit inside each other once symlinks are resolved: the move adds to one and removes from the
/// other.
fn refuse_manifest_overlap(a: &PlatformCtx, b: &PlatformCtx) -> miette::Result<()> {
    let tree = |c: &PlatformCtx| -> Vec<PathBuf> {
        [c.dir.clone(), c.ext_dir.clone()]
            .into_iter()
            .flatten()
            .map(|d| resolve_path(&d))
            .collect()
    };
    for x in tree(a) {
        for y in tree(b) {
            if x.starts_with(&y) || y.starts_with(&x) {
                return Err(miette::miette!(
                    "unsafe move: the `{}` manifest tree {} and the `{}` manifest tree {} overlap \
                     (a move between them would add to and remove from the same files)",
                    a.doc.id,
                    x.display(),
                    b.doc.id,
                    y.display()
                ));
            }
        }
    }
    Ok(())
}

pub fn run_platform_move(args: PlatformMoveArgs) -> miette::Result<ExitCode> {
    for id in [&args.from, &args.to] {
        if id.eq_ignore_ascii_case("foundation") {
            return Err(miette::miette!(
                "the foundation is not a platform: use `platform promote <platform>` to move a \
                 record into the foundation and `platform demote <platform>` to move one out of \
                 it. `platform move` goes from one platform manifest to another"
            ));
        }
    }
    let (root, config) = crate::project_config()?
        .ok_or_else(|| miette::miette!("no `.design-data.toml` found: run from a project"))?;
    let proposal = check_proposal(&root, &args.proposal)?;
    if args.from == args.to {
        return Err(miette::miette!(
            "`{}` is both ends of the move: a move needs two different platforms",
            args.from
        ));
    }
    let platforms = config.platforms.unwrap_or_default();
    for (role, id) in [("source", &args.from), ("target", &args.to)] {
        let Some(entry) = platforms.get(id) else {
            return Err(miette::miette!(
                "the {role} platform `{id}` is not configured under `[platforms]`"
            ));
        };
        if !matches!(entry, PlatformManifestEntry::Path(_)) {
            return Err(miette::miette!(
                "the {role} platform `{id}` keeps its manifest in another repository: a move edits \
                 source files, so both ends need a local manifest (a copy stays until that \
                 repo's pin bump)"
            ));
        }
    }
    let mut ids: Vec<&String> = platforms.keys().collect();
    ids.sort();
    let mut ctxs = Vec::new();
    for id in ids {
        ctxs.push(load_platform(id, &platforms[id])?);
    }
    let get = |id: &str| ctxs.iter().find(|c| c.doc.id == id).expect("loaded above");
    let (src, dst) = (get(&args.from), get(&args.to));
    let resolved = dst.resolved.as_ref().expect("a local platform is resolved");

    let mut foundation_dirs = vec![resolved.tokens_root.clone()];
    foundation_dirs.extend(resolved.relationships.clone());
    let dirs: Vec<(String, PathBuf)> = [src, dst]
        .iter()
        .filter_map(|c| c.dir.clone().map(|d| (c.doc.id.clone(), d)))
        .collect();
    refuse_overlap(&foundation_dirs, &dirs)?;
    refuse_manifest_overlap(src, dst)?;

    let foundation_tokens = records_of(&resolved.tokens_root, ".tokens.json")?;
    let rel_dir = resolved.relationships.clone().or_else(|| {
        resolved
            .tokens_root
            .parent()
            .map(|p| p.join("relationships"))
            .filter(|d| d.is_dir())
    });
    let foundation_relationships = match &rel_dir {
        Some(d) => records_of(d, ".json")?,
        None => vec![],
    };
    let has = |files: &[Records]| {
        files.iter().any(|f| {
            f.records
                .iter()
                .any(|r| r["uuid"].as_str() == Some(&args.entry))
        })
    };
    let kind = if has(&src.doc.tokens) || has(&dst.doc.tokens) || has(&foundation_tokens) {
        Kind::Token
    } else if has(&src.doc.relationships)
        || has(&dst.doc.relationships)
        || has(&foundation_relationships)
    {
        Kind::Relationship
    } else if let Some(other) = other_kind(&args.entry, resolved, src.ext_dir.as_deref()) {
        return Err(miette::miette!(
            "`{}` is a {other}: this command moves tokens and relationships only (components, \
             mode sets, fields and registry terms are not moved yet)",
            args.entry
        ));
    } else {
        return Err(miette::miette!(
            "`{}` is not a token or relationship uuid in the `{}` or `{}` manifest",
            args.entry,
            args.from,
            args.to
        ));
    };
    let version = match &args.version {
        Some(v) => v.clone(),
        None => dst
            .doc
            .manifest
            .get("foundationVersion")
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| {
                miette::miette!(
                    "pass --version: the `{}` manifest has no `foundationVersion` to record",
                    args.to
                )
            })?,
    };

    let mut components: HashSet<String> = match &resolved.components {
        Some(dir) => json_files(dir, ".json")?
            .iter()
            .filter_map(|f| read_json(f).ok())
            .filter_map(|v| v["name"].as_str().map(str::to_string))
            .collect(),
        None => HashSet::new(),
    };
    if let Some(ext) = &dst.ext_dir {
        for f in json_files(&ext.join("components"), ".json")? {
            if let Some(n) = read_json(&f)
                .ok()
                .and_then(|v| v["name"].as_str().map(str::to_string))
            {
                components.insert(n);
            }
        }
    }
    // The `$ref` of the record, checked against what the target resolves.
    let held = match kind {
        Kind::Token => &src.doc.tokens,
        Kind::Relationship => &src.doc.relationships,
    };
    let target_ref = held
        .iter()
        .flat_map(|f| f.records.iter())
        .find(|r| r["uuid"].as_str() == Some(&args.entry))
        .and_then(|r| r["$ref"].as_str())
        .map(str::to_string);
    let target_holds_ref = match target_ref {
        Some(t) => {
            let graph = applied_graph(resolved)?;
            Some(holds(&graph, Kind::Token, &t) || holds(&graph, Kind::Relationship, &t))
        }
        None => None,
    };

    let input = PlatformMoveInput {
        kind,
        from: args.from.clone(),
        to: args.to.clone(),
        uuid: args.entry.clone(),
        proposal,
        version,
        date: args.date.clone(),
        foundation_tokens,
        foundation_relationships,
        components,
        target_holds_ref,
        platforms: ctxs.iter().map(|c| c.doc.clone()).collect(),
    };
    let mut plan = plan_platform_move(&input).map_err(|e| miette::miette!("{e}"))?;
    check_platform_records(&mut plan, resolved)?;
    finish(
        plan,
        args.dry_run,
        args.json,
        &resolved.tokens_root,
        rel_dir.as_deref(),
        &ctxs,
    )
}

pub fn run(args: MoveArgs) -> miette::Result<ExitCode> {
    let (root, config) = crate::project_config()?
        .ok_or_else(|| miette::miette!("no `.design-data.toml` found: run from a project"))?;
    let proposal = check_proposal(&root, &args.proposal)?;
    if args.version.trim().is_empty() {
        return Err(miette::miette!(
            "--version must name the foundation version that contains the move"
        ));
    }
    let platforms = config.platforms.unwrap_or_default();
    let Some(entry) = platforms.get(&args.platform) else {
        return Err(miette::miette!(
            "platform `{}` is not configured under `[platforms]`",
            args.platform
        ));
    };
    if !matches!(entry, PlatformManifestEntry::Path(_)) {
        return Err(miette::miette!(
            "platform `{}` keeps its manifest in another repository: a move edits source files, \
             so it needs a local manifest (copy stays until that repo's pin bump)",
            args.platform
        ));
    }

    let mut ids: Vec<&String> = platforms.keys().collect();
    ids.sort();
    let mut ctxs = Vec::new();
    for id in ids {
        ctxs.push(load_platform(id, &platforms[id])?);
    }
    let mover = ctxs
        .iter()
        .find(|c| c.doc.id == args.platform)
        .expect("the platform was just loaded");
    let resolved = mover
        .resolved
        .as_ref()
        .expect("a local platform is resolved");

    // The foundation and the platform directories must be separate trees.
    let mut foundation_dirs = vec![resolved.tokens_root.clone()];
    foundation_dirs.extend(resolved.relationships.clone());
    let dirs: Vec<(String, PathBuf)> = ctxs
        .iter()
        .filter_map(|c| c.dir.clone().map(|d| (c.doc.id.clone(), d)))
        .collect();
    refuse_overlap(&foundation_dirs, &dirs)?;

    let foundation_tokens = records_of(&resolved.tokens_root, ".tokens.json")?;
    let rel_dir = resolved.relationships.clone().or_else(|| {
        resolved
            .tokens_root
            .parent()
            .map(|p| p.join("relationships"))
            .filter(|d| d.is_dir())
    });
    let foundation_relationships = match &rel_dir {
        Some(d) => records_of(d, ".json")?,
        None => vec![],
    };

    // Which kind is the entry?
    let has = |files: &[Records]| {
        files.iter().any(|f| {
            f.records
                .iter()
                .any(|r| r["uuid"].as_str() == Some(&args.entry))
        })
    };
    let kind = if has(&foundation_tokens) || has(&mover.doc.tokens) {
        Kind::Token
    } else if has(&foundation_relationships) || has(&mover.doc.relationships) {
        Kind::Relationship
    } else if let Some(other) = other_kind(&args.entry, resolved, mover.ext_dir.as_deref()) {
        return Err(miette::miette!(
            "`{}` is a {other}: this command moves tokens and relationships only (components, \
             mode sets, fields and registry terms are not moved yet)",
            args.entry
        ));
    } else {
        return Err(miette::miette!(
            "`{}` is not a token or relationship uuid in the foundation or in the `{}` manifest",
            args.entry,
            args.platform
        ));
    };

    let foundation_components: HashSet<String> = match &resolved.components {
        Some(dir) => json_files(dir, ".json")?
            .iter()
            .filter_map(|f| read_json(f).ok())
            .filter_map(|v| v["name"].as_str().map(str::to_string))
            .collect(),
        None => HashSet::new(),
    };

    // Whether each platform ships the record today, when the foundation holds it.
    let in_foundation = match kind {
        Kind::Token => has(&foundation_tokens),
        Kind::Relationship => has(&foundation_relationships),
    };
    let mut docs = Vec::new();
    let mut platform_holds_ref = None;
    for c in &ctxs {
        let mut d = c.doc.clone();
        if in_foundation {
            if let Some(r) = &c.resolved {
                let graph = applied_graph(r)?;
                d.ships = Some(holds(&graph, kind, &args.entry));
                if args.direction == Direction::Demote && c.doc.id == args.platform {
                    let files = match kind {
                        Kind::Token => &foundation_tokens,
                        Kind::Relationship => &foundation_relationships,
                    };
                    let target = files
                        .iter()
                        .flat_map(|f| f.records.iter())
                        .find(|r| r["uuid"].as_str() == Some(&args.entry))
                        .and_then(|r| r["$ref"].as_str());
                    platform_holds_ref = target.map(|t| {
                        holds(&graph, Kind::Token, t) || holds(&graph, Kind::Relationship, t)
                    });
                }
            }
        }
        docs.push(d);
    }

    let input = MoveInput {
        direction: args.direction,
        kind,
        platform: args.platform.clone(),
        uuid: args.entry.clone(),
        proposal,
        version: args.version.clone(),
        date: args.date.clone(),
        to_file: args.to_file.clone(),
        foundation_tokens,
        foundation_relationships,
        foundation_components,
        platform_holds_ref,
        platforms: docs,
    };
    let mut plan = plan_move(&input).map_err(|e| miette::miette!("{e}"))?;
    check_platform_records(&mut plan, resolved)?;
    finish(
        plan,
        args.dry_run,
        args.json,
        &resolved.tokens_root,
        rel_dir.as_deref(),
        &ctxs,
    )
}

/// Report the plan and, unless it blocks or is a dry run, write it.
fn finish(
    plan: MovePlan,
    dry_run: bool,
    json: bool,
    tokens_root: &Path,
    rel_dir: Option<&Path>,
    ctxs: &[PlatformCtx],
) -> miette::Result<ExitCode> {
    if json {
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({"dryRun": dry_run, "plan": plan}))
                .into_diagnostic()?
        );
    } else {
        print!("{}", render_report(&plan, dry_run));
    }
    if plan.report.blocking() {
        eprintln!(
            "design-data: the move is blocked: {}",
            blocking_summary(&plan)
        );
        return Ok(ExitCode::from(1));
    }
    if dry_run {
        return Ok(ExitCode::SUCCESS);
    }

    let outputs = build_outputs(&plan, tokens_root, rel_dir, ctxs)?;
    for (path, text) in outputs
        .adds
        .iter()
        .map(|(p, t)| (p, Some(t)))
        .chain(outputs.rest.iter().map(|(p, t)| (p, t.as_ref())))
    {
        if let Some(text) = text {
            serde_json::from_str::<Value>(text)
                .into_diagnostic()
                .wrap_err_with(|| {
                    format!("refusing to write invalid JSON to {}", path.display())
                })?;
        }
    }
    apply_outputs(outputs, json)?;
    if !json {
        println!(
            "done. Run `moon run design-data:validate`, `platform doctor <id>` for each platform \
             and the legacy-output check, then add a changeset."
        );
    }
    Ok(ExitCode::SUCCESS)
}

/// A record written into a manifest must pass the schema the manifest loader checks it against
/// (`cascade-file.schema.json` for a token, `relationship.schema.json` for a relationship), or the
/// manifest would stop loading: a violation blocks the move.
fn check_platform_records(
    plan: &mut MovePlan,
    resolved: &data_source::ResolvedData,
) -> miette::Result<()> {
    let Some(schema_dir) = manifest::locate_manifest_schema(&resolved.schemas_root)
        .and_then(|p| p.parent().map(Path::to_path_buf))
    else {
        return Ok(());
    };
    let mut found = Vec::new();
    for edit in &plan.edits {
        let Edit::AddPlatformRecord { kind, record, .. } = edit else {
            continue;
        };
        let mut rec = record.clone();
        if let Some(o) = rec.as_object_mut() {
            for k in ["reason", "basis", "op"] {
                o.shift_remove(k);
            }
        }
        let schema = match kind {
            Kind::Token => "cascade-file.schema.json",
            Kind::Relationship => "relationship.schema.json",
        };
        let errors = design_data_core::schema::SchemaRegistry::validate_value_against_schema_file(
            &json!([rec]),
            &schema_dir.join(schema),
        )
        .into_diagnostic()?;
        if !errors.is_empty() {
            found.push(Finding {
                platform: None,
                severity: Severity::Blocking,
                message: format!(
                    "the record would not pass {schema} in the manifest: {}",
                    errors.join("; ")
                ),
            });
        }
    }
    plan.report.conflicts.extend(found);
    Ok(())
}

fn blocking_summary(plan: &MovePlan) -> String {
    plan.report
        .dangling
        .iter()
        .chain(&plan.report.conflicts)
        .chain(&plan.report.affected)
        .chain(&plan.report.excluded)
        .filter(|f| f.severity == Severity::Blocking)
        .map(|f| f.message.clone())
        .collect::<Vec<_>>()
        .join("; ")
}

fn render_report(plan: &MovePlan, dry_run: bool) -> String {
    let r = &plan.report;
    let mut out = format!(
        "platform {} ({}{}): {} {} `{}`, proposal {}, version {}\n",
        match r.direction {
            Direction::Promote => "promote",
            Direction::Demote => "demote",
            Direction::Move => "move",
        },
        match r.kind {
            Kind::Token => "token",
            Kind::Relationship => "relationship",
        },
        if dry_run {
            ", dry run: nothing written"
        } else {
            ""
        },
        r.uuid,
        match r.direction {
            Direction::Promote => "promoted from",
            Direction::Demote => "demoted to",
            Direction::Move => "moved from",
        },
        match &r.to_platform {
            Some(to) => format!("{}` to `{to}", r.platform),
            None => r.platform.clone(),
        },
        r.proposal,
        r.version
    );
    for s in &r.summary {
        out.push_str(&format!("  - {s}\n"));
    }
    let section = |out: &mut String, title: &str, items: &[Finding]| {
        if items.is_empty() {
            return;
        }
        out.push_str(&format!("{title}:\n"));
        for f in items {
            let sev = match f.severity {
                Severity::Info => "info",
                Severity::Blocking => "BLOCKING",
            };
            let who = f
                .platform
                .as_deref()
                .map_or(String::new(), |p| format!("{p}: "));
            out.push_str(&format!("  [{sev}] {who}{}\n", f.message));
        }
    };
    section(&mut out, "Affected platforms", &r.affected);
    section(&mut out, "Excluded or narrowed", &r.excluded);
    section(&mut out, "Same-uuid conflicts (MANIFEST-009)", &r.conflicts);
    section(&mut out, "Dangling references", &r.dangling);
    if !r.generated_basis.is_empty() {
        out.push_str("Generated `basis` override entries (other platforms keep the old value):\n");
        for g in &r.generated_basis {
            out.push_str(&format!(
                "  {}{}: {}\n",
                g.platform,
                if g.local { "" } else { " (add by hand)" },
                g.entry
            ));
        }
    }
    out
}

// ---------------------------------------------------------------------------------------------
// Writing: text surgery on a top-level JSON array, so one record changes and the rest of a file
// keeps its bytes.
// ---------------------------------------------------------------------------------------------

/// A JSON document with one array that is edited in place: `before` + array + `after`.
struct ArrayDoc {
    before: String,
    elems: Vec<String>,
    after: String,
    /// Indent of the array's own line.
    indent: usize,
    dirty: bool,
}

fn skip_ws(b: &[u8], mut i: usize) -> usize {
    while i < b.len() && b[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn value_end(b: &[u8], start: usize) -> Result<usize, String> {
    let mut i = start;
    match b.get(i) {
        Some(b'"') => {
            i += 1;
            while i < b.len() {
                match b[i] {
                    b'\\' => i += 2,
                    b'"' => return Ok(i + 1),
                    _ => i += 1,
                }
            }
            Err("unterminated string".into())
        }
        Some(b'{' | b'[') => {
            let mut depth = 0usize;
            while i < b.len() {
                match b[i] {
                    b'"' => i = value_end(b, i)?,
                    b'{' | b'[' => {
                        depth += 1;
                        i += 1;
                    }
                    b'}' | b']' => {
                        depth -= 1;
                        i += 1;
                        if depth == 0 {
                            return Ok(i);
                        }
                    }
                    _ => i += 1,
                }
            }
            Err("unterminated value".into())
        }
        Some(_) => {
            while i < b.len() && !matches!(b[i], b',' | b']' | b'}') && !b[i].is_ascii_whitespace()
            {
                i += 1;
            }
            Ok(i)
        }
        None => Err("unexpected end".into()),
    }
}

fn parse_array_at(text: &str, open: usize, indent: usize) -> Result<ArrayDoc, String> {
    let b = text.as_bytes();
    let mut elems = Vec::new();
    let mut i = skip_ws(b, open + 1);
    let close;
    loop {
        if b.get(i) == Some(&b']') {
            close = i;
            break;
        }
        let end = value_end(b, i)?;
        elems.push(text[i..end].to_string());
        i = skip_ws(b, end);
        match b.get(i) {
            Some(b',') => i = skip_ws(b, i + 1),
            Some(b']') => {
                close = i;
                break;
            }
            _ => return Err("expected `,` or `]`".into()),
        }
    }
    Ok(ArrayDoc {
        before: text[..open].to_string(),
        elems,
        after: text[close + 1..].to_string(),
        indent,
        dirty: false,
    })
}

/// The byte index where the top-level member `key` of a JSON object starts its value.
fn member_value_start(text: &str, key: &str) -> Result<Option<usize>, String> {
    let b = text.as_bytes();
    let mut i = skip_ws(b, 0);
    if b.get(i) != Some(&b'{') {
        return Err("not an object".into());
    }
    i = skip_ws(b, i + 1);
    while b.get(i) == Some(&b'"') {
        let kend = value_end(b, i)?;
        let name: String = serde_json::from_str(&text[i..kend]).map_err(|e| e.to_string())?;
        i = skip_ws(b, kend);
        if b.get(i) != Some(&b':') {
            return Err("expected `:`".into());
        }
        i = skip_ws(b, i + 1);
        if name == key {
            return Ok(Some(i));
        }
        i = skip_ws(b, value_end(b, i)?);
        if b.get(i) == Some(&b',') {
            i = skip_ws(b, i + 1);
        }
    }
    Ok(None)
}

impl ArrayDoc {
    fn empty() -> Self {
        ArrayDoc {
            before: String::new(),
            elems: vec![],
            after: "\n".into(),
            indent: 0,
            dirty: false,
        }
    }

    /// A record file: a top-level array, or one object (read as an array of one).
    fn record_file(text: &str) -> Result<Self, String> {
        let b = text.as_bytes();
        let i = skip_ws(b, 0);
        match b.get(i) {
            Some(b'[') => parse_array_at(text, i, 0),
            Some(b'{') => {
                let end = value_end(b, i)?;
                Ok(ArrayDoc {
                    before: String::new(),
                    elems: vec![text[i..end].to_string()],
                    after: "\n".into(),
                    indent: 0,
                    dirty: true,
                })
            }
            _ => Err("not an array or object".into()),
        }
    }

    /// `manifest.json`'s `overrides` array; the member is added when it is absent.
    fn overrides_of(text: &str) -> Result<Self, String> {
        if let Some(start) = member_value_start(text, "overrides")? {
            return parse_array_at(text, start, 2);
        }
        let body = text.trim_end();
        let body = body
            .strip_suffix('}')
            .ok_or_else(|| "manifest.json is not an object".to_string())?
            .trim_end();
        let comma = if body.ends_with('{') { "" } else { "," };
        let doc = format!("{body}{comma}\n  \"overrides\": []\n}}\n");
        let start = member_value_start(&doc, "overrides")?.ok_or("overrides member")?;
        let mut d = parse_array_at(&doc, start, 2)?;
        d.dirty = true;
        Ok(d)
    }

    fn render(&self) -> String {
        let mut out = self.before.clone();
        if self.elems.is_empty() {
            out.push_str("[]");
        } else {
            let pad = " ".repeat(self.indent + 2);
            out.push_str("[\n");
            let items: Vec<String> = self.elems.iter().map(|e| format!("{pad}{e}")).collect();
            out.push_str(&items.join(",\n"));
            out.push('\n');
            out.push_str(&" ".repeat(self.indent));
            out.push(']');
        }
        out.push_str(&self.after);
        out
    }

    fn index_of(&self, uuid: &str, key: &str) -> Option<usize> {
        self.elems.iter().position(|e| {
            serde_json::from_str::<Value>(e)
                .ok()
                .is_some_and(|v| v.get(key).and_then(Value::as_str) == Some(uuid))
        })
    }

    fn push(&mut self, v: &Value) {
        self.elems.push(fmt_value(v, self.indent + 2));
        self.dirty = true;
    }
}

/// Prettier-like JSON: objects expanded one member per line, arrays of scalars on one line when
/// they fit in 80 columns.
fn fmt_value(v: &Value, indent: usize) -> String {
    match v {
        Value::Object(o) if !o.is_empty() => {
            let pad = " ".repeat(indent + 2);
            let members: Vec<String> = o
                .iter()
                .map(|(k, v)| {
                    format!(
                        "{pad}{}: {}",
                        Value::String(k.clone()),
                        fmt_value(v, indent + 2)
                    )
                })
                .collect();
            format!("{{\n{}\n{}}}", members.join(",\n"), " ".repeat(indent))
        }
        Value::Array(a) if !a.is_empty() => {
            let scalars = a.iter().all(|x| !x.is_object() && !x.is_array());
            if scalars {
                let inline = format!(
                    "[{}]",
                    a.iter()
                        .map(Value::to_string)
                        .collect::<Vec<_>>()
                        .join(", ")
                );
                if indent + inline.len() <= 80 {
                    return inline;
                }
            }
            let pad = " ".repeat(indent + 2);
            let items: Vec<String> = a
                .iter()
                .map(|x| format!("{pad}{}", fmt_value(x, indent + 2)))
                .collect();
            format!("[\n{}\n{}]", items.join(",\n"), " ".repeat(indent))
        }
        other => other.to_string(),
    }
}

struct Files {
    docs: BTreeMap<PathBuf, ArrayDoc>,
    /// Record files (deleted when they end up empty), not manifests.
    records: HashSet<PathBuf>,
}

impl Files {
    fn record_file(&mut self, path: &Path) -> miette::Result<&mut ArrayDoc> {
        if !self.docs.contains_key(path) {
            let doc = if path.exists() {
                let text = std::fs::read_to_string(path).into_diagnostic()?;
                ArrayDoc::record_file(&text)
                    .map_err(|e| miette::miette!("{}: {e}", path.display()))?
            } else {
                ArrayDoc::empty()
            };
            self.docs.insert(path.to_path_buf(), doc);
            self.records.insert(path.to_path_buf());
        }
        Ok(self.docs.get_mut(path).expect("just inserted"))
    }

    fn overrides(&mut self, path: &Path) -> miette::Result<&mut ArrayDoc> {
        if !self.docs.contains_key(path) {
            let text = std::fs::read_to_string(path).into_diagnostic()?;
            let doc = ArrayDoc::overrides_of(&text)
                .map_err(|e| miette::miette!("{}: {e}", path.display()))?;
            self.docs.insert(path.to_path_buf(), doc);
        }
        Ok(self.docs.get_mut(path).expect("just inserted"))
    }
}

/// Every file the plan changes, with its new text (`None`: delete it).
fn build_outputs(
    plan: &MovePlan,
    tokens_root: &Path,
    rel_dir: Option<&Path>,
    ctxs: &[PlatformCtx],
) -> miette::Result<Outputs> {
    let ctx = |id: &str| {
        ctxs.iter()
            .find(|c| c.doc.id == id)
            .ok_or_else(|| miette::miette!("platform `{id}` is not loaded"))
    };
    let foundation_root = |kind: Kind| -> miette::Result<PathBuf> {
        match kind {
            Kind::Token => Ok(tokens_root.to_path_buf()),
            Kind::Relationship => rel_dir
                .map(Path::to_path_buf)
                .ok_or_else(|| miette::miette!("the foundation has no relationships directory")),
        }
    };
    let ext_sub = |kind: Kind| match kind {
        Kind::Token => "tokens",
        Kind::Relationship => "relationships",
    };
    let mut files = Files {
        docs: BTreeMap::new(),
        records: HashSet::new(),
    };
    // Files that gain or keep data (adds, replaced records) and files that lose records.
    let mut adds: HashSet<PathBuf> = HashSet::new();
    let mut removes: HashSet<PathBuf> = HashSet::new();
    for edit in &plan.edits {
        match edit {
            Edit::AddFoundationRecord { kind, file, record } => {
                let path = foundation_root(*kind)?.join(file);
                adds.insert(path.clone());
                files.record_file(&path)?.push(record);
            }
            Edit::ReplaceFoundationRecord {
                kind,
                file,
                uuid,
                record,
            } => {
                let path = foundation_root(*kind)?.join(file);
                adds.insert(path.clone());
                let doc = files.record_file(&path)?;
                let i = doc
                    .index_of(uuid, "uuid")
                    .ok_or_else(|| miette::miette!("{} holds no record {uuid}", path.display()))?;
                doc.elems[i] = fmt_value(record, doc.indent + 2);
                doc.dirty = true;
            }
            Edit::AddPlatformRecord {
                platform,
                kind,
                file,
                record,
            } => {
                let c = ctx(platform)?;
                let dir = c
                    .ext_dir
                    .clone()
                    .expect("a local platform")
                    .join(ext_sub(*kind));
                adds.insert(dir.join(file));
                files.record_file(&dir.join(file))?.push(record);
            }
            Edit::RemovePlatformRecord {
                platform,
                kind,
                uuid,
            } => {
                let c = ctx(platform)?;
                let dir = c
                    .ext_dir
                    .clone()
                    .expect("a local platform")
                    .join(ext_sub(*kind));
                let held = match kind {
                    Kind::Token => &c.doc.tokens,
                    Kind::Relationship => &c.doc.relationships,
                };
                let file = held
                    .iter()
                    .find(|f| f.records.iter().any(|r| r["uuid"].as_str() == Some(uuid)))
                    .ok_or_else(|| miette::miette!("`{platform}` holds no record {uuid}"))?;
                removes.insert(dir.join(&file.file));
                let doc = files.record_file(&dir.join(&file.file))?;
                let i = doc
                    .index_of(uuid, "uuid")
                    .ok_or_else(|| miette::miette!("{} holds no record {uuid}", file.file))?;
                doc.elems.remove(i);
                doc.dirty = true;
            }
            Edit::RemoveOverride { platform, target }
            | Edit::SetOverrideBasis {
                platform, target, ..
            } => {
                let c = ctx(platform)?;
                let path = c
                    .dir
                    .clone()
                    .expect("a local platform")
                    .join("manifest.json");
                if matches!(edit, Edit::SetOverrideBasis { .. }) {
                    adds.insert(path.clone());
                } else {
                    removes.insert(path.clone());
                }
                let doc = files.overrides(&path)?;
                let i = doc.index_of(target, "target").ok_or_else(|| {
                    miette::miette!("{} has no `overrides` entry for {target}", path.display())
                })?;
                if let Edit::SetOverrideBasis { basis, .. } = edit {
                    let mut v: Value = serde_json::from_str(&doc.elems[i]).into_diagnostic()?;
                    if let Some(o) = v.as_object_mut() {
                        o.insert("basis".into(), basis.clone());
                    }
                    doc.elems[i] = fmt_value(&v, doc.indent + 2);
                } else {
                    doc.elems.remove(i);
                }
                doc.dirty = true;
            }
            Edit::AddOverride { platform, entry } => {
                let c = ctx(platform)?;
                let path = c
                    .dir
                    .clone()
                    .expect("a local platform")
                    .join("manifest.json");
                adds.insert(path.clone());
                files.overrides(&path)?.push(entry);
            }
        }
    }
    let mut out = Outputs::default();
    for (path, doc) in &files.docs {
        if !doc.dirty {
            continue;
        }
        let deleted = doc.elems.is_empty() && files.records.contains(path);
        let text = if deleted {
            if !path.exists() {
                continue;
            }
            None
        } else {
            Some(doc.render())
        };
        // Pure adds go first; everything that removes a record (or a file) waits until every
        // add has landed, so a failure leaves each moved uuid in at least one tree.
        match text {
            Some(t) if adds.contains(path) && !removes.contains(path) => {
                out.adds.push((path.clone(), t));
            }
            text => out.rest.push((path.clone(), text)),
        }
    }
    Ok(out)
}

/// What a move writes, in the order it must be written.
#[derive(Default)]
struct Outputs {
    adds: Vec<(PathBuf, String)>,
    rest: Vec<(PathBuf, Option<String>)>,
}

/// Write `text` to a temp file next to `path`, then rename it over `path`.
fn write_atomic(path: &Path, text: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let name = path
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    let tmp = path.with_file_name(format!(".{name}.design-data-move.tmp"));
    let r = std::fs::write(&tmp, text).and_then(|()| std::fs::rename(&tmp, path));
    if r.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    r
}

/// Apply the outputs: every add first, then the removals. On a failure nothing later is
/// attempted, and the error names what was written and what was not.
fn apply_outputs(out: Outputs, quiet: bool) -> miette::Result<()> {
    let total: Vec<String> = out
        .adds
        .iter()
        .map(|(p, _)| p.display().to_string())
        .chain(out.rest.iter().map(|(p, _)| p.display().to_string()))
        .collect();
    let mut written: Vec<String> = Vec::new();
    let fail = |written: &[String], at: &Path, what: &str, e: std::io::Error| {
        let left: Vec<&String> = total.iter().filter(|p| !written.contains(p)).collect();
        miette::miette!(
            "failed to {what} {}: {e}\nwritten before the failure: {}\nnot written: {}\nevery \
             record is still in at least one tree; fix the cause and run the command again. \
             `platform move` completes a half-done move when run again; after promote or \
             demote, restore the written files (`git checkout` them) first if it reports a \
             half-done move",
            at.display(),
            if written.is_empty() {
                "nothing".to_string()
            } else {
                written.join(", ")
            },
            left.iter()
                .map(|s| s.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        )
    };
    for (path, text) in &out.adds {
        write_atomic(path, text).map_err(|e| fail(&written, path, "write", e))?;
        written.push(path.display().to_string());
        if !quiet {
            println!("wrote {}", path.display());
        }
    }
    for (path, text) in &out.rest {
        match text {
            Some(text) => write_atomic(path, text).map_err(|e| fail(&written, path, "write", e))?,
            None => std::fs::remove_file(path).map_err(|e| fail(&written, path, "delete", e))?,
        }
        written.push(path.display().to_string());
        if !quiet {
            println!(
                "{} {}",
                if text.is_some() { "wrote" } else { "deleted" },
                path.display()
            );
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_edit_changes_one_element_and_keeps_the_rest_byte_for_byte() {
        let text = "[\n  {\n    \"a\": [\"x\", \"y\"],\n    \"u\": \"1\"\n  },\n  {\n    \"u\": \"2\"\n  }\n]\n";
        let mut d = ArrayDoc::record_file(text).unwrap();
        assert_eq!(d.render(), text);
        let i = d.index_of("2", "u").unwrap();
        d.elems.remove(i);
        assert_eq!(
            d.render(),
            "[\n  {\n    \"a\": [\"x\", \"y\"],\n    \"u\": \"1\"\n  }\n]\n"
        );
    }

    #[test]
    fn a_hand_formatted_overrides_array_changes_only_inside_the_array() {
        let text = "{\n\t\"platform\":\"p\",   \"overrides\" :[ {\"target\":\"a\",\"value\":1},\n  {\"target\" : \"b\", \"value\":2} ],\n\t\"z\": 1\n}\n";
        let mut d = ArrayDoc::overrides_of(text).unwrap();
        assert_eq!(d.elems.len(), 2);
        let i = d.index_of("a", "target").unwrap();
        d.elems.remove(i);
        let out = d.render();
        assert!(
            out.starts_with("{\n\t\"platform\":\"p\",   \"overrides\" :"),
            "{out}"
        );
        assert!(out.ends_with(",\n\t\"z\": 1\n}\n"), "{out}");
        // The kept element keeps its own text.
        assert!(out.contains("{\"target\" : \"b\", \"value\":2}"), "{out}");
        serde_json::from_str::<Value>(&out).unwrap();
    }

    #[test]
    fn overrides_member_is_added_when_absent() {
        let mut d = ArrayDoc::overrides_of("{\n  \"platform\": \"p\"\n}\n").unwrap();
        d.push(&json!({"target": "t", "value": 1}));
        let text = d.render();
        let v: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["overrides"][0]["target"], "t");
        assert!(
            text.contains("\n  \"overrides\": [\n    {\n      \"target\": \"t\""),
            "{text}"
        );
    }

    #[test]
    fn strings_with_brackets_and_escapes_do_not_confuse_the_scanner() {
        let text = "[{\"u\": \"a]\\\"}\"}, {\"u\": \"b\"}]";
        let d = ArrayDoc::record_file(text).unwrap();
        assert_eq!(d.elems.len(), 2);
        assert!(d.index_of("b", "u").is_some());
    }

    #[test]
    fn short_scalar_arrays_stay_on_one_line() {
        let s = fmt_value(&json!({"state": ["default"], "o": {}}), 0);
        assert_eq!(s, "{\n  \"state\": [\"default\"],\n  \"o\": {}\n}");
    }
}
