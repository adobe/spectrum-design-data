// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Platform manifest application for the Foundation→Platform cascade.
//!
//! Reads a Layer 2 platform `manifest.json` configured in `.design-data.toml`
//! (via `[platforms.<id>]` with `default_platform`, `--platform`, or the legacy
//! top-level `manifest` key), optionally validates it against `manifest.schema.json`,
//! and applies it to a [`TokenGraph`] via
//! [`TokenGraph::apply_platform_manifest`](crate::graph::TokenGraph::apply_platform_manifest).

use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

use serde_json::{Map, Value};

use crate::data_source::{ResolvedData, SourceConfig};
use crate::discovery::discover_json_files;
use crate::graph::TokenGraph;
use crate::schema::SchemaRegistry;
use crate::CoreError;

/// Category subdirectories concatenated verbatim (sorted path order) into the
/// merged `extensions` object, keyed by directory name → manifest JSON key →
/// the object schema each entry is validated against (see
/// [`FragmentValidation::Item`]) — this is what stops an entry missing e.g.
/// "name" from silently vanishing in `apply_platform_manifest`'s own
/// `let Some(name) = ... else { continue }`, by failing loudly here instead.
/// `tokens/`, `relationships/`, and `mode-sets/` have their own handling below
/// and aren't here.
const CONCAT_CATEGORIES: &[(&str, &str, &str)] = &[
    ("components", "components", "component.schema.json"),
    ("fields", "fields", "field.schema.json"),
    ("guidelines", "guidelines", "guideline.schema.json"),
    (
        "platform-extensions",
        "platformExtensions",
        "platform-extension.json",
    ),
    (
        "implementations",
        "implementations",
        "implementation-mapping.schema.json",
    ),
];

/// Locate `packages/design-data-spec/schemas/manifest.schema.json` by walking up
/// from `schemas_root`.
pub fn locate_manifest_schema(schemas_root: &Path) -> Option<PathBuf> {
    schemas_root.ancestors().find_map(|p| {
        let candidate = p.join("packages/design-data-spec/schemas/manifest.schema.json");
        candidate.is_file().then_some(candidate)
    })
}

/// Locate `packages/design-data/registry/platform-implementations.json` by walking
/// up from `schemas_root` — the registry of known platform-manifest implementation
/// ids (see `spec/manifest.md#identity-fields`), distinct from the token-level
/// `platforms.json` device-target registry.
fn locate_platform_implementations_registry(schemas_root: &Path) -> Option<PathBuf> {
    schemas_root.ancestors().find_map(|p| {
        let candidate = p.join("packages/design-data/registry/platform-implementations.json");
        candidate.is_file().then_some(candidate)
    })
}

/// Who a configured platform manifest is: its `platform` id and a display name
/// (registry label, else `platformVersion`, else the id).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlatformIdentity {
    pub id: String,
    pub name: String,
}

/// The identity of the configured platform manifest, or `None` when no manifest is
/// configured. A manifest without a `platform` field is identified by its directory name.
pub fn platform_identity(resolved: &ResolvedData) -> Result<Option<PlatformIdentity>, CoreError> {
    let Some(path) = resolved.platform_manifest.as_ref() else {
        return Ok(None);
    };
    let manifest: Value = serde_json::from_str(&std::fs::read_to_string(path).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to read platform manifest {}: {e}",
            path.display()
        ))
    })?)
    .map_err(|e| {
        CoreError::ParseError(format!(
            "failed to parse platform manifest {}: {e}",
            path.display()
        ))
    })?;
    let id = manifest
        .get("platform")
        .and_then(Value::as_str)
        .map(str::to_string)
        .or_else(|| {
            path.parent()
                .and_then(Path::file_name)
                .map(|n| n.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| "platform".to_string());
    let label = locate_platform_implementations_registry(&resolved.schemas_root)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|r| {
            r.get("values")?
                .as_array()?
                .iter()
                .find(|v| v.get("id").and_then(Value::as_str) == Some(id.as_str()))?
                .get("label")?
                .as_str()
                .map(str::to_string)
        });
    let name = label
        .or_else(|| {
            manifest
                .get("platformVersion")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .unwrap_or_else(|| id.clone());
    Ok(Some(PlatformIdentity { id, name }))
}

/// Check a manifest's optional `platform` field against the
/// platform-implementations registry, returning an advisory message when the id
/// isn't recognized. `platform` is a SHOULD, not a MUST (`manifest.schema.json`
/// places no `enum` constraint on it) — an unrecognized id is not a schema
/// violation, just something the caller may want to surface to the platform team
/// (e.g. `validate-manifest`'s pretty output, or `platform show`).
///
/// Returns `Ok(None)` when `platform` is absent, or present and recognized.
/// Returns `Err` only for I/O/parse failures reading the registry file — a
/// missing/malformed registry does not fail the manifest.
pub fn check_platform_identity(
    manifest: &Value,
    schemas_root: &Path,
) -> Result<Option<String>, CoreError> {
    let Some(platform) = manifest.get("platform").and_then(|v| v.as_str()) else {
        return Ok(None);
    };
    let Some(registry_path) = locate_platform_implementations_registry(schemas_root) else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(&registry_path).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to read platform-implementations registry {}: {e}",
            registry_path.display()
        ))
    })?;
    let registry: Value = serde_json::from_str(&text).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to parse platform-implementations registry {}: {e}",
            registry_path.display()
        ))
    })?;
    let known = registry
        .get("values")
        .and_then(|v| v.as_array())
        .map(|values| {
            values
                .iter()
                .filter_map(|v| v.get("id").and_then(|id| id.as_str()))
                .any(|id| id == platform)
        })
        .unwrap_or(false);
    if known {
        Ok(None)
    } else {
        Ok(Some(format!(
            "manifest declares platform \"{platform}\" which is not in the \
             platform-implementations registry ({}) — this is advisory only, not a \
             validation failure",
            registry_path.display()
        )))
    }
}

/// Read a platform manifest.json's optional `formatting` block
/// (`manifest.schema.json#/properties/formatting`) as a
/// [`crate::naming::FormattingConfig`], for callers (e.g. `figma export
/// --code-syntax-manifest`) that only need per-platform token-name
/// serialization rules, not the full include/exclude/overrides cascade.
/// Returns `Ok(None)` when the manifest has no `formatting` block.
pub fn load_formatting_config(
    manifest_path: &Path,
) -> Result<Option<crate::naming::FormattingConfig>, CoreError> {
    let text = std::fs::read_to_string(manifest_path).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to read platform manifest {}: {e}",
            manifest_path.display()
        ))
    })?;
    let manifest: Value = serde_json::from_str(&text).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to parse platform manifest {}: {e}",
            manifest_path.display()
        ))
    })?;
    let Some(formatting) = manifest.get("formatting") else {
        return Ok(None);
    };
    let config = serde_json::from_value(formatting.clone()).map_err(|e| {
        CoreError::ParseError(format!(
            "platform manifest {} has an invalid `formatting` block: {e}",
            manifest_path.display()
        ))
    })?;
    Ok(Some(config))
}

/// Load the platform manifest declared in `.design-data.toml`, Layer 1 validated, with its
/// `extensions/` directory merged in under `extensions` (the document
/// [`TokenGraph::apply_platform_manifest`] expects). `None` when no manifest is configured.
pub fn load_configured_manifest(resolved: &ResolvedData) -> Result<Option<Value>, CoreError> {
    let Some(manifest_path) = resolved.platform_manifest.as_ref() else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(manifest_path).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to read platform manifest {}: {e}",
            manifest_path.display()
        ))
    })?;
    let mut manifest: serde_json::Value = serde_json::from_str(&text).map_err(|e| {
        CoreError::ParseError(format!(
            "failed to parse platform manifest {}: {e}",
            manifest_path.display()
        ))
    })?;

    let schema_path = locate_manifest_schema(&resolved.schemas_root).ok_or_else(|| {
        CoreError::ParseError(format!(
            "platform manifest {} is configured but manifest.schema.json could not be \
             located under {} — Layer 1 validation cannot run",
            manifest_path.display(),
            resolved.schemas_root.display()
        ))
    })?;
    if let Some(inline) = manifest.get("includeNames").filter(|v| v.is_object()) {
        check_include_names(
            inline,
            &format!("platform manifest {}", manifest_path.display()),
        )?;
    }
    let errors = SchemaRegistry::validate_manifest(&manifest, &schema_path)?;
    if !errors.is_empty() {
        return Err(CoreError::ParseError(format!(
            "platform manifest {} failed Layer 1 schema validation:\n  {}",
            manifest_path.display(),
            errors.join("\n  ")
        )));
    }

    if let Some(file) = manifest
        .get("includeNames")
        .and_then(Value::as_str)
        .map(str::to_string)
    {
        let rel = Path::new(&file);
        if !include_names_path_is_plain(rel) {
            return Err(CoreError::ParseError(format!(
                "manifest includeNames \"{file}\" must be a relative path inside the \
                 platform directory (no absolute, root-relative, drive-relative or \"..\" \
                 components)"
            )));
        }
        let dir = manifest_dir(manifest_path);
        let path = dir.join(rel);
        // A symlink inside the platform directory must not lead outside it; a path that
        // cannot be resolved is an error, not a pass.
        let inside = match (path.canonicalize(), dir.canonicalize()) {
            (Ok(p), Ok(d)) => Ok(p.starts_with(d)),
            (Err(e), _) | (_, Err(e)) => Err(e),
        };
        match inside {
            Ok(true) => {}
            Ok(false) => {
                return Err(CoreError::ParseError(format!(
                    "manifest includeNames \"{file}\" resolves outside the platform directory"
                )));
            }
            Err(e) => {
                return Err(CoreError::ParseError(format!(
                    "failed to resolve includeNames file {}: {e}",
                    path.display()
                )));
            }
        }
        let names: Value = serde_json::from_str(&std::fs::read_to_string(&path).map_err(|e| {
            CoreError::ParseError(format!(
                "failed to read includeNames file {}: {e}",
                path.display()
            ))
        })?)
        .map_err(|e| {
            CoreError::ParseError(format!(
                "failed to parse includeNames file {}: {e}",
                path.display()
            ))
        })?;
        check_include_names(&names, &format!("includeNames file {}", path.display()))?;
        manifest["includeNamesFile"] = Value::String(path.display().to_string());
        manifest["includeNames"] = names;
    }

    // Layer 2's `extensions/` directory (spec/manifest.md#extensions-directory) is
    // glob+merged into the same `extensions` object shape the schema used to allow
    // inline, then spliced in post-validation — the manifest.json on disk no longer
    // carries `extensions` at all under the 26.1 schema, so validation above runs
    // clean, and `apply_platform_manifest` below is none the wiser.
    // manifest.schema.json's parent dir is the spec schemas/ dir, holding every
    // category schema fragments are validated against below.
    let schema_dir = schema_path
        .parent()
        .expect("schema_path is a file path, always has a parent");
    if let Some(ext) = build_extensions_value(manifest_path, &manifest, schema_dir)? {
        manifest
            .as_object_mut()
            .expect("manifest.json root is a JSON object (enforced by Layer 1 schema)")
            .insert("extensions".to_string(), ext);
    }

    Ok(Some(manifest))
}

/// The directory a manifest sits in; `.` for a bare file name (whose `parent()` is `""`).
fn manifest_dir(manifest_path: &Path) -> &Path {
    match manifest_path.parent() {
        Some(d) if !d.as_os_str().is_empty() => d,
        _ => Path::new("."),
    }
}

#[cfg(test)]
pub(crate) fn check_include_names_for_test(names: &Value) -> Result<(), CoreError> {
    check_include_names(names, "test")
}

/// A names-file path is plain when every component is a normal name or `.`: no root, drive
/// prefix, root-relative (`\\foo`) or `..` component.
fn include_names_path_is_plain(rel: &Path) -> bool {
    rel.components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
}

/// Check the shape of an `includeNames` object: only `tokens` and `relationships`, each an
/// array of distinct non-empty strings. `what` names where it came from.
fn check_include_names(names: &Value, what: &str) -> Result<(), CoreError> {
    let bad = |why: String| Err(CoreError::ParseError(format!("{what}: includeNames {why}")));
    let Some(obj) = names.as_object() else {
        return bad(
            "must be an object with optional \"tokens\" and \"relationships\" arrays".into(),
        );
    };
    for (key, value) in obj {
        if key != "tokens" && key != "relationships" {
            return bad(format!("has unknown key \"{key}\""));
        }
        let Some(list) = value.as_array() else {
            return bad(format!("{key} must be an array of strings"));
        };
        let mut seen = std::collections::HashSet::new();
        for item in list {
            match item.as_str().filter(|s| !s.is_empty()) {
                None => return bad(format!("{key} must hold only non-empty strings")),
                Some(n) if !seen.insert(n) => {
                    return bad(format!("{key} lists \"{n}\" more than once"));
                }
                Some(_) => {}
            }
        }
    }
    Ok(())
}

/// The names the platform selects from the foundation once its manifest is applied: sorted,
/// distinct token legacy keys and relationship uuids, in the shape of `includeNames`. Tokens and
/// relationships the platform adds in `extensions/` are not names to include (they are never
/// narrowed), so only names the `foundation` graph also has are listed.
pub fn applied_names(applied: &TokenGraph, foundation: &TokenGraph) -> (Vec<String>, Vec<String>) {
    let key = |r: &crate::graph::TokenRecord| {
        r.raw
            .get("name")
            .and_then(|n| crate::naming::extract_legacy_key_in(applied.registry(), n))
    };
    let known: std::collections::HashSet<String> =
        foundation.tokens.values().filter_map(key).collect();
    let mut tokens: Vec<String> = applied
        .tokens
        .values()
        .filter_map(key)
        .filter(|k| known.contains(k))
        .collect();
    tokens.sort_unstable();
    tokens.dedup();
    let known: std::collections::HashSet<&str> = foundation
        .relationships
        .iter()
        .filter_map(|r| r.uuid.as_deref())
        .collect();
    let mut rels: Vec<String> = applied
        .relationships
        .iter()
        .filter_map(|r| r.uuid.clone())
        .filter(|u| known.contains(u.as_str()))
        .collect();
    rels.sort_unstable();
    rels.dedup();
    (tokens, rels)
}

/// Apply the Layer 2 platform manifest configured in `.design-data.toml`
/// (via `[platforms.<id>]` with `default_platform`, `--platform`, or the legacy
/// top-level `manifest` key) to `graph`, returning mode-set restrictions to feed
/// into a [`ResolutionContext`](crate::cascade::ResolutionContext).
///
/// A no-op (empty map) when no manifest is configured. When the spec's
/// `manifest.schema.json` is locatable, the manifest is first validated (Layer 1);
/// schema violations return an error.
pub fn apply_configured(
    graph: &mut TokenGraph,
    resolved: &ResolvedData,
) -> Result<HashMap<String, Vec<String>>, CoreError> {
    let Some(manifest) = load_configured_manifest(resolved)? else {
        return Ok(HashMap::new());
    };
    // Platform relationship `override`/`remove` target foundation records by uuid, so
    // the foundation set must be loaded first. Callers that already loaded it are skipped.
    if graph.relationships.is_empty() {
        if let Some(dir) = resolved.relationships.as_deref() {
            let rels = TokenGraph::load_spec_relationships(dir)?;
            *graph = std::mem::take(graph).with_relationships(rels);
        }
    }
    // The manifest file is known here and not inside `apply_platform_manifest`, so name it
    // when a relationship the manifest adds or overrides has a shape this engine refuses.
    if let Some(why) = unsupported_manifest_relationship(&manifest) {
        let file = resolved
            .platform_manifest
            .as_ref()
            .map_or_else(String::new, |p| format!(" {}", p.display()));
        return Err(CoreError::ParseError(format!(
            "platform manifest{file}: {why}"
        )));
    }
    let outcome = graph.apply_platform_manifest(&manifest)?;
    Ok(outcome.mode_set_restrictions)
}

/// The first relationship a manifest adds or overrides whose `scope.options` this engine
/// cannot read, as a message that names the entry. A `remove` entry has no scope.
fn unsupported_manifest_relationship(manifest: &Value) -> Option<String> {
    let entries = manifest
        .pointer("/extensions/relationships")
        .and_then(Value::as_array)?;
    entries.iter().enumerate().find_map(|(index, entry)| {
        let raw = match entry.get("op").and_then(Value::as_str) {
            None => Some(entry),
            Some("override") => entry.get("value"),
            _ => None,
        }?;
        crate::graph::unsupported_scope_shape(raw)
            .map(|why| format!("extensions.relationships entry {index}: {why}"))
    })
}

/// Glob+merge the Layer 2 manifest's `extensions/` directory (default name
/// `"extensions"`, overridable via the manifest's `extensionsDir` field) into the
/// merged `extensions` `Value` [`TokenGraph::apply_platform_manifest`] expects.
///
/// Returns `Ok(None)` when the directory doesn't exist (or exists but every
/// category subdirectory is missing/empty) — this is not an error; a platform
/// with no extensions simply omits the directory.
///
/// See `packages/design-data-spec/spec/manifest.md#extensions-directory` for the
/// normative discovery/merge/precedence rules this implements.
fn build_extensions_value(
    manifest_path: &Path,
    manifest: &Value,
    schema_dir: &Path,
) -> Result<Option<Value>, CoreError> {
    let dir_name = manifest
        .get("extensionsDir")
        .and_then(|v| v.as_str())
        .unwrap_or("extensions");
    if Path::new(dir_name).is_absolute()
        || Path::new(dir_name)
            .components()
            .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(CoreError::ParseError(format!(
            "manifest extensionsDir \"{dir_name}\" must be a relative path inside the \
             platform directory (no absolute paths or \"..\" components)"
        )));
    }
    let ext_root = manifest_path
        .parent()
        .map_or_else(|| PathBuf::from(dir_name), |p| p.join(dir_name));
    if !ext_root.is_dir() {
        return Ok(None);
    }

    // "tokens", "relationships", and "mode-sets" have their own handling below
    // (not in CONCAT_CATEGORIES); every other recognized subdirectory is one of
    // CONCAT_CATEGORIES's entries, so derive the allowlist from there rather
    // than duplicating the category list a second time.
    let known_subdirs: Vec<&str> = std::iter::once("tokens")
        .chain(CONCAT_CATEGORIES.iter().map(|(dir_name, _, _)| *dir_name))
        .chain(std::iter::once("relationships"))
        .chain(std::iter::once("mode-sets"))
        .chain(std::iter::once("visuals"))
        .chain(std::iter::once("deviations"))
        .chain(std::iter::once("registry"))
        .collect();
    for entry in std::fs::read_dir(&ext_root)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_dir() {
            // Tolerate stray non-directory files (.DS_Store, README.md, ...).
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !known_subdirs.contains(&name.as_ref()) {
            return Err(CoreError::ParseError(format!(
                "extensions directory {} contains an unrecognized subdirectory \"{name}\" — \
                 expected one of: {}",
                ext_root.display(),
                known_subdirs.join(", ")
            )));
        }
    }

    let mut out = Map::new();

    // tokens/ — *.tokens.json cascade-format files, concatenated in sorted path
    // order into one array (cascade token files are themselves top-level arrays,
    // which is exactly what `apply_platform_manifest` reads for `extensions.tokens`).
    let tokens_dir = ext_root.join("tokens");
    if tokens_dir.is_dir() {
        let files: Vec<PathBuf> = discover_json_files(&tokens_dir)?
            .into_iter()
            .filter(|p| p.to_string_lossy().ends_with(".tokens.json"))
            .collect();
        let tokens = load_and_concat(
            &files,
            FragmentValidation::TokenFile(&schema_dir.join("cascade-file.schema.json")),
        )?;
        if !tokens.is_empty() {
            out.insert("tokens".to_string(), Value::Array(tokens));
        }
    }

    // components/, fields/, guidelines/, platform-extensions/, implementations/ — one artifact per
    // file (though a file holding an array of several is tolerated too), all files
    // in the subdirectory concatenated in sorted path order.
    for (dir_name, key, schema_file) in CONCAT_CATEGORIES {
        let dir = ext_root.join(dir_name);
        if !dir.is_dir() {
            continue;
        }
        let schema = schema_dir.join(schema_file);
        // `components/` and `fields/` entries may say `op: replace` (MANIFEST-016).
        let validation = if *dir_name == "components" {
            FragmentValidation::ComponentItem(&schema)
        } else if *dir_name == "fields" {
            FragmentValidation::ReplaceableItem(&schema)
        } else {
            FragmentValidation::Item(&schema)
        };
        let items = load_and_concat(&discover_json_files(&dir)?, validation)?;
        if !items.is_empty() {
            out.insert((*key).to_string(), Value::Array(items));
        }
    }

    // relationships/ — plain adds (no "op") must precede override/remove ops, so
    // that an override/remove in a later-sorted file can still target an add from
    // an earlier one; `apply_platform_manifest` processes this array strictly in
    // order. Partition is stable: within each group, sorted-path order is kept.
    let rel_dir = ext_root.join("relationships");
    if rel_dir.is_dir() {
        let items = load_and_concat(
            &discover_json_files(&rel_dir)?,
            FragmentValidation::RelationshipAdds(&schema_dir.join("relationship.schema.json")),
        )?;
        if !items.is_empty() {
            let (mut adds, ops): (Vec<Value>, Vec<Value>) =
                items.into_iter().partition(|v| v.get("op").is_none());
            adds.extend(ops);
            out.insert("relationships".to_string(), Value::Array(adds));
        }
    }

    // mode-sets/ — whole-set adds (no "op", or "op": "replace") must precede addMode/removeMode/
    // setDefault/remove ops, so that an op in a later-sorted file can still
    // target an add from an earlier one; `apply_platform_manifest` processes
    // this array strictly in order. Partition is stable: within each group,
    // sorted-path order is kept.
    let mode_sets_dir = ext_root.join("mode-sets");
    if mode_sets_dir.is_dir() {
        let items = load_and_concat(
            &discover_json_files(&mode_sets_dir)?,
            FragmentValidation::ModeSetAdds(&schema_dir.join("mode-set.schema.json")),
        )?;
        if !items.is_empty() {
            let (mut adds, ops): (Vec<Value>, Vec<Value>) = items
                .into_iter()
                .partition(|v| v.get("op").is_none_or(|op| op.as_str() == Some("replace")));
            adds.extend(ops);
            out.insert("modeSets".to_string(), Value::Array(adds));
        }
    }

    // visuals/ — one recipe per file, named <component>.json. Each entry keeps its
    // fragment path so `VisualRecord.file` can point at it.
    let visuals_dir = ext_root.join("visuals");
    if visuals_dir.is_dir() {
        let schema = schema_dir.join("component-visual.schema.json");
        let mut items = Vec::new();
        for f in discover_json_files(&visuals_dir)? {
            let text = std::fs::read_to_string(&f).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to read extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            let recipe: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to parse extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            check_fragment(&f, &recipe, &schema)?;
            let stem = f.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
            if recipe.get("component").and_then(|v| v.as_str()) != Some(stem) {
                return Err(CoreError::ParseError(format!(
                    "extension fragment {} has component {} but its file name must be \
                     <component>.json",
                    f.display(),
                    recipe.get("component").unwrap_or(&Value::Null)
                )));
            }
            items.push(serde_json::json!({ "file": f.to_string_lossy(), "recipe": recipe }));
        }
        if !items.is_empty() {
            out.insert("visuals".to_string(), Value::Array(items));
        }
    }

    // deviations/ — one component per file; each entry keeps its fragment path so
    // SPEC-109 and SPEC-110 can name the file. No renderer reads it.
    let deviations_dir = ext_root.join("deviations");
    if deviations_dir.is_dir() {
        let schema = schema_dir.join("platform-deviation.schema.json");
        let mut items = Vec::new();
        for f in discover_json_files(&deviations_dir)? {
            let text = std::fs::read_to_string(&f).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to read extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            let doc: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to parse extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            check_fragment(&f, &doc, &schema)?;
            items.push(serde_json::json!({ "file": f.to_string_lossy(), "deviations": doc }));
        }
        if !items.is_empty() {
            out.insert("deviations".to_string(), Value::Array(items));
        }
    }

    // registry/ — `<registry>.json` holds full term records for the registry the file
    // name names (`states.json` adds to the states registry). Terms of files naming one
    // registry are concatenated in sorted path order under that registry's name.
    let registry_dir = ext_root.join("registry");
    if registry_dir.is_dir() {
        let schema = schema_dir.join("registry-extension.schema.json");
        let mut by_registry = Map::new();
        for f in discover_json_files(&registry_dir)? {
            let text = std::fs::read_to_string(&f).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to read extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            let doc: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!(
                    "failed to parse extension fragment {}: {e}",
                    f.display()
                ))
            })?;
            check_fragment(&f, &doc, &schema)?;
            let stem = f.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
            let terms = doc.get("values").and_then(Value::as_array).cloned();
            let slot = by_registry
                .entry(stem.to_string())
                .or_insert_with(|| Value::Array(Vec::new()));
            if let (Some(acc), Some(terms)) = (slot.as_array_mut(), terms) {
                acc.extend(terms);
            }
        }
        if !by_registry.is_empty() {
            out.insert("registry".to_string(), Value::Object(by_registry));
        }
    }

    Ok((!out.is_empty()).then_some(Value::Object(out)))
}

/// How a fragment file (or the entries flattened out of it) is schema-validated
/// during [`load_and_concat`]. Each variant names the schema file to validate
/// against; the difference is *what* value gets validated.
enum FragmentValidation<'a> {
    /// `tokens/*.tokens.json`: the whole parsed file is itself the cascade array
    /// `cascade-file.schema.json` describes — validated before flattening.
    TokenFile(&'a Path),
    /// `components/`, `fields/`, `guidelines/`, `platform-extensions/`, `implementations/`: each
    /// flattened entry is one object validated against the category schema.
    Item(&'a Path),
    /// `components/` and `fields/`: as [`Self::Item`], and an entry may carry `"op": "replace"`
    /// (MANIFEST-016), which belongs to the entry and is dropped before the record is validated.
    ReplaceableItem(&'a Path),
    /// `components/`: as [`Self::ReplaceableItem`], and an entry may instead be an
    /// `"op": "rename"` entry (MANIFEST-013), which names no full component: it is checked by
    /// [`check_rename_entry`] and not against the component schema.
    ComponentItem(&'a Path),
    /// `relationships/`: each flattened entry *without* an `"op"` key (a plain
    /// add) is validated against `relationship.schema.json`. Entries with `"op"`
    /// (override/remove) have no schema of their own — `relationship.schema.json`
    /// only models plain add/ref shapes — and are left to
    /// `apply_platform_manifest`'s own override/remove structural checks.
    RelationshipAdds(&'a Path),
    /// `mode-sets/`: each flattened entry *without* an `"op"` key, or with `"op": "replace"` (a
    /// whole-set add/replace), is validated against `mode-set.schema.json`.
    /// Entries with `"op"` (`addMode`/`removeMode`/`setDefault`/`remove`) have
    /// no schema of their own and are left to `apply_platform_manifest`'s own
    /// op-specific structural checks.
    ModeSetAdds(&'a Path),
}

/// Read and parse each file in `files`, flattening top-level arrays (cascade
/// token files, or a fragment file holding several entries) and pushing bare
/// objects as-is, preserving `files`' order throughout. `validation` determines
/// which values get checked against which category schema (see
/// [`FragmentValidation`]) via
/// [`SchemaRegistry::validate_value_against_schema_file`]; a violation fails
/// loudly here — naming both the offending file and the schema errors — rather
/// than silently vanishing in `apply_platform_manifest`'s own add-or-replace
/// lookups.
fn load_and_concat(
    files: &[PathBuf],
    validation: FragmentValidation<'_>,
) -> Result<Vec<Value>, CoreError> {
    let mut out = Vec::new();
    for f in files {
        let text = std::fs::read_to_string(f).map_err(|e| {
            CoreError::ParseError(format!(
                "failed to read extension fragment {}: {e}",
                f.display()
            ))
        })?;
        let val: Value = serde_json::from_str(&text).map_err(|e| {
            CoreError::ParseError(format!(
                "failed to parse extension fragment {}: {e}",
                f.display()
            ))
        })?;

        if let FragmentValidation::TokenFile(schema) = validation {
            check_fragment(f, &val, schema)?;
        }

        let items: Vec<Value> = match val {
            Value::Array(items) => items,
            other => vec![other],
        };

        match validation {
            FragmentValidation::Item(schema) => {
                for item in &items {
                    check_fragment(f, item, schema)?;
                }
            }
            FragmentValidation::ReplaceableItem(schema) => {
                for item in &items {
                    let record = without_replace_op(f, item, "")?;
                    check_field_identity(f, &record)?;
                    check_fragment(f, &record, schema)?;
                }
            }
            FragmentValidation::ComponentItem(schema) => {
                for item in &items {
                    if item.get("op").and_then(Value::as_str) == Some("rename") {
                        check_rename_entry(f, item, "component")?;
                    } else {
                        check_fragment(f, &without_replace_op(f, item, " or \"rename\"")?, schema)?;
                    }
                }
            }
            FragmentValidation::RelationshipAdds(schema) => {
                // relationship.schema.json's top level is an *array* of entries
                // (its item def lives at `$defs/relationship`, not reachable as
                // its own schema file), so each plain-add entry is validated by
                // wrapping it in a single-element array.
                for item in &items {
                    if item.get("op").is_none() {
                        check_fragment(f, &Value::Array(vec![item.clone()]), schema)?;
                    }
                }
            }
            FragmentValidation::ModeSetAdds(schema) => {
                // mode-set.schema.json's top level is a single object (unlike
                // relationship.schema.json), so each plain-add entry validates
                // directly, unwrapped.
                for item in &items {
                    if item
                        .get("op")
                        .is_none_or(|op| op.as_str() == Some("replace"))
                    {
                        check_fragment(f, &without_replace_op(f, item, "")?, schema)?;
                    } else if item.get("op").and_then(Value::as_str) == Some("rename") {
                        check_rename_entry(f, item, "mode set")?;
                    }
                }
            }
            FragmentValidation::TokenFile(_) => {} // already validated above
        }

        out.extend(items);
    }
    Ok(out)
}

/// An `op: "rename"` component entry holds the foundation component's `uuid`, the new `name`, and
/// optionally `basis` (`{ "name": <old name> }`) and `reason`: no other field, as the record keeps
/// every other field it has. Anything else is an error naming the file.
fn check_rename_entry(file: &Path, entry: &Value, kind: &str) -> Result<(), CoreError> {
    let bad = |why: String| {
        CoreError::ParseError(format!(
            "extension fragment {} failed validation (op rename): {why}",
            file.display()
        ))
    };
    let Some(obj) = entry.as_object() else {
        return Err(bad("an entry must be an object".into()));
    };
    if let Some(extra) = obj
        .keys()
        .find(|k| !matches!(k.as_str(), "op" | "uuid" | "name" | "basis" | "reason"))
    {
        return Err(bad(format!(
            "unexpected field \"{extra}\"; a rename entry holds uuid, name, basis and reason"
        )));
    }
    if obj
        .get("uuid")
        .and_then(Value::as_str)
        .is_none_or(str::is_empty)
    {
        return Err(bad(format!(
            "\"uuid\" (the foundation {kind}'s uuid) is required"
        )));
    }
    let component = kind == "component";
    let valid_name = |n: &str| {
        let mut chars = n.chars();
        if component {
            chars.next().is_some_and(|c| c.is_ascii_lowercase())
                && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        } else {
            chars.next().is_some_and(|c| c.is_ascii_alphabetic())
                && chars.all(|c| c.is_ascii_alphanumeric())
        }
    };
    if !obj
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(valid_name)
    {
        return Err(bad(format!(
            "\"name\" (the new name) is required and must match {}",
            if component {
                "^[a-z][a-z0-9-]*$"
            } else {
                "^[a-zA-Z][a-zA-Z0-9]*$"
            }
        )));
    }
    let (_, errors) = without_entry_notes(entry);
    if !errors.is_empty() {
        return Err(bad(errors.join("; ")));
    }
    Ok(())
}

/// `op: "replace"` marks an `extensions/` entry as replacing a foundation record of the same name
/// (MANIFEST-016). It belongs to the entry, not to the record, so it is dropped before the record
/// is validated against the foundation schema. Any other `op` on a component or field is an error
/// here; a mode-set `op` that is not `replace` never reaches this function.
fn without_replace_op(file: &Path, value: &Value, also: &str) -> Result<Value, CoreError> {
    let mut v = value.clone();
    if let Some(o) = v.as_object_mut() {
        if let Some(op) = o.remove("op") {
            if op.as_str() != Some("replace") {
                return Err(CoreError::ParseError(format!(
                    "extension fragment {}: \"op\" must be \"replace\"{also} ({op})",
                    file.display()
                )));
            }
        }
    }
    Ok(v)
}

/// A `fields/` entry needs a `name`, a `serialization.position` and, when given, a known
/// `impliesTokenTier` before the schema is asked:
/// the schema would reject it too, but with no code, and a host that skips the schema fails in the
/// catalog merge with the same code (MANIFEST-018).
fn check_field_identity(file: &Path, item: &Value) -> Result<(), CoreError> {
    let has_name = item
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(|n| !n.is_empty());
    let has_position = item
        .pointer("/serialization/position")
        .is_some_and(Value::is_u64);
    let has_tier = item.get("impliesTokenTier").is_none_or(|t| {
        t.is_null() || matches!(t.as_str(), Some("component" | "semantic" | "none"))
    });
    for (ok, what) in [
        (has_name, "`name`"),
        (has_position, "`serialization.position`"),
        (has_tier, "`impliesTokenTier` (component, semantic or none)"),
    ] {
        if !ok {
            return Err(CoreError::ParseError(format!(
                "MANIFEST-018 (validate-manifest): extension fragment {} has a field entry without a valid {what}",
                file.display()
            )));
        }
    }
    Ok(())
}

/// Validate `value` (a whole fragment file, or one entry flattened out of it)
/// against `schema_path`, returning a [`CoreError::ParseError`] naming `file`
/// and every schema violation when invalid.
fn check_fragment(file: &Path, value: &Value, schema_path: &Path) -> Result<(), CoreError> {
    let (stripped, mut errors) = without_entry_notes(value);
    errors.extend(SchemaRegistry::validate_value_against_schema_file(
        &stripped,
        schema_path,
    )?);
    if errors.is_empty() {
        return Ok(());
    }
    Err(CoreError::ParseError(format!(
        "extension fragment {} failed schema validation ({}):\n  {}",
        file.display(),
        schema_path.file_name().map_or_else(
            || schema_path.display().to_string(),
            |n| n.to_string_lossy().into_owned()
        ),
        errors.join("\n  ")
    )))
}

/// `reason` and `basis` belong to the manifest's entry, not to the record it holds (the record
/// keeps the foundation schema), so they are checked here and dropped before the record is
/// validated. Returns the record without them, and a message for each one of the wrong type.
fn without_entry_notes(value: &Value) -> (Value, Vec<String>) {
    let mut errors = Vec::new();
    let mut strip = |obj: &mut Map<String, Value>, at: &str| {
        if let Some(r) = obj.remove("reason") {
            if r.as_str().is_none_or(str::is_empty) {
                errors.push(format!("{at}reason must be a non-empty string"));
            }
        }
        if let Some(b) = obj.remove("basis") {
            if !b.is_object() {
                errors.push(format!("{at}basis must be an object"));
            }
        }
    };
    let mut v = value.clone();
    match &mut v {
        Value::Object(o) => strip(o, ""),
        Value::Array(items) => {
            for (i, item) in items.iter_mut().enumerate() {
                if let Value::Object(o) = item {
                    strip(o, &format!("[{i}] "));
                }
            }
        }
        _ => {}
    }
    (v, errors)
}

/// Component and guideline catalogs after the configured platform manifest
/// (if any) has been applied. Entries are sorted by name.
#[derive(Debug, Clone, Default)]
pub struct MergedCatalogs {
    pub components: Vec<(String, Value)>,
    /// `(name, document, from_platform)`; `from_platform` marks documents
    /// contributed by the platform manifest rather than the foundation catalog.
    pub guidelines: Vec<(String, Value, bool)>,
}

/// Load the foundation component and guideline catalogs and apply the
/// platform manifest from `resolved` through the same cascade as `resolve`
/// and `query`. With no platform manifest the result is the foundation
/// catalogs unchanged.
pub fn load_merged_catalogs(resolved: &ResolvedData) -> Result<MergedCatalogs, CoreError> {
    let mut graph = TokenGraph::from_json_dir_with_catalogs(
        &resolved.tokens_root,
        resolved.mode_sets.as_deref(),
        resolved.components.as_deref(),
    )?;
    if let Some(dir) = resolved.guidelines.as_deref().filter(|d| d.is_dir()) {
        graph.guidelines = TokenGraph::load_spec_guidelines(dir)?;
    }
    apply_configured(&mut graph, resolved)?;

    let mut components: Vec<(String, Value)> = graph
        .components
        .into_iter()
        .map(|c| (c.name, c.raw))
        .collect();
    components.sort_by(|a, b| a.0.cmp(&b.0));
    let mut guidelines: Vec<(String, Value, bool)> = graph
        .guidelines
        .into_iter()
        .map(|g| {
            let from_platform = g.file == Path::new("manifest.json");
            (g.name, g.raw, from_platform)
        })
        .collect();
    guidelines.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(MergedCatalogs {
        components,
        guidelines,
    })
}

/// Whether a manifest's `foundationVersion` and the project's `[source]` pin name the same
/// release (the pin is written twice: GH #1741).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub enum PinCheck {
    /// Both name this release.
    Agree { version: String },
    /// They name different releases.
    Mismatch { manifest: String, source: String },
    /// The source cannot be compared (a sha, branch or git ref, or a version that is not exact).
    Unverifiable { reason: String },
    /// Nothing to compare: no manifest pin, or a `path` or embedded dataset.
    Skipped { reason: String },
}

/// `@adobe/spectrum-design-data@3.15.1` and `3.15.1` both name release `3.15.1`.
pub fn bare_version(pin: &str) -> &str {
    pin.rsplit_once('@').map_or(pin, |(_, v)| v).trim()
}

/// The exact version a pin names (`@adobe/spectrum-design-data@3.15.1` or `3.15.1`), if it is one.
pub fn exact_version(pin: &str) -> Option<semver::Version> {
    semver::Version::parse(bare_version(pin)).ok()
}

/// The package a pin names, if it says: `@adobe/spectrum-design-data` for
/// `@adobe/spectrum-design-data@3.15.1`, nothing for `3.15.1`.
fn pin_package(pin: &str) -> Option<&str> {
    pin.rsplit_once('@')
        .map(|(pkg, _)| pkg.trim())
        .filter(|pkg| !pkg.is_empty())
}

/// Compare the manifest's `foundationVersion` with the `[source]` the project resolves.
///
/// A github `tag` and an npm `version` are compared once the package prefix is stripped from both.
pub fn check_foundation_pin(manifest_pin: Option<&str>, source: Option<&SourceConfig>) -> PinCheck {
    let skipped = |reason: &str| PinCheck::Skipped {
        reason: reason.to_string(),
    };
    let Some(manifest_pin) = manifest_pin else {
        return skipped("the manifest declares no `foundationVersion`");
    };
    let source_pin = match source {
        None => return skipped("no `[source]` pin: the project uses the embedded dataset"),
        Some(SourceConfig::Path { .. }) => {
            return skipped("the `[source]` is a local path, not a release pin")
        }
        Some(SourceConfig::Github { tag: Some(tag), .. }) => tag.as_str(),
        Some(SourceConfig::Npm { version, .. }) => version.as_str(),
        Some(SourceConfig::Github { .. } | SourceConfig::Git { .. }) => {
            return PinCheck::Unverifiable {
                reason: "the `[source]` is pinned by sha, branch or git ref, not a release".into(),
            }
        }
    };
    let (manifest, source) = (bare_version(manifest_pin), bare_version(source_pin));
    if semver::Version::parse(manifest).is_err() || semver::Version::parse(source).is_err() {
        return PinCheck::Unverifiable {
            reason: format!(
                "`foundationVersion` '{manifest_pin}' or the `[source]` pin '{source_pin}' is not an exact version"
            ),
        };
    }
    // Two pins that name different packages are not the same release even at one version.
    if let (Some(a), Some(b)) = (pin_package(manifest_pin), pin_package(source_pin)) {
        if a != b {
            return PinCheck::Mismatch {
                manifest: manifest_pin.trim().to_string(),
                source: source_pin.trim().to_string(),
            };
        }
    }
    // Build metadata (`3.15.1+meta`) does not make a different release: compare by precedence.
    let same = match (
        semver::Version::parse(manifest),
        semver::Version::parse(source),
    ) {
        (Ok(a), Ok(b)) => a.cmp_precedence(&b) == std::cmp::Ordering::Equal,
        _ => manifest == source,
    };
    if same {
        PinCheck::Agree {
            version: manifest.to_string(),
        }
    } else {
        PinCheck::Mismatch {
            manifest: manifest.to_string(),
            source: source.to_string(),
        }
    }
}

/// A manifest extension that replaces a foundation artifact of the same name, instead of adding
/// one. Replacing is allowed (it is how a platform owns a recipe), but it is also the sign of
/// something the foundation might adopt, so `platform doctor` lists them.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Shadow {
    /// `components`, `visuals`, `fields`, `modeSets` or `guidelines`: the extension categories that
    /// add-or-replace by name.
    pub category: &'static str,
    pub name: String,
}

/// One finding about a manifest, with the stable id of the check that raised it.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct ManifestDiagnostic {
    /// `MANIFEST-001` to `MANIFEST-018`, `SPEC-082` (the manifest does not apply), `SPEC-132`
    /// (an override that matches no token), or `shadows` (an extension reusing a foundation name).
    pub code: &'static str,
    pub severity: crate::report::Severity,
    /// The text a CLI prints: the id and `(validate-manifest)` are part of it where the check has
    /// always printed them.
    pub message: String,
    /// The target the finding is about: a token or relationship uuid, an `overrides[]` target, or
    /// an artifact name.
    pub target: Option<String>,
    /// JSON pointer to the manifest entry, when the finding is about one.
    pub entry: Option<String>,
}

/// What [`diagnose_manifest`] found.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ManifestReport {
    /// Every finding, errors in the order the CLI has always listed them.
    pub diagnostics: Vec<ManifestDiagnostic>,
    /// False when the manifest could not be applied to the foundation; then `diagnostics` holds
    /// the one error and no other check ran.
    pub applied: bool,
    /// The MANIFEST-001 findings, for callers that print them structurally.
    pub bindings: Vec<crate::validate::rules::manifest_bindings::UnresolvedBinding>,
    /// The MANIFEST-003 and MANIFEST-006 findings.
    pub extensions: Vec<crate::validate::rules::manifest_extensions::ExtensionProblem>,
    pub pin: PinCheck,
}

impl ManifestReport {
    pub fn with_severity(
        &self,
        severity: crate::report::Severity,
    ) -> impl Iterator<Item = &ManifestDiagnostic> {
        self.diagnostics
            .iter()
            .filter(move |d| d.severity == severity)
    }

    pub fn with_code<'a>(
        &'a self,
        codes: &'a [&str],
    ) -> impl Iterator<Item = &'a ManifestDiagnostic> {
        self.diagnostics
            .iter()
            .filter(move |d| codes.contains(&d.code))
    }
}

/// Every check a manifest has, as structured diagnostics: it applies, MANIFEST-001 to
/// MANIFEST-006 and MANIFEST-008 to MANIFEST-012, MANIFEST-014 to MANIFEST-020, SPEC-137 on the tokens it adds, the foundation pin, overrides that match
/// nothing, and extensions that shadow a foundation name.
///
/// Pure: no file or network access, so it runs wherever a [`TokenGraph`] does. `foundation` is the
/// graph with every catalog loaded (relationships, recipes) and **no manifest applied**; `manifest`
/// is the merged document [`load_configured_manifest`] returns; `pin` is the result of comparing
/// the manifest's `foundationVersion` with the project's source (the caller reads the project).
pub fn diagnose_manifest(
    foundation: &TokenGraph,
    manifest: &Value,
    pin: &PinCheck,
) -> ManifestReport {
    use crate::report::Severity;
    use crate::validate::rules::{manifest_bindings, manifest_canonical, manifest_extensions};

    let mut report = ManifestReport {
        diagnostics: Vec::new(),
        applied: false,
        bindings: Vec::new(),
        extensions: Vec::new(),
        pin: pin.clone(),
    };
    let push = |r: &mut ManifestReport,
                code: &'static str,
                severity: Severity,
                message: String,
                target: Option<String>,
                entry: Option<String>| {
        r.diagnostics.push(ManifestDiagnostic {
            code,
            severity,
            message,
            target,
            entry,
        });
    };

    let mut applied = foundation.clone();
    let outcome = match unsupported_manifest_relationship(manifest) {
        Some(why) => Err(CoreError::ParseError(format!("platform manifest: {why}"))),
        None => applied.apply_platform_manifest(manifest),
    };
    let outcome = match outcome {
        Ok(o) => o,
        Err(e) => {
            let message = e.to_string();
            let code = [
                "MANIFEST-004",
                "MANIFEST-005",
                "MANIFEST-013",
                "MANIFEST-018",
                "SPEC-133",
            ]
            .into_iter()
            .find(|c| message.contains(c))
            .unwrap_or("SPEC-082");
            push(&mut report, code, Severity::Error, message, None, None);
            return report;
        }
    };
    report.applied = true;

    if let PinCheck::Mismatch { manifest, source } = pin {
        push(
            &mut report,
            "MANIFEST-002",
            Severity::Error,
            format!(
                "MANIFEST-002 (validate-manifest): foundationVersion '{manifest}' does not match the `[source]` pin '{source}' in `.design-data.toml`; both must name the same release"
            ),
            Some(manifest.clone()),
            Some("/foundationVersion".into()),
        );
    }
    if let PinCheck::Unverifiable { reason } = pin {
        push(
            &mut report,
            "MANIFEST-002",
            Severity::Warning,
            format!("foundation pin not verified: {reason}"),
            None,
            Some("/foundationVersion".into()),
        );
    }

    report.bindings = manifest_bindings::unresolved_platform_bindings(&applied);
    for b in &report.bindings.clone() {
        push(
            &mut report,
            manifest_bindings::RULE_ID,
            Severity::Error,
            b.message(),
            Some(b.component.clone()),
            Some(b.path.clone()),
        );
    }
    report.extensions = manifest_extensions::extension_problems(&applied, manifest);
    for p in &report.extensions.clone() {
        push(
            &mut report,
            p.id,
            Severity::Error,
            p.message.clone(),
            None,
            None,
        );
    }

    for d in manifest_canonical::canonical_diagnostics_with(foundation, Some(&applied), manifest) {
        let code = match d.rule_id.as_deref() {
            Some("MANIFEST-008") => "MANIFEST-008",
            Some("MANIFEST-009") => "MANIFEST-009",
            Some("MANIFEST-015") => "MANIFEST-015",
            Some("MANIFEST-016") => "MANIFEST-016",
            Some("MANIFEST-017") => "MANIFEST-017",
            Some("MANIFEST-019") => "MANIFEST-019",
            Some("MANIFEST-020") => "MANIFEST-020",
            Some("MANIFEST-010") => "MANIFEST-010",
            Some("MANIFEST-011") => "MANIFEST-011",
            Some("MANIFEST-014") => "MANIFEST-014",
            _ => "MANIFEST-012",
        };
        push(
            &mut report,
            code,
            d.severity,
            format!("{code} (validate-manifest): {}", d.message),
            d.token,
            d.instance_path,
        );
    }

    // The tokens the manifest adds, against the applied catalog (the manifest's own fields merged).
    // The unknown-field finding (MANIFEST-019) comes with the canonical-form checks above.
    for d in manifest_canonical::manifest_token_diagnostics(
        applied.registry().fields(),
        &[],
        manifest,
        true,
    )
    .into_iter()
    .filter(|d| d.rule_id.as_deref() == Some("SPEC-137"))
    {
        push(
            &mut report,
            "SPEC-137",
            d.severity,
            d.message,
            d.token,
            d.instance_path,
        );
    }

    for u in &outcome.unmatched_overrides {
        push(
            &mut report,
            "SPEC-132",
            Severity::Warning,
            format!(
                "SPEC-132: overrides[{}] target '{}' matches no token after include and exclude",
                u.index, u.target
            ),
            Some(u.target.clone()),
            Some(format!("/overrides/{}", u.index)),
        );
    }
    for sh in shadowed_artifacts(foundation, manifest) {
        push(
            &mut report,
            "shadows",
            Severity::Info,
            format!("{}: {}", sh.category, sh.name),
            Some(sh.name),
            Some(format!("/extensions/{}", sh.category)),
        );
    }
    report
}

/// The extension entries in `manifest` whose name is already in `foundation` (the graph loaded
/// without the manifest applied).
pub fn shadowed_artifacts(foundation: &TokenGraph, manifest: &Value) -> Vec<Shadow> {
    fn entries<'a>(manifest: &'a Value, category: &str) -> impl Iterator<Item = &'a Value> {
        manifest
            .get("extensions")
            .and_then(|e| e.get(category))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
    }
    let mut out = Vec::new();
    let mut check = |category: &'static str, name: Option<&str>, known: &[&String]| {
        if let Some(name) = name.filter(|n| known.iter().any(|k| k.as_str() == *n)) {
            out.push(Shadow {
                category,
                name: name.to_string(),
            });
        }
    };
    let components: Vec<&String> = foundation.components.iter().map(|c| &c.name).collect();
    let visuals: Vec<&String> = foundation.visuals.iter().map(|v| &v.component).collect();
    let fields: Vec<&String> = foundation.fields.iter().map(|f| &f.name).collect();
    let mode_sets: Vec<&String> = foundation.mode_sets.iter().map(|m| &m.name).collect();
    let guidelines: Vec<&String> = foundation.guidelines.iter().map(|g| &g.name).collect();
    for e in entries(manifest, "components")
        .filter(|e| e.get("op").and_then(Value::as_str) != Some("rename"))
    {
        check(
            "components",
            e.get("name").and_then(Value::as_str),
            &components,
        );
    }
    for e in entries(manifest, "visuals") {
        check(
            "visuals",
            e.pointer("/recipe/component").and_then(Value::as_str),
            &visuals,
        );
    }
    for e in entries(manifest, "fields") {
        check("fields", e.get("name").and_then(Value::as_str), &fields);
    }
    // An `op` other than `replace` edits an existing set; it does not shadow it.
    for e in entries(manifest, "modeSets")
        .filter(|e| e.get("op").is_none_or(|op| op.as_str() == Some("replace")))
    {
        check(
            "modeSets",
            e.get("name").and_then(Value::as_str),
            &mode_sets,
        );
    }
    for e in entries(manifest, "guidelines") {
        check(
            "guidelines",
            e.get("name").and_then(Value::as_str),
            &guidelines,
        );
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn pins_agree_with_or_without_the_package_prefix() {
        let tag = gh(Some("@adobe/spectrum-design-data@3.15.1"));
        for manifest in ["@adobe/spectrum-design-data@3.15.1", "3.15.1"] {
            assert_eq!(
                check_foundation_pin(Some(manifest), Some(&tag)),
                PinCheck::Agree {
                    version: "3.15.1".into()
                },
                "{manifest}"
            );
        }
        assert_eq!(
            check_foundation_pin(
                Some("@adobe/spectrum-design-data@3.15.1"),
                Some(&gh(Some("3.15.1")))
            ),
            PinCheck::Agree {
                version: "3.15.1".into()
            }
        );
    }

    #[test]
    fn different_pins_are_a_mismatch() {
        let tag = gh(Some("@adobe/spectrum-design-data@3.10.0"));
        assert_eq!(
            check_foundation_pin(Some("@adobe/spectrum-design-data@3.9.0"), Some(&tag)),
            PinCheck::Mismatch {
                manifest: "3.9.0".into(),
                source: "3.10.0".into()
            }
        );
    }

    #[test]
    fn a_source_that_is_not_a_release_pin_is_not_compared() {
        let manifest = Some("@adobe/spectrum-design-data@3.9.0");
        assert!(matches!(
            check_foundation_pin(manifest, None),
            PinCheck::Skipped { .. }
        ));
        let path = SourceConfig::Path {
            root: "../x".into(),
        };
        assert!(matches!(
            check_foundation_pin(manifest, Some(&path)),
            PinCheck::Skipped { .. }
        ));
        assert!(matches!(
            check_foundation_pin(manifest, Some(&gh(None))),
            PinCheck::Unverifiable { .. }
        ));
        assert!(matches!(
            check_foundation_pin(None, Some(&gh(Some("3.9.0")))),
            PinCheck::Skipped { .. }
        ));
    }

    #[test]
    fn a_version_that_is_not_exact_is_unverifiable() {
        let tag = gh(Some("@adobe/spectrum-design-data@3.15.1"));
        assert!(matches!(
            check_foundation_pin(Some("^3.15.0"), Some(&tag)),
            PinCheck::Unverifiable { .. }
        ));
        assert!(matches!(
            check_foundation_pin(Some("latest"), Some(&tag)),
            PinCheck::Unverifiable { .. }
        ));
    }

    #[test]
    fn pins_for_different_packages_never_agree() {
        let tag = gh(Some("@adobe/spectrum-design-data@3.15.1"));
        assert!(matches!(
            check_foundation_pin(Some("@other/pkg@3.15.1"), Some(&tag)),
            PinCheck::Mismatch { .. }
        ));
    }

    #[test]
    fn build_metadata_does_not_make_a_different_release() {
        let tag = gh(Some("@adobe/spectrum-design-data@3.15.1+abc"));
        assert_eq!(
            check_foundation_pin(Some("3.15.1"), Some(&tag)),
            PinCheck::Agree {
                version: "3.15.1".into()
            }
        );
    }

    #[test]
    fn an_npm_version_is_compared() {
        let npm = SourceConfig::Npm {
            package: None,
            version: "3.15.1".into(),
        };
        assert_eq!(
            check_foundation_pin(Some("@adobe/spectrum-design-data@3.15.1"), Some(&npm)),
            PinCheck::Agree {
                version: "3.15.1".into()
            }
        );
    }

    use super::*;

    #[test]
    fn a_manifest_relationship_the_engine_cannot_read_is_named_by_entry() {
        let bad = serde_json::json!({"scope": {"component": "x", "property": "y",
            "options": {"future": {"min": 1}}}, "uuid": "u", "$ref": "t"});
        let ok = serde_json::json!({"scope": {"component": "x", "property": "y",
            "options": {"size": "m"}}, "uuid": "v", "$ref": "t"});
        let manifest = serde_json::json!({"extensions": {"relationships": [
            ok.clone(),
            {"op": "remove", "uuid": "gone"},
            {"op": "override", "uuid": "v", "value": bad.clone()},
            bad,
        ]}});
        let why = unsupported_manifest_relationship(&manifest).unwrap();
        assert!(
            why.starts_with("extensions.relationships entry 2:"),
            "{why}"
        );
        assert!(why.contains("upgrade the CLI"), "{why}");
        let fine = serde_json::json!({"extensions": {"relationships": [
            ok, {"op": "remove", "uuid": "gone"}
        ]}});
        assert_eq!(unsupported_manifest_relationship(&fine), None);
        assert_eq!(
            unsupported_manifest_relationship(&serde_json::json!({})),
            None
        );
    }
    use crate::data_source::{Provenance, ResolvedData};
    use crate::graph::TokenGraph;
    use serde_json::json;
    use std::path::PathBuf;

    fn gh(tag: Option<&str>) -> SourceConfig {
        SourceConfig::Github {
            repo: "adobe/spectrum-design-data".into(),
            tag: tag.map(String::from),
            branch: tag.is_none().then(|| "main".to_string()),
            sha: None,
        }
    }

    /// The real `packages/design-data-spec/schemas` dir, whose ancestry contains
    /// `packages/design-data-spec/schemas/manifest.schema.json` — mirrors the
    /// default `schemas_root` an in-repo `ResolvedData` carries.
    fn repo_schemas_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data-spec/schemas")
    }

    fn resolved_with_manifest(manifest_path: PathBuf, schemas_root: PathBuf) -> ResolvedData {
        ResolvedData {
            tokens_root: PathBuf::from("tokens"),
            schemas_root,
            mode_sets: None,
            components: None,
            fields: None,
            guidelines: None,
            relationships: None,
            icons: None,
            exceptions: None,
            platform_manifest: Some(manifest_path),
            provenance: Provenance::InRepo,
        }
    }

    fn make_graph() -> TokenGraph {
        TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("tokens.json"),
                json!({
                    "name": {"property": "background-color", "component": "button"},
                    "value": "#aaa",
                    "uuid": "u-btn-bg"
                }),
            ),
            (
                "btn-fg".into(),
                PathBuf::from("tokens.json"),
                json!({
                    "name": {"property": "color", "component": "button"},
                    "value": "#111",
                    "uuid": "u-btn-fg"
                }),
            ),
            (
                "chk-bg".into(),
                PathBuf::from("tokens.json"),
                json!({
                    "name": {"property": "background-color", "component": "checkbox"},
                    "value": "#bbb",
                    "uuid": "u-chk-bg"
                }),
            ),
        ])
    }

    /// Write `manifest.json` (specVersion/foundationVersion plus any `extra`
    /// top-level fields — e.g. `extensionsDir`) and, for each `(subdir, filename,
    /// content)` triple, a fragment file under `<dir>/extensions/<subdir>/<filename>`.
    /// Returns the manifest path. `content` is written as-is, so pass a JSON array
    /// for `tokens/`/`relationships/` fixtures that need several entries in one file.
    fn write_manifest_with_extensions(
        dir: &Path,
        extra: Value,
        files: &[(&str, &str, Value)],
    ) -> PathBuf {
        let mut manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
        });
        if let Value::Object(extra) = extra {
            manifest.as_object_mut().unwrap().extend(extra);
        }
        let manifest_path = dir.join("manifest.json");
        std::fs::write(&manifest_path, manifest.to_string()).unwrap();

        for (subdir, filename, content) in files {
            let sub = dir.join("extensions").join(subdir);
            std::fs::create_dir_all(&sub).unwrap();
            std::fs::write(sub.join(filename), content.to_string()).unwrap();
        }
        manifest_path
    }

    #[test]
    fn no_manifest_is_noop() {
        let mut graph = make_graph();
        let resolved = ResolvedData {
            tokens_root: PathBuf::from("tokens"),
            schemas_root: PathBuf::from("schemas"),
            mode_sets: None,
            components: None,
            fields: None,
            guidelines: None,
            relationships: None,
            icons: None,
            exceptions: None,
            platform_manifest: None,
            provenance: Provenance::InRepo,
        };
        let restrictions = apply_configured(&mut graph, &resolved).unwrap();
        assert!(restrictions.is_empty());
        assert_eq!(graph.tokens.len(), 3);
    }

    #[test]
    fn include_filter_reduces_token_set() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = dir.path().join("manifest.json");
        std::fs::write(
            &manifest_path,
            json!({
                "specVersion": "1.0.0-draft",
                "foundationVersion": "1.0.0",
                "include": ["component=button"]
            })
            .to_string(),
        )
        .unwrap();

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        let restrictions = apply_configured(&mut graph, &resolved).unwrap();
        assert!(restrictions.is_empty());
        assert_eq!(graph.tokens.len(), 2);
        assert!(graph.tokens.contains_key("btn-bg"));
        assert!(graph.tokens.contains_key("btn-fg"));
        assert!(!graph.tokens.contains_key("chk-bg"));
    }

    #[test]
    fn names_file_paths_must_be_plain_and_a_bare_manifest_name_means_cwd() {
        for ok in ["names.json", "./names.json", "sub/names.json"] {
            assert!(include_names_path_is_plain(Path::new(ok)), "{ok}");
        }
        for bad in ["../names.json", "a/../names.json", "/names.json"] {
            assert!(!include_names_path_is_plain(Path::new(bad)), "{bad}");
        }
        #[cfg(windows)]
        for bad in ["\\names.json", "C:names.json", "C:\\names.json"] {
            assert!(!include_names_path_is_plain(Path::new(bad)), "{bad}");
        }
        assert_eq!(manifest_dir(Path::new("manifest.json")), Path::new("."));
        assert_eq!(manifest_dir(Path::new("a/manifest.json")), Path::new("a"));
    }

    #[test]
    fn lookup_sets_are_built_only_for_present_arrays() {
        let g = make_graph();
        let m = json!({ "includeNames": {} });
        assert!(g.unmatched_include_names(&m).is_empty());
        let m = json!({ "includeNames": { "tokens": ["button-color"] } });
        assert!(g.unmatched_include_names(&m).is_empty());
    }

    fn rel(uuid: &str) -> crate::graph::RelationshipRecord {
        crate::graph::RelationshipRecord {
            file: PathBuf::from("r.json"),
            index: 0,
            uuid: Some(uuid.to_string()),
            raw: json!({ "uuid": uuid }),
        }
    }

    fn apply_names(names: Value, extra: Value) -> Result<TokenGraph, CoreError> {
        let mut graph = make_graph().with_relationships(vec![rel("r1"), rel("r2")]);
        let mut manifest = json!({ "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0", "includeNames": names });
        manifest
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        graph.apply_platform_manifest(&manifest).map(|_| graph)
    }

    #[test]
    fn include_names_narrows_tokens_and_relationships_independently() {
        let g = apply_names(json!({ "tokens": ["button-color"] }), json!({})).unwrap();
        assert_eq!(g.tokens.keys().collect::<Vec<_>>(), vec!["btn-fg"]);
        assert_eq!(g.relationships.len(), 2, "absent array narrows nothing");
        let g = apply_names(json!({ "relationships": ["r2"], "tokens": [] }), json!({})).unwrap();
        assert!(g.tokens.is_empty(), "empty array keeps nothing");
        assert_eq!(g.relationships[0].uuid.as_deref(), Some("r2"));
        assert_eq!(g.relationships.len(), 1);
    }

    #[test]
    fn include_names_runs_after_include_and_before_exclude_and_overrides() {
        let names = json!({ "tokens": ["button-color", "checkbox-background-color"] });
        let g = apply_names(names.clone(), json!({ "include": ["component=button"] })).unwrap();
        assert_eq!(g.tokens.keys().collect::<Vec<_>>(), vec!["btn-fg"]);
        let g = apply_names(names.clone(), json!({ "exclude": ["component=checkbox"] })).unwrap();
        assert_eq!(g.tokens.keys().collect::<Vec<_>>(), vec!["btn-fg"]);
        // an override of a token the names dropped matches nothing
        let m = json!({ "overrides": [{ "target": "u-btn-bg", "value": "#000" }] });
        let g = apply_names(names, m).unwrap();
        assert_eq!(g.tokens["btn-fg"].raw["value"], "#111");
        assert!(!g.tokens.contains_key("btn-bg"));
    }

    #[test]
    fn include_names_matching_nothing_is_an_error_naming_the_entry() {
        for names in [
            json!({ "tokens": ["button-color", "typo-color"] }),
            json!({ "relationships": ["nope"] }),
        ] {
            let e = apply_names(names, json!({})).unwrap_err().to_string();
            assert!(
                e.contains("SPEC-133") && (e.contains("typo-color") || e.contains("nope")),
                "{e}"
            );
        }
        // removed by `exclude` afterwards: not an error
        apply_names(
            json!({ "tokens": ["button-color"] }),
            json!({ "exclude": ["component=button"] }),
        )
        .unwrap();
    }

    #[test]
    fn invalid_manifest_query_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = dir.path().join("manifest.json");
        std::fs::write(
            &manifest_path,
            json!({
                "specVersion": "1.0.0-draft",
                "foundationVersion": "1.0.0",
                "include": ["not-a-valid-query"]
            })
            .to_string(),
        )
        .unwrap();

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        let err = apply_configured(&mut graph, &resolved).unwrap_err();
        assert!(err.to_string().contains("query parse error"));
    }

    #[test]
    fn missing_schema_is_an_error_not_a_silent_skip() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = dir.path().join("manifest.json");
        std::fs::write(
            &manifest_path,
            json!({
                "specVersion": "1.0.0-draft",
                "foundationVersion": "1.0.0"
            })
            .to_string(),
        )
        .unwrap();

        let mut graph = make_graph();
        // schemas_root has no ancestor containing manifest.schema.json.
        let resolved = resolved_with_manifest(manifest_path, dir.path().to_path_buf());
        let err = apply_configured(&mut graph, &resolved).unwrap_err();
        assert!(err.to_string().contains("could not be located"));
    }

    #[test]
    fn missing_extensions_dir_is_noop_not_an_error() {
        let dir = tempfile::tempdir().unwrap();
        // No `extensions/` directory at all next to manifest.json.
        let manifest_path = write_manifest_with_extensions(dir.path(), json!({}), &[]);

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        let restrictions = apply_configured(&mut graph, &resolved).unwrap();
        assert!(restrictions.is_empty());
        assert_eq!(graph.tokens.len(), 3, "no extensions injected");
    }

    #[test]
    fn extensions_mode_sets_directory_is_injected_into_graph() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[(
                "mode-sets",
                "interface-level.json",
                json!({"name": "interfaceLevel", "modes": ["base", "elevated"], "default": "base"}),
            )],
        );

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();

        let declared = graph
            .mode_sets
            .iter()
            .find(|m| m.name == "interfaceLevel")
            .expect("manifest-declared mode set present");
        assert_eq!(declared.modes, vec!["base", "elevated"]);
        assert_eq!(declared.default_mode, "base");
    }

    #[test]
    fn extensions_mode_sets_accept_object_form_modes_and_record_uuids() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[(
                "mode-sets",
                "interface-level.json",
                json!({
                    "name": "interfaceLevel",
                    "uuid": "7d0b8c2e-5a41-4f3b-9c6d-1e2f3a4b5c6d",
                    "modes": ["base", {"name": "elevated", "uuid": "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10"}],
                    "default": "base"
                }),
            )],
        );
        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();
        let declared = graph
            .mode_sets
            .iter()
            .find(|m| m.name == "interfaceLevel")
            .unwrap();
        assert_eq!(declared.modes, vec!["base", "elevated"]);
        assert_eq!(
            graph.identity.mode_uuid("interfaceLevel", "elevated"),
            Some("3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10")
        );
    }

    #[test]
    fn remove_mode_then_add_mode_does_not_inherit_the_old_uuid() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[
                (
                    "mode-sets",
                    "a-set.json",
                    json!({
                        "name": "interfaceLevel",
                        "modes": ["base", "extra", {"name": "elevated", "uuid": "3f1c2b4a-9d5e-4c7a-8b1f-0a2d4e6f8a10"}],
                        "default": "base"
                    }),
                ),
                (
                    "mode-sets",
                    "b-remove.json",
                    json!({"op": "removeMode", "name": "interfaceLevel", "mode": "elevated"}),
                ),
                (
                    "mode-sets",
                    "c-add.json",
                    json!({"op": "addMode", "name": "interfaceLevel", "mode": "elevated"}),
                ),
            ],
        );
        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();
        let set = graph
            .mode_sets
            .iter()
            .find(|m| m.name == "interfaceLevel")
            .unwrap();
        assert_eq!(set.modes, vec!["base", "extra", "elevated"]);
        assert_eq!(graph.identity.mode_uuid("interfaceLevel", "elevated"), None);
    }

    #[test]
    fn extensions_mode_sets_op_only_fragment_is_not_schema_rejected() {
        // An op entry (no `modes`/`default`) would fail mode-set.schema.json's
        // `required` check if it were validated like a plain add — it must be
        // skipped by FragmentValidation::ModeSetAdds, not rejected.
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[(
                "mode-sets",
                "scale-tv.json",
                json!({"name": "scale", "op": "addMode", "mode": "tv"}),
            )],
        );

        let mut graph = make_graph();
        graph = graph.with_mode_sets(vec![crate::graph::ModeSetRecord {
            file: PathBuf::from("mode-sets/scale.json"),
            name: "scale".to_string(),
            modes: vec!["desktop".to_string(), "mobile".to_string()],
            default_mode: "desktop".to_string(),
        }]);
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();

        let scale = graph.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.modes, vec!["desktop", "mobile", "tv"]);
    }

    #[test]
    fn extensions_mode_sets_plain_adds_precede_ops_regardless_of_file_order() {
        // "addMode.json" sorts before "scale.json" by filename, but the plain
        // add for "scale" must still be applied before the op targeting it —
        // load_and_concat's partition (adds before ops) must win over
        // discovery's sorted-path order.
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[
                (
                    "mode-sets",
                    "addMode.json",
                    json!({"name": "scale", "op": "addMode", "mode": "tv"}),
                ),
                (
                    "mode-sets",
                    "scale.json",
                    json!({"name": "scale", "modes": ["desktop", "mobile"], "default": "desktop"}),
                ),
            ],
        );

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();

        let scale = graph.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.modes, vec!["desktop", "mobile", "tv"]);
    }

    fn replace_entries() -> Vec<(&'static str, &'static str, Value)> {
        vec![
            (
                "components",
                "button.json",
                json!({"op": "replace", "$id": "https://example.com/components/button",
                       "name": "button", "displayName": "Studio button",
                       "meta": {"category": "actions", "documentationUrl": "https://example.com"}}),
            ),
            (
                "fields",
                "hapticStyle.json",
                json!({"op": "replace", "name": "hapticStyle", "kind": "semantic",
                       "registry": null, "validation": "none",
                       "serialization": {"position": 9}, "required": true}),
            ),
            (
                "mode-sets",
                "scale.json",
                json!({"op": "replace", "name": "scale", "modes": ["tv"], "default": "tv"}),
            ),
        ]
    }

    #[test]
    fn op_replace_applies_the_entry_and_never_reaches_the_stored_records() {
        let dir = tempfile::tempdir().unwrap();
        let entries = replace_entries();
        let manifest_path = write_manifest_with_extensions(dir.path(), json!({}), &entries);
        let mut graph = make_graph().with_mode_sets(vec![crate::graph::ModeSetRecord {
            file: PathBuf::from("mode-sets/scale.json"),
            name: "scale".to_string(),
            modes: vec!["desktop".to_string()],
            default_mode: "desktop".to_string(),
        }]);
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();

        let button = graph
            .components
            .iter()
            .find(|c| c.name == "button")
            .unwrap();
        assert_eq!(button.raw["displayName"], "Studio button");
        assert!(button.raw.get("op").is_none(), "{}", button.raw);
        let field = graph
            .fields
            .iter()
            .find(|f| f.name == "hapticStyle")
            .unwrap();
        assert!(field.required);
        let scale = graph.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.modes, vec!["tv"]);
    }

    #[test]
    fn an_op_other_than_replace_on_a_component_or_field_is_rejected() {
        for (dir_name, file, mut body) in replace_entries().into_iter().take(2) {
            body["op"] = json!("remove");
            let dir = tempfile::tempdir().unwrap();
            let manifest_path =
                write_manifest_with_extensions(dir.path(), json!({}), &[(dir_name, file, body)]);
            let mut graph = make_graph();
            let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
            let err = apply_configured(&mut graph, &resolved)
                .unwrap_err()
                .to_string();
            assert!(
                err.contains("\"op\" must be \"replace\""),
                "{dir_name}: {err}"
            );
        }
    }

    #[test]
    fn a_replace_mode_set_is_applied_before_ops_whatever_the_file_order() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[
                (
                    "mode-sets",
                    "a-add-mode.json",
                    json!({"name": "scale", "op": "addMode", "mode": "wide"}),
                ),
                (
                    "mode-sets",
                    "b-replace.json",
                    json!({"op": "replace", "name": "scale", "modes": ["tv"], "default": "tv"}),
                ),
            ],
        );
        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();
        let scale = graph.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.modes, vec!["tv", "wide"]);
    }

    #[test]
    fn a_mode_set_with_a_foundation_namesake_is_a_shadow_unless_an_op_edits_it() {
        let mut g = TokenGraph::default();
        g.mode_sets.push(crate::graph::ModeSetRecord {
            file: "scale.json".into(),
            name: "scale".into(),
            modes: vec!["desktop".into()],
            default_mode: "desktop".into(),
        });
        let shadows = |entry: Value| {
            shadowed_artifacts(&g, &json!({ "extensions": { "modeSets": [entry] } }))
        };
        let shadow = Shadow {
            category: "modeSets",
            name: "scale".into(),
        };
        assert_eq!(shadows(json!({"name": "scale"})), vec![shadow.clone()]);
        assert_eq!(
            shadows(json!({"name": "scale", "op": "replace"})),
            vec![shadow]
        );
        assert!(shadows(json!({"name": "scale", "op": "addMode"})).is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn unreadable_extension_fragment_error_names_the_file() {
        // Regression: the read-error path must name the file, like the
        // parse-error path just below it does, so failures are diagnosable
        // among many `extensions/` files.
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_manifest_with_extensions(dir.path(), json!({}), &[]);
        let components_dir = dir.path().join("extensions").join("components");
        std::fs::create_dir_all(&components_dir).unwrap();
        let bogus = components_dir.join("unreadable.json");
        std::fs::write(&bogus, "{}").unwrap();
        std::fs::set_permissions(&bogus, std::fs::Permissions::from_mode(0o000)).unwrap();

        let mut graph = make_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        let err = apply_configured(&mut graph, &resolved).unwrap_err();

        // Restore permissions so the tempdir can be cleaned up.
        std::fs::set_permissions(&bogus, std::fs::Permissions::from_mode(0o644)).unwrap();

        assert!(err.to_string().contains("unreadable.json"));
    }

    /// #1759: override/remove target foundation relationships, so `apply_configured`
    /// must load them itself when the caller has not.
    #[test]
    fn relationship_override_and_remove_find_foundation_records() {
        let dir = tempfile::tempdir().unwrap();
        let rel_dir = dir.path().join("relationships");
        std::fs::create_dir_all(&rel_dir).unwrap();
        let rel = |uuid: &str| {
            json!({"scope": {"component": "button", "property": "x"},
                   "context": "c", "$ref": "btn-bg", "uuid": uuid})
        };
        std::fs::write(
            rel_dir.join("button.json"),
            json!([
                rel("aaaaaaaa-0000-4000-8000-000000000001"),
                rel("aaaaaaaa-0000-4000-8000-000000000002")
            ])
            .to_string(),
        )
        .unwrap();
        let mut over = rel("aaaaaaaa-0000-4000-8000-000000000001");
        over["context"] = json!("overridden");
        let manifest_path = write_manifest_with_extensions(
            dir.path(),
            json!({}),
            &[(
                "relationships",
                "ops.json",
                json!([
                    {"op": "override", "uuid": "aaaaaaaa-0000-4000-8000-000000000001", "value": over},
                    {"op": "remove", "uuid": "aaaaaaaa-0000-4000-8000-000000000002"}
                ]),
            )],
        );
        let mut graph = make_graph();
        let mut resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        resolved.relationships = Some(rel_dir);
        apply_configured(&mut graph, &resolved).unwrap();
        assert_eq!(graph.relationships.len(), 1);
        assert_eq!(graph.relationships[0].raw["context"], "overridden");
    }

    #[test]
    fn check_platform_identity_absent_field_is_noop() {
        let manifest = json!({"specVersion": "1.0.0-draft", "foundationVersion": "1.0.0"});
        let result = check_platform_identity(&manifest, &repo_schemas_root()).unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn check_platform_identity_known_id_is_noop() {
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "react-spectrum"
        });
        let result = check_platform_identity(&manifest, &repo_schemas_root()).unwrap();
        assert!(result.is_none(), "expected no warning, got: {result:?}");
    }

    #[test]
    fn check_platform_identity_unknown_id_returns_advisory() {
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "platform": "totally-not-a-real-platform"
        });
        let result = check_platform_identity(&manifest, &repo_schemas_root()).unwrap();
        let message = result.expect("expected an advisory message");
        assert!(message.contains("totally-not-a-real-platform"));
        assert!(message.contains("advisory only"));
    }

    /// spectrum-design-data-h890.27.10: `web-components-states.json` was moved out
    /// of the foundation registry (`packages/design-data/registry/platform-extensions/`)
    /// into `platforms/web-components/extensions/platform-extensions/` — confirm the
    /// real, migrated file is still discovered, schema-validated, and merged into the
    /// graph via the same cascade every other platform-extensions fragment uses.
    #[test]
    fn swc_web_components_states_extension_is_loaded_via_cascade() {
        let manifest_path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../platforms/web-components/manifest.json");
        let mut graph = real_tokens_graph();
        let resolved = resolved_with_manifest(manifest_path, repo_schemas_root());
        apply_configured(&mut graph, &resolved).unwrap();

        let record = graph
            .platform_extensions
            .iter()
            .find(|r| r.platform == "Web Components" && r.extends == "states")
            .expect("web-components-states.json extension present after migration");
        let term_ids: Vec<&str> = record
            .raw
            .get("extensions")
            .and_then(|v| v.as_array())
            .unwrap()
            .iter()
            .filter_map(|t| t.get("termId").and_then(|v| v.as_str()))
            .collect();
        assert!(term_ids.contains(&"hover"));
        assert!(term_ids.contains(&"focus"));
        assert!(term_ids.contains(&"disabled"));
        assert!(term_ids.contains(&"keyboard-focus"));
    }

    #[test]
    fn ios_manifest_merges_real_foundation_and_extensions() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let data = root.join("packages/design-data");
        let mut graph = TokenGraph::from_json_dir_with_catalogs(
            &data.join("tokens"),
            Some(&data.join("mode-sets")),
            Some(&data.join("components")),
        )
        .unwrap();
        graph = graph.with_relationships(
            TokenGraph::load_spec_relationships(&data.join("relationships")).unwrap(),
        );
        let blue_uuid = "3451c170-3e78-449b-86f2-8b7dbea24c1c";
        let foundation_blue = graph.resolve_alias_key(blue_uuid).unwrap().raw.clone();
        let resolved = resolved_with_manifest(
            root.join("platforms/ios/manifest.json"),
            repo_schemas_root(),
        );
        apply_configured(&mut graph, &resolved).unwrap();

        // iOS now ships the foundation seafoam value, so the manifest no longer overrides it.
        let teal = graph
            .resolve_alias_key("736e4768-7944-40ec-a412-4cd36299e03d")
            .unwrap();
        assert_eq!(teal.layer, crate::graph::Layer::Foundation);
        let radius = graph
            .resolve_alias_key("bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30")
            .unwrap();
        assert_eq!(radius.raw["value"], "8px");
        assert_eq!(radius.layer, crate::graph::Layer::Platform);
        let blue = graph.resolve_alias_key(blue_uuid).unwrap();
        assert_eq!(blue.raw, foundation_blue);
        assert_eq!(blue.raw["name"]["colorFamily"], "blue");
        assert_eq!(blue.raw["name"]["scaleIndex"], 900);
        assert_eq!(blue.raw["name"]["colorScheme"], "light");
        assert_eq!(blue.layer, crate::graph::Layer::Foundation);

        let accent = graph
            .tokens
            .values()
            .find(|t| {
                t.raw["name"]["property"] == "accent-background-color"
                    && t.raw["name"]["colorScheme"] == "dark"
                    && t.raw["name"]["contrast"] == "high"
                    && t.raw["name"]["state"] == json!(["default"])
            })
            .expect("high-contrast accent extension present");
        assert_eq!(accent.raw["value"], "rgba(86, 129, 255, 1)");
        assert_eq!(accent.layer, crate::graph::Layer::Platform);
        let component = graph
            .components
            .iter()
            .find(|c| c.name == "tab-bar-ios")
            .unwrap();
        assert_eq!(
            component.raw["options"]["labelPosition"]["default"],
            "bottom"
        );
        let guideline = graph
            .guidelines
            .iter()
            .find(|g| g.name == "tab-bar-ios")
            .unwrap();
        assert!(guideline.raw["documentBlocks"][0]["content"]
            .as_str()
            .unwrap()
            .contains("top-level navigation"));
        let relationship = graph
            .relationships
            .iter()
            .find(|r| {
                r.raw["scope"]["component"] == "tab-bar-ios"
                    && r.raw["scope"]["property"] == "background-color"
            })
            .unwrap();
        let target = relationship.raw["$ref"].as_str().unwrap();
        // The leaf is a seafoam palette record; which color scheme it lands on is not fixed.
        let leaf = graph
            .resolve_alias_key(target)
            .unwrap()
            .resolve_leaf(&graph)
            .raw["value"]
            .clone();
        assert!(leaf == "rgb(8, 134, 112)" || leaf == "rgb(9, 144, 120)");
        for (extends, mappings) in [
            (
                "states",
                vec![
                    ("hover", "highlighted"),
                    ("focus", "focused"),
                    ("disabled", "disabled"),
                    ("selected", "selected"),
                ],
            ),
            ("contrast", vec![("high", "increased")]),
        ] {
            let record = graph
                .platform_extensions
                .iter()
                .find(|r| r.platform == "iOS" && r.extends == extends)
                .unwrap();
            for (term, platform_term) in mappings {
                assert!(record.raw["extensions"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|entry| {
                        entry["termId"] == term && entry["platformTerm"] == platform_term
                    }));
            }
        }
    }

    /// The real foundation component catalog, which the incubating platforms'
    /// `extensions/implementations/` fragments target.
    fn real_components() -> Vec<crate::graph::ComponentRecord> {
        TokenGraph::load_spec_components(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/components"),
        )
        .unwrap()
    }

    /// The real foundation tokens, components and relationships. The web-components manifest
    /// filters by real token name keys and removes real relationship records.
    fn real_tokens_graph() -> TokenGraph {
        let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data");
        TokenGraph::from_json_dir(&data.join("tokens"))
            .unwrap()
            .with_components(real_components())
            .with_relationships(
                TokenGraph::load_spec_relationships(&data.join("relationships")).unwrap(),
            )
    }

    fn button_rows(graph: &TokenGraph) -> Vec<Value> {
        graph
            .components
            .iter()
            .find(|c| c.name == "button")
            .and_then(|c| c.raw.get("implementations"))
            .and_then(|v| v.as_array())
            .cloned()
            .expect("button has implementations")
    }

    /// h890.29: each incubating platform's seeded `extensions/implementations/`
    /// refines its own foundation default in place — stamping the owner and, for
    /// SWC gen2, adding `package` alongside `importPath` — without duplicating or
    /// dropping the other implementation's row.
    #[test]
    fn incubating_platforms_refine_their_own_implementation_rows() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../platforms");

        let mut graph = real_tokens_graph();
        let resolved = resolved_with_manifest(
            root.join("web-components/manifest.json"),
            repo_schemas_root(),
        );
        apply_configured(&mut graph, &resolved).unwrap();
        assert_eq!(
            button_rows(&graph),
            vec![
                json!({"platform": "web", "componentName": "Button", "package": "@react-spectrum/s2"}),
                json!({
                    "platform": "web",
                    "componentName": "Button",
                    "package": "@adobe/spectrum-wc",
                    "importPath": "@adobe/spectrum-wc/components/button",
                    "notes": "Spectrum 2 web component custom element: swc-button.",
                    "implementation": "web-components"
                }),
            ]
        );

        let mut graph = real_tokens_graph();
        let resolved = resolved_with_manifest(
            root.join("react-spectrum/manifest.json"),
            repo_schemas_root(),
        );
        apply_configured(&mut graph, &resolved).unwrap();
        let rows = button_rows(&graph);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["implementation"], "react-spectrum");
        assert_eq!(rows[0]["package"], "@react-spectrum/s2");
        assert!(rows[1].get("implementation").is_none());
    }

    #[test]
    fn embedded_snapshot_validates_ejected_implementation_fragments() {
        let project = tempfile::tempdir().unwrap();
        let root = project.path().join("embedded");
        crate::data_source::embedded::materialize_to(&root).unwrap();

        let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../platforms/react-spectrum");
        let manifest_path = project.path().join("manifest.json");
        std::fs::copy(source.join("manifest.json"), &manifest_path).unwrap();
        std::fs::copy(
            source.join("include-names.json"),
            project.path().join("include-names.json"),
        )
        .unwrap();
        let fragments = project.path().join("extensions/implementations");
        std::fs::create_dir_all(&fragments).unwrap();
        for entry in std::fs::read_dir(source.join("extensions/implementations")).unwrap() {
            let entry = entry.unwrap();
            std::fs::copy(entry.path(), fragments.join(entry.file_name())).unwrap();
        }

        let components =
            TokenGraph::load_spec_components(&root.join("packages/design-data/components"))
                .unwrap();
        let data = root.join("packages/design-data");
        let mut graph = TokenGraph::from_json_dir(&data.join("tokens"))
            .unwrap()
            .with_components(components)
            .with_relationships(
                TokenGraph::load_spec_relationships(&data.join("relationships")).unwrap(),
            );
        let resolved = resolved_with_manifest(
            manifest_path,
            root.join("packages/design-data-spec/schemas"),
        );
        apply_configured(&mut graph, &resolved).unwrap();
        let rows = button_rows(&graph);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["implementation"], "react-spectrum");
        assert_eq!(rows[0]["package"], "@react-spectrum/s2");
        assert!(rows[1].get("implementation").is_none());

        let invalid_fragment = fragments.join("invalid.json");
        std::fs::write(
            &invalid_fragment,
            json!({
                "component": "button",
                "implementations": [{"platform": "web", "package": "@react-spectrum/s2"}]
            })
            .to_string(),
        )
        .unwrap();
        let error = apply_configured(&mut graph, &resolved)
            .unwrap_err()
            .to_string();
        assert!(
            error.contains(&invalid_fragment.display().to_string()),
            "{error}"
        );
        assert!(error.contains("failed schema validation"), "{error}");
        assert!(error.contains("componentName"), "{error}");
    }

    #[test]
    fn an_extension_with_a_foundation_namesake_is_a_shadow() {
        use crate::graph::{ComponentRecord, Layer, VisualRecord};
        let mut g = TokenGraph::default();
        g.components.push(ComponentRecord {
            name: "button".into(),
            file: "button.json".into(),
            raw: json!({ "name": "button" }),
            layer: Layer::Foundation,
        });
        g.visuals.push(VisualRecord {
            component: "badge".into(),
            file: "badge.json".into(),
            raw: json!({}),
            layer: Layer::Foundation,
        });
        let manifest = json!({ "extensions": {
            "components": [{ "name": "button" }, { "name": "tab-bar-ios" }],
            "visuals": [{ "file": "x.json", "recipe": { "component": "badge" } },
                        { "file": "y.json", "recipe": { "component": "status-light" } }]
        } });
        assert_eq!(
            shadowed_artifacts(&g, &manifest),
            vec![
                Shadow {
                    category: "components",
                    name: "button".into()
                },
                Shadow {
                    category: "visuals",
                    name: "badge".into()
                },
            ]
        );
        assert!(shadowed_artifacts(&g, &json!({})).is_empty());
    }

    mod non_embedded {
        fn icon_graph() -> crate::graph::TokenGraph {
            let mut g = crate::graph::TokenGraph::from_pairs(vec![(
                "t".into(),
                std::path::PathBuf::from("t.json"),
                serde_json::json!({
                    "name": {"icon": "zz-ic", "property": "size-100"},
                    "value": "1px",
                    "uuid": "11111111-1111-4111-8111-111111111111"
                }),
            )]);
            g.set_registry(crate::registry::test_registry_with(
                "icon-terms",
                serde_json::json!({"id": "zz-ic", "tokenName": "zz-icon-long"}),
            ));
            g
        }

        #[test]
        fn applied_names_read_the_graph_registry() {
            let g = icon_graph();
            let (tokens, _) = super::applied_names(&g, &g);
            assert_eq!(tokens, ["zz-icon-long-size-100"]);
        }
    }

    /// `validate-manifest` and `diagnoseManifest` report MANIFEST-020 for every kind of bad
    /// lifecycle override, and stay silent for a good one (a replacement the manifest adds, a
    /// list with a comment).
    #[test]
    fn diagnose_manifest_reports_override_lifecycle() {
        const A: &str = "3a1c0000-0000-4000-8000-0000000000a1";
        const B: &str = "3a1c0000-0000-4000-8000-0000000000b2";
        const ADDED: &str = "3a1c0000-0000-4000-8000-0000000000e5";
        let tok = |name: &str, uuid: &str| {
            (
                uuid.to_string(),
                PathBuf::from("t.json"),
                json!({ "name": { "property": name }, "value": "1px", "uuid": uuid }),
            )
        };
        let graph = TokenGraph::from_pairs(vec![tok("a", A), tok("b", B)]);
        let report = |overrides: Value| {
            let m = json!({ "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
                "platform": "p", "overrides": overrides,
                "extensions": { "tokens": [{ "name": { "property": "added" },
                    "value": "2px", "uuid": ADDED }] } });
            diagnose_manifest(&graph, &m, &PinCheck::Skipped { reason: "t".into() })
                .diagnostics
                .into_iter()
                .filter(|d| d.code == "MANIFEST-020")
                .map(|d| d.severity)
                .collect::<Vec<_>>()
        };
        use crate::report::Severity::{Error, Warning};
        assert_eq!(
            report(json!([{ "target": A, "replacedBy": B }])),
            vec![Error]
        );
        assert_eq!(
            report(json!([{ "target": A, "deprecatedIn": "1", "replacedBy":
                "3a1c0000-0000-4000-8000-0000000000ff" }])),
            vec![Error]
        );
        assert_eq!(
            report(json!([{ "target": "none", "deprecatedIn": "1" }])),
            vec![Error]
        );
        // a replacement the manifest adds is fine
        assert!(
            report(json!([{ "target": A, "deprecatedIn": "1", "replacedBy": ADDED }])).is_empty()
        );
        // a replacement another override deprecates is a warning
        assert_eq!(
            report(json!([
                { "target": A, "deprecatedIn": "1", "replacedBy": B },
                { "target": B, "deprecatedIn": "1", "replacedBy": ADDED }
            ])),
            vec![Warning]
        );
        assert!(report(json!([{ "target": A, "deprecatedIn": "1", "replacedBy": B }])).is_empty());
    }
}
