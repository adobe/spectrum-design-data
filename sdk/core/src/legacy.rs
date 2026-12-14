// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Legacy output generator: converts cascade-format `.tokens.json` arrays back
//! to the legacy Spectrum token file format (JSON objects with optional `sets`).
//!
//! This is the inverse of [`crate::migrate`] and produces output compatible
//! with `@adobe/spectrum-tokens` consumers that have not yet migrated to the
//! cascade format.
//!
//! # Format transformation
//!
//! **Cascade tokens for the same property with mode set variants:**
//! ```json
//! [
//!   { "name": { "property": "overlay-opacity", "colorScheme": "light" }, "value": "0.4", "uuid": "aaa" },
//!   { "name": { "property": "overlay-opacity", "colorScheme": "dark" },  "value": "0.6", "uuid": "bbb" }
//! ]
//! ```
//!
//! **Legacy output:**
//! ```json
//! {
//!   "overlay-opacity": {
//!     "$schema": ".../color-set.json",
//!     "sets": {
//!       "light": { "value": "0.4", "uuid": "aaa" },
//!       "dark":  { "value": "0.6", "uuid": "bbb" }
//!     }
//!   }
//! }
//! ```
//!
//! `$ref` values are denormalized back to `value: "{target}"` alias syntax.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::Path;

use serde_json::{Map, Value};

use crate::discovery::discover_json_files;
use crate::naming::extract_legacy_key_in;
use crate::registry::RegistryData;
use crate::CoreError;

// ── Schema URL constants ──────────────────────────────────────────────────────

const COLOR_SET_SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/color-set.json";
const SCALE_SET_SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/scale-set.json";
const COLOR_SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/color.json";
const DIMENSION_SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json";
const ALIAS_SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/alias.json";

/// Fields that belong on the outer token entry (hoisted from mode entries when
/// they are identical across all modes).
///
/// `lifecycle` is the cascade-format nested lifecycle object (see
/// `normalize_lifecycle_for_legacy`, which converts it to flat legacy fields
/// after hoisting); it is compared/copied as a whole `Value::Object` here, so
/// hoisting occurs only when every mode entry's `lifecycle` object is identical.
const OUTER_LIFECYCLE_FIELDS: &[&str] = &["lifecycle", "private", "description"];

// ── Summary ───────────────────────────────────────────────────────────────────

/// Summary statistics from a legacy-output run.
#[derive(Debug, Default)]
pub struct LegacySummary {
    /// Number of cascade source files processed.
    pub files_processed: usize,
    /// Number of legacy output files written.
    pub files_written: usize,
    /// Total legacy token entries produced.
    pub tokens_produced: usize,
    /// Number of set tokens reconstructed.
    pub sets_reconstructed: usize,
    /// Number of flat tokens passed through.
    pub flat_tokens: usize,
}

// ── Public API ────────────────────────────────────────────────────────────────

/// Convert all cascade `.tokens.json` files in `input_dir` and write legacy
/// `*.json` token files to `output_dir`. Output files use the same stem as
/// the input file.
pub fn convert_dir(input_dir: &Path, output_dir: &Path) -> Result<LegacySummary, CoreError> {
    let (registry, registry_warnings) = RegistryData::for_tokens_root(input_dir);
    crate::graph::report_registry_warnings(&registry_warnings);
    let registry = &*registry;
    std::fs::create_dir_all(output_dir)?;
    let mut summary = LegacySummary::default();

    // Pass 1: read all cascade files and build a global UUID → property-name map
    // so that cross-file `replaced_by` references resolve to `renamed`.
    let mut input_paths = discover_json_files(input_dir)?;
    // CTRs live in a sibling `relationships/` directory (see relationship-format.md
    // — `packages/design-data/relationships/` is a top-level sibling of `tokens/`,
    // not nested inside it), so the moon `legacy-output` task's `./tokens` input
    // never reaches them without this. Include them here so a CTR's `legacyKey`
    // can actually surface in legacy output.
    if let Some(relationships_dir) = input_dir.parent().map(|p| p.join("relationships")) {
        if relationships_dir.is_dir() {
            input_paths.extend(discover_json_files(&relationships_dir)?);
        }
    }
    let mut all_files: Vec<(std::path::PathBuf, Value)> = Vec::new();
    let mut global_uuid_to_name: HashMap<String, String> = HashMap::new();

    for input_path in input_paths {
        let text = std::fs::read_to_string(&input_path)?;
        let value: Value = serde_json::from_str(&text)?;
        if let Some(arr) = value.as_array() {
            global_uuid_to_name.extend(index_uuid_names(registry, arr));
        }
        all_files.push((input_path, value));
    }

    // Pass 2: convert each file using the global map.
    for (input_path, value) in &all_files {
        let Some(arr) = value.as_array() else {
            continue;
        };

        let legacy = convert_array_in(registry, arr, &mut summary, &global_uuid_to_name)?;
        if legacy.is_empty() {
            continue;
        }

        // Output file: strip `.tokens.json` or just `.json` → same stem + `.json`.
        let out_path = output_dir.join(legacy_filename(input_path));
        let out_text = serde_json::to_string_pretty(&Value::Object(legacy))?;
        std::fs::write(&out_path, out_text + "\n")?;

        summary.files_processed += 1;
        summary.files_written += 1;
    }

    Ok(summary)
}

/// Convert a single in-memory cascade array — e.g. a `TokenGraph` with a
/// platform manifest cascade already applied — into one combined legacy
/// token map, keyed by legacy slug.
///
/// Unlike [`convert_dir`], this takes the array directly instead of reading
/// `.tokens.json` files from disk, and produces one map rather than one file
/// per input file — the shape a single published "resolved snapshot" needs
/// (e.g. tokentool's `generate-source-code --input`). The UUID → name index
/// used for `$ref`/`replaced_by` resolution is built from `arr` itself.
pub fn convert_records(arr: &[Value]) -> Result<(Map<String, Value>, LegacySummary), CoreError> {
    let registry = RegistryData::embedded();
    let global_uuid_to_name = index_uuid_names(registry, arr);
    let mut summary = LegacySummary::default();
    let legacy = convert_array_in(registry, arr, &mut summary, &global_uuid_to_name)?;
    summary.files_processed = 1;
    summary.files_written = 1;
    Ok((legacy, summary))
}

/// Convert a loaded (and optionally platform-cascaded) [`TokenGraph`] into one
/// combined legacy token map.
///
/// Contrast-variant records share a `legacyKey` + `colorScheme` with their
/// regular-contrast sibling, and [`convert_records`] groups sets by
/// colorScheme/scale only, so non-default contrast records are skipped until
/// legacy output learns a contrast set-dimension (spectrum-design-data-h890.17).
pub fn convert_graph(
    graph: &crate::graph::TokenGraph,
) -> Result<(Map<String, Value>, LegacySummary), CoreError> {
    let (files, summary) = convert_graph_files(graph)?;
    let mut combined = Map::new();
    for (_, legacy) in files {
        combined.extend(legacy);
    }
    Ok((combined, summary))
}

/// Legacy token maps keyed by output filename.
pub type LegacyByFile = BTreeMap<String, Map<String, Value>>;

/// Convert a graph into legacy token maps keyed by output filename.
///
/// Uses the same source-file grouping, cross-file reference index, and filename
/// normalization as [`convert_dir`], excluding non-default contrast records as
/// [`convert_graph`] does. Synthetic relationship lookup tokens are not exported:
/// the original relationship records supply their complete mode sets instead.
pub fn convert_graph_by_file(
    graph: &crate::graph::TokenGraph,
) -> Result<(LegacyByFile, LegacySummary), CoreError> {
    let (files, summary) = convert_graph_files(graph)?;
    let output = files
        .into_iter()
        .map(|(path, legacy)| (legacy_filename(&path), legacy))
        .collect();
    Ok((output, summary))
}

type LegacyFiles = Vec<(std::path::PathBuf, Map<String, Value>)>;

/// Drop the in-memory `overriddenBy` / `overriddenFrom` markers a platform override
/// adds; legacy output never carries them.
pub fn strip_override_provenance(raw: &Value) -> Value {
    let mut v = raw.clone();
    if let Some(m) = v.as_object_mut() {
        m.remove("overriddenBy");
        m.remove("overriddenFrom");
    }
    v
}

fn convert_graph_files(
    graph: &crate::graph::TokenGraph,
) -> Result<(LegacyFiles, LegacySummary), CoreError> {
    let registry = graph.registry();
    let is_default_contrast = |v: &Value| {
        v.get("name")
            .and_then(|n| n.as_object())
            .is_none_or(|n| !n.contains_key("contrast"))
    };
    // Convert per source file (as `convert_dir` does): set grouping is scoped
    // to a file, so merging every file into one array changes which sets form.
    let mut by_file: std::collections::BTreeMap<std::path::PathBuf, Vec<(usize, Value)>> =
        std::collections::BTreeMap::new();
    for t in graph.tokens.values() {
        by_file
            .entry(t.file.clone())
            .or_default()
            .push((t.index, strip_override_provenance(&t.raw)));
    }
    for r in &graph.relationships {
        by_file
            .entry(r.file.clone())
            .or_default()
            .push((r.index, r.raw.clone()));
    }

    let mut files: Vec<(std::path::PathBuf, Vec<Value>)> = Vec::new();
    for (path, mut rows) in by_file {
        rows.sort_by_key(|(i, _)| *i);
        files.push((
            path,
            rows.into_iter()
                .map(|(_, v)| v)
                .filter(is_default_contrast)
                .collect::<Vec<_>>(),
        ));
    }

    let mut global_uuid_to_name = HashMap::new();
    for (_, arr) in &files {
        global_uuid_to_name.extend(index_uuid_names(registry, arr));
    }
    let mut summary = LegacySummary::default();
    let mut output = Vec::new();
    for (path, arr) in &files {
        let legacy = convert_array_in(registry, arr, &mut summary, &global_uuid_to_name)?;
        if legacy.is_empty() {
            continue;
        }
        summary.files_processed += 1;
        summary.files_written += 1;
        output.push((path.clone(), legacy));
    }
    Ok((output, summary))
}

fn legacy_filename(path: &Path) -> String {
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("tokens");
    let stem = name
        .strip_suffix(".tokens.json")
        .or_else(|| name.strip_suffix(".json"))
        .unwrap_or(name);
    format!("{stem}.json")
}

/// Build the UUID/conceptId → legacy-name index used to resolve `$ref` and
/// `replaced_by` targets, over every named token or CTR in `arr`.
///
/// Shared by [`convert_dir`]'s cross-file pass-1 (accumulated across files)
/// and [`convert_records`] (a single already-combined array).
fn index_uuid_names(registry: &RegistryData, arr: &[Value]) -> HashMap<String, String> {
    let mut global_uuid_to_name = HashMap::new();
    for item in arr {
        let Some(obj) = item.as_object() else {
            continue;
        };
        let adapted = if !obj.contains_key("name") && obj.contains_key("scope") {
            ctr_to_legacy_token(obj)
        } else {
            None
        };
        let tok = adapted.as_ref().unwrap_or(obj);

        let name = tok
            .get("name")
            .and_then(|n| extract_legacy_key_in(registry, n));
        if let Some(name) = name {
            if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                global_uuid_to_name.insert(uuid.to_string(), name.clone());
            }
            if let Some(concept_id) = tok.get("conceptId").and_then(|v| v.as_str()) {
                global_uuid_to_name.insert(concept_id.to_string(), name.clone());
            }
        }
    }
    global_uuid_to_name
}

/// Convert a single cascade token to a legacy entry value.
///
/// Accepts both object-name tokens and string-name (SPEC-017 escape-hatch) tokens.
/// Returns `None` only when the token has no recognizable `name` field.
///
/// Used directly in tests; `convert_dir` calls this internally via `convert_array`.
pub fn convert_token(token: &Map<String, Value>) -> Option<(String, Value)> {
    // No uuid_to_name map available in this single-token API; any UUID $ref
    // is wrapped verbatim.  Use convert_dir for full UUID→name resolution.
    let empty: HashMap<String, String> = HashMap::new();
    let registry = RegistryData::embedded();
    let key = token
        .get("name")
        .and_then(|n| extract_legacy_key_in(registry, n))?;
    let entry = build_flat_entry(registry, token, &empty);
    Some((key, entry))
}

// ── Roundtrip verification ────────────────────────────────────────────────────

/// A semantic difference found between a generated legacy file and its reference.
#[derive(Debug, PartialEq)]
pub struct VerifyDifference {
    /// Name of the file being compared (stem only, e.g. `"layout"`).
    pub file: String,
    /// The token property name where the difference was found.
    pub token: String,
    /// Human-readable description of the difference.
    pub detail: String,
}

/// Run a full legacy → cascade → legacy roundtrip on `legacy_src` and compare
/// the output semantically against the original source.
///
/// Lifecycle hoisting (e.g. `deprecated` moving from mode entries to the outer
/// token level) is treated as equivalent — the comparison normalizes both sides
/// before diffing so these structural-but-not-semantic changes do not produce
/// false positives.
///
/// Returns a list of meaningful differences. An empty `Vec` means the roundtrip
/// is clean. Returns `Err` only on I/O or parse failures.
pub fn roundtrip_verify(legacy_src: &Path) -> Result<Vec<VerifyDifference>, CoreError> {
    let cascade_tmp = tempfile::tempdir()?;
    let legacy_tmp = tempfile::tempdir()?;
    crate::migrate::convert_dir(legacy_src, cascade_tmp.path())?;
    convert_dir(cascade_tmp.path(), legacy_tmp.path())?;
    verify_against_reference(legacy_tmp.path(), legacy_src)
}

/// Regenerate legacy files from a cascade source directory and compare
/// semantically against a committed reference legacy directory.
///
/// Equivalent to running `design-data migrate legacy-output` into a temp dir
/// and then comparing the output against `reference_legacy_dir` with the same
/// semantic normalization as [`roundtrip_verify`].
///
/// Returns an empty `Vec` when the cascade and reference are in sync. Returns
/// `Err` only on I/O or parse failures.
pub fn legacy_output_verify(
    cascade_dir: &Path,
    reference_legacy_dir: &Path,
) -> Result<Vec<VerifyDifference>, CoreError> {
    let legacy_tmp = tempfile::tempdir()?;
    convert_dir(cascade_dir, legacy_tmp.path())?;
    verify_against_reference(legacy_tmp.path(), reference_legacy_dir)
}

/// Compare a directory of generated legacy files against a reference directory.
///
/// For each `.json` file in `reference_dir`, finds the matching file in
/// `output_dir` and compares token entries semantically. Lifecycle fields
/// (`deprecated`, `deprecated_comment`, `renamed`) are normalized — a field
/// present only at the outer level in one side and only in all mode entries in
/// the other is treated as equivalent.
pub fn verify_against_reference(
    output_dir: &Path,
    reference_dir: &Path,
) -> Result<Vec<VerifyDifference>, CoreError> {
    let mut diffs = Vec::new();

    for ref_path in discover_json_files(reference_dir)? {
        let stem = ref_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("unknown")
            .to_string();

        let out_path = output_dir.join(format!("{stem}.json"));
        if !out_path.exists() {
            diffs.push(VerifyDifference {
                file: stem.clone(),
                token: String::new(),
                detail: format!("file {stem}.json missing from output"),
            });
            continue;
        }

        let ref_text = std::fs::read_to_string(&ref_path)?;
        let out_text = std::fs::read_to_string(&out_path)?;
        let ref_obj: Map<String, Value> = serde_json::from_str::<Value>(&ref_text)
            .map_err(|e| CoreError::ParseError(format!("{stem}.json (reference): {e}")))?
            .as_object()
            .cloned()
            .ok_or_else(|| {
                CoreError::ParseError(format!("{stem}.json (reference): not an object"))
            })?;
        let out_obj: Map<String, Value> = serde_json::from_str::<Value>(&out_text)
            .map_err(|e| CoreError::ParseError(format!("{stem}.json (output): {e}")))?
            .as_object()
            .cloned()
            .ok_or_else(|| CoreError::ParseError(format!("{stem}.json (output): not an object")))?;

        // Tokens present in reference but missing from output.
        for key in ref_obj.keys() {
            if !out_obj.contains_key(key.as_str()) {
                diffs.push(VerifyDifference {
                    file: stem.clone(),
                    token: key.clone(),
                    detail: "token missing from output".into(),
                });
            }
        }

        // Tokens present in output but not in reference.
        for key in out_obj.keys() {
            if !ref_obj.contains_key(key.as_str()) {
                diffs.push(VerifyDifference {
                    file: stem.clone(),
                    token: key.clone(),
                    detail: "extra token in output not present in reference".into(),
                });
            }
        }

        // Semantic comparison of tokens present in both.
        for (key, ref_entry) in &ref_obj {
            let Some(out_entry) = out_obj.get(key) else {
                continue; // already reported above
            };
            let entry_diffs = compare_token_entries(key, ref_entry, out_entry);
            for detail in entry_diffs {
                diffs.push(VerifyDifference {
                    file: stem.clone(),
                    token: key.clone(),
                    detail,
                });
            }
        }
    }

    Ok(diffs)
}

/// Compare two legacy token entries semantically.
/// Returns a list of difference descriptions (empty = equivalent).
///
/// Lifecycle hoisting is normalized: fields that appear only at the outer level
/// on one side but consistently in all mode entries on the other are treated as
/// equivalent.
fn compare_token_entries(name: &str, reference: &Value, output: &Value) -> Vec<String> {
    let _ = name;
    let mut diffs = Vec::new();

    let (Some(ref_obj), Some(out_obj)) = (reference.as_object(), output.as_object()) else {
        if reference != output {
            diffs.push(format!("value mismatch: {reference:?} vs {output:?}"));
        }
        return diffs;
    };

    // Compare $schema.
    if ref_obj.get("$schema") != out_obj.get("$schema") {
        diffs.push(format!(
            "$schema mismatch: {:?} vs {:?}",
            ref_obj.get("$schema"),
            out_obj.get("$schema")
        ));
    }

    // Compare uuid (outer set-level).
    if ref_obj.get("uuid") != out_obj.get("uuid") {
        diffs.push(format!(
            "uuid mismatch: {:?} vs {:?}",
            ref_obj.get("uuid"),
            out_obj.get("uuid")
        ));
    }

    // Compare component.
    if ref_obj.get("component") != out_obj.get("component") {
        diffs.push(format!(
            "component mismatch: {:?} vs {:?}",
            ref_obj.get("component"),
            out_obj.get("component")
        ));
    }

    // Compare value/alias for flat tokens.
    if ref_obj.get("value") != out_obj.get("value") {
        diffs.push(format!(
            "value mismatch: {:?} vs {:?}",
            ref_obj.get("value"),
            out_obj.get("value")
        ));
    }

    // Normalize and compare lifecycle fields, tolerating hoisting differences.
    // "Effective" value = outer field if present, else the consistent value
    // across all mode entries (if any).
    const LIFECYCLE: &[&str] = &[
        "deprecated",
        "deprecated_comment",
        "renamed",
        "private",
        "description",
    ];
    for field in LIFECYCLE {
        let ref_eff = effective_lifecycle_value(ref_obj, field);
        let out_eff = effective_lifecycle_value(out_obj, field);
        if ref_eff != out_eff {
            diffs.push(format!("{field} mismatch: {ref_eff:?} vs {out_eff:?}"));
        }
    }

    // Compare sets structure (modes and all per-mode fields).
    match (ref_obj.get("sets"), out_obj.get("sets")) {
        (Some(ref_sets), Some(out_sets)) => {
            let ref_sets = ref_sets.as_object();
            let out_sets = out_sets.as_object();
            if let (Some(ref_sets), Some(out_sets)) = (ref_sets, out_sets) {
                for mode in ref_sets.keys() {
                    let Some(out_mode) = out_sets.get(mode.as_str()) else {
                        diffs.push(format!("sets.{mode} missing from output"));
                        continue;
                    };
                    let ref_mode = &ref_sets[mode];
                    // Fields compared directly (not subject to hoisting).
                    for field in &["value", "uuid", "$schema"] {
                        if ref_mode.get(*field) != out_mode.get(*field) {
                            diffs.push(format!(
                                "sets.{mode}.{field} mismatch: {:?} vs {:?}",
                                ref_mode.get(*field),
                                out_mode.get(*field)
                            ));
                        }
                    }
                    // Per-mode lifecycle fields — normalized for hoisting.
                    // A field present in a reference mode but absent in the output mode is
                    // acceptable if the output token's outer level carries the same value
                    // (hoisting occurred during conversion). This mirrors the outer-level
                    // effective_lifecycle_value normalization.
                    for field in LIFECYCLE {
                        let ref_val = ref_mode.as_object().and_then(|m| m.get(*field));
                        let out_val = out_mode.as_object().and_then(|m| m.get(*field));
                        if ref_val == out_val {
                            continue;
                        }
                        // Allow hoisting: ref has field in mode, output hoisted it to outer.
                        if out_val.is_none() && out_obj.get(*field) == ref_val {
                            continue;
                        }
                        diffs.push(format!(
                            "sets.{mode}.{field} mismatch: {ref_val:?} vs {out_val:?}"
                        ));
                    }
                }
                for mode in out_sets.keys() {
                    if !ref_sets.contains_key(mode.as_str()) {
                        diffs.push(format!("sets.{mode} extra in output"));
                    }
                }
            }
        }
        (None, None) => {}
        (Some(_), None) => diffs.push("sets present in reference but missing from output".into()),
        (None, Some(_)) => diffs.push("sets present in output but missing from reference".into()),
    }

    diffs
}

/// Return the "effective" value of a lifecycle field for a token entry,
/// normalizing hoisting: if the field is absent at the outer level but
/// present consistently across all mode entries, that consistent value is
/// returned.
fn effective_lifecycle_value<'a>(entry: &'a Map<String, Value>, field: &str) -> Option<&'a Value> {
    // Outer level wins if present.
    if let Some(v) = entry.get(field) {
        return Some(v);
    }
    // Fall back to consistent value across all mode entries.
    let sets = entry.get("sets")?.as_object()?;
    let mut iter = sets.values().filter_map(|v| v.as_object()?.get(field));
    let first = iter.next()?;
    if iter.all(|v| v == first) {
        Some(first)
    } else {
        None
    }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/// Convert a cascade array to a legacy object map.
///
/// Tokens that share a `name.property` and differ only by a **single** mode set
/// key are grouped into a `color-set` or `scale-set` entry. Tokens with no
/// recognized mode set key are emitted as flat entries.
///
/// Returns `Err(CoreError::MultiModeSetToken)` if any property group has
/// tokens spread across more than one mode set (e.g. colorScheme × scale).
/// The legacy format has no representation for such combinations; emitting a
/// partial output would silently discard data.
fn convert_array_in(
    registry: &RegistryData,
    arr: &[Value],
    summary: &mut LegacySummary,
    global_uuid_to_name: &HashMap<String, String>,
) -> Result<Map<String, Value>, CoreError> {
    // Component/Token Relationships (CTRs) have no `name` field; adapt them into
    // synthetic cascade tokens up front and keep them alive here so the grouping
    // loop below can borrow them just like ordinary array elements. A CTR with no
    // `legacyKey` (relationship-only or net-new) adapts to `None` and is dropped.
    let mut ctr_arena: Vec<Map<String, Value>> = Vec::new();
    let mut candidates: Vec<&Map<String, Value>> = Vec::new();

    for item in arr {
        let Some(obj) = item.as_object() else {
            continue;
        };
        if obj.contains_key("name") {
            candidates.push(obj);
        } else if obj.contains_key("scope") {
            if let Some(adapted) = ctr_to_legacy_token(obj) {
                ctr_arena.push(adapted);
            }
        }
    }
    // ponytail: CTRs are always appended after ordinary tokens here, so within a
    // property group they sort after any named-token siblings from the same file
    // rather than preserving `arr`'s original interleaving. Safe today because
    // relationships/*.json files hold only CTRs and tokens/*.tokens.json files
    // hold only named tokens — the two shapes never share a file. If that ever
    // changes, interleave by original index instead of two-pass push+extend.
    candidates.extend(ctr_arena.iter());

    // Group tokens by property name, preserving document order via BTreeMap.
    let mut groups: BTreeMap<String, Vec<&Map<String, Value>>> = BTreeMap::new();

    for tok in candidates {
        if tok.get("excludeFromLegacy").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        // extract_legacy_key handles both object names (decomposed or thin) and
        // string names (SPEC-017 escape hatch).
        let Some(key) = tok
            .get("name")
            .and_then(|n| extract_legacy_key_in(registry, n))
        else {
            continue;
        };
        groups.entry(key).or_default().push(tok);
    }

    let mut out = Map::new();

    for (property, tokens) in groups {
        if tokens.is_empty() {
            continue;
        }

        // Collect ALL distinct mode set keys present across this property group.
        let dim_keys = collect_mode_set_keys(&tokens);

        if dim_keys.len() > 1 {
            return Err(CoreError::MultiModeSetToken(property));
        }

        let mut entry = if let Some(dim) = dim_keys.into_iter().next() {
            let result = build_set_entry(
                registry,
                &property,
                &tokens,
                dim,
                summary,
                global_uuid_to_name,
            );
            summary.sets_reconstructed += 1;
            result
        } else {
            // No mode set key → flat entry (use first token, base/default variant).
            summary.flat_tokens += 1;
            build_flat_entry(registry, tokens[0], global_uuid_to_name)
        };

        // Convert cascade lifecycle fields to legacy format.
        if let Some(obj) = entry.as_object_mut() {
            normalize_lifecycle_for_legacy(obj, global_uuid_to_name);
        }

        summary.tokens_produced += 1;
        out.insert(property, entry);
    }

    Ok(out)
}

/// Adapt a Component/Token Relationship (CTR) record into a synthetic cascade
/// token object, so the existing name-extraction and set-reconstruction
/// machinery (`extract_legacy_key`, `resolve_owner_component`,
/// `collect_mode_set_keys`, `build_set_entry`/`build_flat_entry`) can process
/// it unchanged.
///
/// A CTR has no `name` object — it has `scope` (`component`/`part`/`property`/
/// `options`) plus a top-level `legacyKey`/`setUuid`/`setSchema` (camelCase,
/// per `relationship.schema.json`) rather than the cascade token's nested
/// `name.legacyKey`, `conceptId`, and `set_schema`. This function bridges
/// that gap; everything downstream stays untouched.
///
/// Returns `None` when the CTR carries no `legacyKey` — relationship-only and
/// net-new CTRs have no legacy counterpart and are filtered out here.
fn ctr_to_legacy_token(rel: &Map<String, Value>) -> Option<Map<String, Value>> {
    let legacy_key = rel.get("legacyKey").and_then(|v| v.as_str())?;
    if legacy_key.is_empty() {
        return None;
    }

    let scope = rel.get("scope").and_then(|v| v.as_object());

    // The legacy token name cannot express an any-of (proposal 017): a record that uses one
    // has no legacy counterpart and must not carry a `legacyKey`.
    if scope
        .and_then(|s| s.get("options"))
        .and_then(Value::as_object)
        .is_some_and(|o| crate::scope::variants(o).len() > 1)
    {
        return None;
    }

    let mut name = Map::new();
    if let Some(scope) = scope {
        for (k, v) in crate::scope::options_with_descriptive(scope) {
            name.insert(k, v);
        }
    }
    if let Some(component) = scope.and_then(|s| s.get("component")) {
        name.insert("component".into(), component.clone());
    }
    if let Some(part) = scope.and_then(|s| s.get("part")) {
        name.insert("anatomy".into(), part.clone());
    }
    if let Some(property) = scope.and_then(|s| s.get("property")) {
        name.insert("property".into(), property.clone());
    }
    name.insert("legacyKey".into(), Value::String(legacy_key.to_string()));

    let mut tok = Map::new();
    tok.insert("name".into(), Value::Object(name));

    for field in ["uuid", "value", "$ref", "$schema"] {
        if let Some(v) = rel.get(field) {
            tok.insert(field.to_string(), v.clone());
        }
    }
    if let Some(v) = rel.get("setUuid") {
        tok.insert("conceptId".into(), v.clone());
    }
    if let Some(v) = rel.get("setSchema") {
        tok.insert("set_schema".into(), v.clone());
    }
    for field in OUTER_LIFECYCLE_FIELDS {
        if let Some(v) = rel.get(*field) {
            tok.insert(field.to_string(), v.clone());
        }
    }

    Some(tok)
}

/// Convert a cascade nested `lifecycle` object to flat legacy fields on a token entry.
///
/// - `lifecycle.deprecatedIn: "version"` (or any truthy value) → `deprecated: true`
/// - `lifecycle.deprecatedComment` → `deprecated_comment` (copied verbatim)
/// - `lifecycle.replacedBy: "uuid"` → `renamed: "<property-name>"` (string form, resolved via map)
/// - `lifecycle.replacedBy: ["uuid", ...]` → `renamed: "<property-name>"` when all elements
///   resolve to the **same** legacy name (multi-member scale/color-set pointing at one
///   logical token); left unset when they resolve to multiple distinct names (genuine
///   multi-target rename — `deprecatedComment` explains it).
/// - `lifecycle.plannedRemoval`, `lifecycle.introduced` → dropped (no legacy equivalent)
///
/// The `lifecycle` key itself is always removed — legacy format has no nested wrapper.
///
/// `deprecated`/`deprecated_comment` are spliced into `lifecycle`'s original map
/// position (rather than appended fresh) so byte-identical legacy output ordering
/// matches the pre-nesting flat-field layout, where these were their own keys
/// already present ahead of `sets`. `renamed` has no such position to preserve —
/// it never existed until derived here — so it is simply appended at the end,
/// matching prior behavior.
fn normalize_lifecycle_for_legacy(
    entry: &mut Map<String, Value>,
    uuid_to_name: &HashMap<String, String>,
) {
    if let Some(Value::Object(lifecycle)) = entry.get("lifecycle").cloned() {
        // Fields that reuse `lifecycle`'s exact map position.
        let mut in_place = Map::new();

        // deprecatedIn: truthy (string version, or a loose boolean true in test
        // fixtures) → boolean true. Explicit `false`/`null` → not deprecated.
        if let Some(dep) = lifecycle.get("deprecatedIn") {
            if !matches!(dep, Value::Bool(false) | Value::Null) {
                in_place.insert("deprecated".into(), Value::Bool(true));
            }
        }

        if let Some(comment) = lifecycle.get("deprecatedComment") {
            in_place.insert("deprecated_comment".into(), comment.clone());
        }

        let mut rebuilt = Map::new();
        for (k, v) in entry.iter() {
            if k == "lifecycle" {
                for (fk, fv) in &in_place {
                    rebuilt.insert(fk.clone(), fv.clone());
                }
            } else {
                rebuilt.insert(k.clone(), v.clone());
            }
        }
        *entry = rebuilt;

        // replacedBy → renamed (resolve UUID(s) to property name); appended fresh.
        if let Some(replaced) = lifecycle.get("replacedBy") {
            if let Some(uuid) = replaced.as_str() {
                // Single-string form.
                if let Some(name) = uuid_to_name.get(uuid) {
                    entry.insert("renamed".into(), Value::String(name.clone()));
                }
            } else if let Some(arr) = replaced.as_array() {
                // Array form: collect all distinct resolved names.
                let mut distinct: Vec<&str> = Vec::new();
                for elem in arr {
                    if let Some(uuid) = elem.as_str() {
                        if let Some(name) = uuid_to_name.get(uuid) {
                            let s = name.as_str();
                            if !distinct.contains(&s) {
                                distinct.push(s);
                            }
                        }
                    }
                }
                // Emit renamed only when all resolvable elements point at the same logical
                // token (e.g. two scale-set members with the same property name). Unresolvable
                // UUIDs are skipped rather than treated as ambiguous: if a replacement token is
                // absent from this conversion run the resolvable elements still identify the
                // replacement name, so emitting renamed is correct. If elements resolve to two
                // or more distinct names the mapping is genuinely ambiguous; deprecatedComment
                // explains it. An empty array (or all unresolvable) produces no renamed.
                if distinct.len() == 1 {
                    entry.insert("renamed".into(), Value::String(distinct[0].to_string()));
                }
                // Multiple distinct targets or empty: no 1:1 mapping.
            }
        }

        // plannedRemoval, introduced: no legacy equivalent — simply not copied.
    }

    // Recurse into sets entries.
    if let Some(sets) = entry.get_mut("sets").and_then(|v| v.as_object_mut()) {
        for (_mode, set_entry) in sets.iter_mut() {
            if let Some(obj) = set_entry.as_object_mut() {
                normalize_lifecycle_for_legacy(obj, uuid_to_name);
            }
        }
    }

    // Hoist individual flat legacy fields to the outer level when each is absent
    // there but consistently the same across all mode entries. This matters because
    // the initial whole-`lifecycle`-object hoist (OUTER_LIFECYCLE_FIELDS, above) is
    // all-or-nothing: if per-mode `lifecycle.replacedBy` UUIDs differ (e.g. desktop
    // and mobile pointing at different-but-equivalent replacement tokens) the whole
    // object fails to hoist even though `deprecatedIn`/`deprecatedComment` were
    // identical. This second pass recovers that per-field hoisting after each mode's
    // own `lifecycle` has already been converted to flat legacy fields above.
    //
    // `deprecated`/`deprecated_comment` splice in immediately before `sets` — verified
    // against real committed data (`packages/tokens/src/layout.json`'s `field-width`
    // token, which has exactly this shape: consistent deprecation, differing
    // per-mode replacedBy). `renamed` has no such position to preserve — it's a
    // brand-new key first derived above, appended at the end.
    hoist_flat_field_if_consistent(entry, "deprecated", true);
    hoist_flat_field_if_consistent(entry, "deprecated_comment", true);
    hoist_flat_field_if_consistent(entry, "renamed", false);
}

/// Hoist `field` to the outer level when it is absent there but consistently the
/// same across all mode entries, removing it from each mode entry once hoisted.
/// When `before_sets` is true, the hoisted key is spliced in immediately before
/// `sets`; otherwise it is appended at the end of `entry`.
fn hoist_flat_field_if_consistent(entry: &mut Map<String, Value>, field: &str, before_sets: bool) {
    if entry.get(field).is_some() {
        return;
    }
    let hoist_val: Option<Value> = entry
        .get("sets")
        .and_then(|s| s.as_object())
        .filter(|sets| !sets.is_empty())
        .and_then(|sets| {
            // Every mode entry must carry `field` with the SAME value — a mode
            // entry lacking it entirely must not be conflated with one whose
            // value happens to agree with the others.
            let first = sets.values().next()?.as_object()?.get(field)?;
            if sets
                .values()
                .all(|v| v.as_object().and_then(|o| o.get(field)) == Some(first))
            {
                Some(first.clone())
            } else {
                None
            }
        });
    if let Some(val) = hoist_val {
        if before_sets {
            let mut rebuilt = Map::new();
            for (k, v) in entry.iter() {
                if k == "sets" {
                    rebuilt.insert(field.to_string(), val.clone());
                }
                rebuilt.insert(k.clone(), v.clone());
            }
            *entry = rebuilt;
        } else {
            entry.insert(field.to_string(), val);
        }
        // Remove from mode entries — the value is now represented at the outer level.
        if let Some(sets) = entry.get_mut("sets").and_then(|v| v.as_object_mut()) {
            for set_entry in sets.values_mut() {
                if let Some(obj) = set_entry.as_object_mut() {
                    obj.remove(field);
                }
            }
        }
    }
}

/// Collect the set of recognized mode set keys present in any token in the group.
///
/// Only the known set-forming mode sets are considered (`colorScheme`, `scale`).
/// Returns a sorted set so error messages are deterministic.
fn collect_mode_set_keys(tokens: &[&Map<String, Value>]) -> BTreeSet<&'static str> {
    const SET_DIMS: &[&str] = &["colorScheme", "scale"];
    let mut found = BTreeSet::new();
    for tok in tokens {
        if let Some(name_obj) = tok.get("name").and_then(|v| v.as_object()) {
            for dim in SET_DIMS {
                if name_obj.contains_key(*dim) {
                    found.insert(*dim);
                }
            }
        }
    }
    found
}

/// Build a `color-set` or `scale-set` outer entry from a group of cascade tokens.
fn build_set_entry(
    registry: &RegistryData,
    _property: &str,
    tokens: &[&Map<String, Value>],
    dim_key: &str,
    _summary: &mut LegacySummary,
    uuid_to_name: &HashMap<String, String>,
) -> Value {
    // Prefer the stored set_schema (written by migrate) so we can round-trip
    // schema types that share a mode set key (e.g. typography-scale vs scale-set).
    // Falls back to the legacy default (color-set or scale-set) for older cascade
    // files that were produced before set_schema was stored.
    let stored_set_schema =
        consistent_str_field(tokens, |t| t.get("set_schema").and_then(|v| v.as_str()));
    let set_schema = stored_set_schema.unwrap_or(if dim_key == "colorScheme" {
        COLOR_SET_SCHEMA
    } else {
        SCALE_SET_SCHEMA
    });

    let mut outer = Map::new();
    outer.insert("$schema".into(), Value::String(set_schema.to_string()));

    // Hoist component from name object if consistent across all tokens. Icon-family
    // tokens carry `icon` instead of `component` — resolve_owner_component() falls
    // back to the icon's expanded tokenName so legacy output is unaffected.
    let owner_of = |tok: &&Map<String, Value>| {
        tok.get("name")
            .and_then(|v| v.as_object())
            .and_then(|n| crate::naming::resolve_owner_component_in(registry, n))
    };
    let component = tokens.first().and_then(owner_of).filter(|first| {
        tokens
            .iter()
            .all(|t| owner_of(t).as_deref() == Some(first.as_str()))
    });
    if let Some(c) = component {
        outer.insert("component".into(), Value::String(c));
    }

    // Recover the outer set-level UUID from the cascade tokens (stored as conceptId).
    if let Some(concept_id) =
        consistent_str_field(tokens, |t| t.get("conceptId").and_then(|v| v.as_str()))
    {
        outer.insert("uuid".into(), Value::String(concept_id.to_string()));
    }

    // Hoist lifecycle fields that are identical across all mode entries.
    for field in OUTER_LIFECYCLE_FIELDS {
        if let Some(val) = consistent_field(tokens, field) {
            outer.insert(field.to_string(), val.clone());
        }
    }

    // Build sets object.
    let mut sets = Map::new();
    for tok in tokens {
        let Some(name_obj) = tok.get("name").and_then(|v| v.as_object()) else {
            continue;
        };
        let Some(mode) = name_obj.get(dim_key).and_then(|v| v.as_str()) else {
            continue;
        };
        let entry = build_mode_entry(tok, tokens, dim_key, uuid_to_name);
        sets.insert(mode.to_string(), Value::Object(entry));
    }
    outer.insert("sets".into(), Value::Object(sets));

    Value::Object(outer)
}

/// Build a single mode entry (inside `sets`) from a cascade token.
/// Lifecycle fields that were hoisted to the outer level are omitted from the
/// mode entry when they are consistent across all tokens.
fn build_mode_entry(
    tok: &Map<String, Value>,
    all_tokens: &[&Map<String, Value>],
    dim_key: &str,
    uuid_to_name: &HashMap<String, String>,
) -> Map<String, Value> {
    let mut entry = Map::new();

    // Fall back when this token's own $schema is absent — a manifest
    // `overrides[]` entry synthesizes its Platform-layer token with just
    // `{name, value, uuid}` (schema_url: None, see graph.rs
    // apply_platform_manifest). Prefer a sibling with the same alias-ness
    // (has `$ref` or not) as `tok`, since JSONContainerType dispatches purely
    // off `$schema` — copying an alias sibling's `alias.json` onto a mode an
    // override replaced with a literal value would mislabel it and make
    // tokentool expect `{ref}` syntax. If no such sibling exists (e.g. every
    // other mode is an alias), derive the base value-type schema from the
    // set kind instead of guessing from an alias-shaped sibling.
    let is_alias = tok.contains_key("$ref");
    let schema = tok
        .get("$schema")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .or_else(|| {
            all_tokens
                .iter()
                .find(|t| {
                    t.contains_key("$ref") == is_alias
                        && t.get("$schema").and_then(|v| v.as_str()).is_some()
                })
                .and_then(|t| t.get("$schema").and_then(|v| v.as_str()))
                .map(str::to_string)
        })
        .or_else(|| {
            Some(if is_alias {
                ALIAS_SCHEMA.to_string()
            } else if dim_key == "colorScheme" {
                COLOR_SCHEMA.to_string()
            } else {
                DIMENSION_SCHEMA.to_string()
            })
        });
    if let Some(schema) = schema {
        entry.insert("$schema".into(), Value::String(schema.to_string()));
    }

    // Value / alias denormalization.
    insert_value_or_ref(&mut entry, tok, uuid_to_name);

    if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
        entry.insert("uuid".into(), Value::String(uuid.to_string()));
    }

    // Include lifecycle fields only if NOT consistently the same across all
    // tokens (i.e. they weren't hoisted to the outer level).
    for field in OUTER_LIFECYCLE_FIELDS {
        let is_hoisted = consistent_field(all_tokens, field).is_some();
        if !is_hoisted {
            if let Some(v) = tok.get(*field) {
                entry.insert(field.to_string(), v.clone());
            }
        }
    }

    entry
}

/// Build a flat legacy entry from a cascade token with no mode-set key.
fn build_flat_entry(
    registry: &RegistryData,
    tok: &Map<String, Value>,
    uuid_to_name: &HashMap<String, String>,
) -> Value {
    let mut entry = Map::new();

    if let Some(schema) = tok.get("$schema").and_then(|v| v.as_str()) {
        entry.insert("$schema".into(), Value::String(schema.to_string()));
    }

    // Component lives at the outer level in legacy format. Icon-family tokens
    // carry `icon` instead of `component`; resolve_owner_component() falls back
    // to the icon's expanded tokenName so legacy output is unaffected.
    if let Some(c) = tok
        .get("name")
        .and_then(|v| v.as_object())
        .and_then(|n| crate::naming::resolve_owner_component_in(registry, n))
    {
        entry.insert("component".into(), Value::String(c));
    }

    insert_value_or_ref(&mut entry, tok, uuid_to_name);

    if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
        entry.insert("uuid".into(), Value::String(uuid.to_string()));
    }

    for field in OUTER_LIFECYCLE_FIELDS {
        if let Some(v) = tok.get(*field) {
            entry.insert(field.to_string(), v.clone());
        }
    }

    Value::Object(entry)
}

/// Denormalize `$ref: "<uuid-or-name>"` → `value: "{<name>}"`.
///
/// When `$ref` holds a UUID (cascade canonical form), looks it up in
/// `uuid_to_name` to recover the human-readable legacy slug.  If the UUID is
/// not found in the map (dangling or non-UUID `$ref`), the raw `$ref` value is
/// wrapped verbatim so the output is still syntactically valid and the
/// `roundtrip-verify` task will surface the discrepancy.
fn insert_value_or_ref(
    out: &mut Map<String, Value>,
    src: &Map<String, Value>,
    uuid_to_name: &HashMap<String, String>,
) {
    if let Some(r) = src.get("$ref").and_then(|v| v.as_str()) {
        let name = uuid_to_name.get(r).map(String::as_str).unwrap_or(r);
        out.insert("value".into(), Value::String(format!("{{{name}}}")));
    } else if let Some(v) = src.get("value") {
        out.insert("value".into(), v.clone());
    }
}

/// Return the value of `field` if it is identical across all tokens, else `None`.
fn consistent_field<'a>(tokens: &[&'a Map<String, Value>], field: &str) -> Option<&'a Value> {
    let first = tokens.first()?.get(field)?;
    if tokens.iter().all(|t| t.get(field) == Some(first)) {
        Some(first)
    } else {
        None
    }
}

/// Return a string field extracted by `f` if it is identical across all tokens.
fn consistent_str_field<'a, F>(tokens: &[&'a Map<String, Value>], f: F) -> Option<&'a str>
where
    F: Fn(&'a Map<String, Value>) -> Option<&'a str>,
{
    let first = f(tokens.first()?)?;
    if tokens.iter().all(|t| f(t) == Some(first)) {
        Some(first)
    } else {
        None
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
fn convert_array(
    arr: &[Value],
    summary: &mut LegacySummary,
    global_uuid_to_name: &HashMap<String, String>,
) -> Result<Map<String, Value>, CoreError> {
    convert_array_in(RegistryData::embedded(), arr, summary, global_uuid_to_name)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn obj(v: Value) -> Map<String, Value> {
        v.as_object().unwrap().clone()
    }

    #[test]
    fn graph_by_file_matches_canonical_convert_dir() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data");
        let graph = crate::graph::TokenGraph::from_json_dir(&root.join("tokens"))
            .unwrap()
            .with_relationships(
                crate::graph::TokenGraph::load_spec_relationships(&root.join("relationships"))
                    .unwrap(),
            );
        let (files, summary) = convert_graph_by_file(&graph).unwrap();
        let output = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join(format!(".legacy-output-regression-{}", std::process::id()));
        std::fs::create_dir(&output).unwrap();
        let dir_summary = convert_dir(&root.join("tokens"), &output).unwrap();
        let expected: BTreeMap<String, Map<String, Value>> = discover_json_files(&output)
            .unwrap()
            .into_iter()
            .map(|path| {
                let value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
                (legacy_filename(&path), value)
            })
            .collect();
        std::fs::remove_dir_all(&output).unwrap();
        assert_eq!(files, expected);
        assert_eq!(summary.tokens_produced, dir_summary.tokens_produced);
        assert_eq!(summary.files_written, dir_summary.files_written);
        assert!(files["picker.json"].contains_key("picker-border-width"));
    }

    #[test]
    fn graph_by_file_preserves_grouping_refs_and_default_contrast() {
        let graph = crate::graph::TokenGraph::from_pairs(vec![
            (
                "target".into(),
                "palette.tokens.json".into(),
                json!({"name": {"property": "target"}, "value": "#fff", "uuid": "target-id"}),
            ),
            (
                "alias".into(),
                "alias.json".into(),
                json!({"name": {"property": "alias"}, "$ref": "target-id", "uuid": "alias-id"}),
            ),
            (
                "contrast".into(),
                "palette.tokens.json".into(),
                json!({"name": {"property": "target", "contrast": "high"}, "value": "#000"}),
            ),
        ]);
        let (files, summary) = convert_graph_by_file(&graph).unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(files["palette.json"]["target"]["value"], "#fff");
        assert_eq!(files["alias.json"]["alias"]["value"], "{target}");
        assert_eq!(summary.tokens_produced, 2);
        let (flat, _) = convert_graph(&graph).unwrap();
        let expected: Map<String, Value> = files.into_values().flatten().collect();
        assert_eq!(flat, expected);
    }

    #[test]
    fn flat_ref_denormalizes_to_value() {
        let tok = obj(json!({
            "name": {"property": "swatch-border-color", "component": "swatch"},
            "$schema": ".../alias.json",
            "$ref": "gray-1000",
            "uuid": "flat-0001"
        }));
        let (name, entry) = convert_token(&tok).unwrap();
        assert_eq!(name, "swatch-border-color");
        assert_eq!(entry["value"], "{gray-1000}");
        assert!(entry.get("$ref").is_none());
        assert_eq!(entry["component"], "swatch");
        assert_eq!(entry["uuid"], "flat-0001");
    }

    #[test]
    fn flat_literal_passes_through() {
        let tok = obj(json!({
            "name": {"property": "spacing-100"},
            "$schema": ".../dimension.json",
            "value": "8px",
            "uuid": "flat-0002"
        }));
        let (name, entry) = convert_token(&tok).unwrap();
        assert_eq!(name, "spacing-100");
        assert_eq!(entry["value"], "8px");
    }

    #[test]
    fn color_set_reconstructed_from_three_cascade_tokens() {
        let arr = json!([
            {"name": {"property": "overlay-opacity", "colorScheme": "light"},
             "$schema": ".../opacity.json", "value": "0.4", "uuid": "cs-0001"},
            {"name": {"property": "overlay-opacity", "colorScheme": "dark"},
             "$schema": ".../opacity.json", "value": "0.6", "uuid": "cs-0002"},
            {"name": {"property": "overlay-opacity", "colorScheme": "wireframe"},
             "$schema": ".../opacity.json", "value": "0.4", "uuid": "cs-0003"}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        assert!(out.contains_key("overlay-opacity"));
        let entry = &out["overlay-opacity"];
        assert!(entry["$schema"]
            .as_str()
            .unwrap()
            .ends_with("color-set.json"));
        assert_eq!(entry["sets"]["light"]["uuid"], "cs-0001");
        assert_eq!(entry["sets"]["dark"]["uuid"], "cs-0002");
        assert_eq!(entry["sets"]["wireframe"]["uuid"], "cs-0003");
        assert_eq!(summary.sets_reconstructed, 1);
    }

    #[test]
    fn ctr_with_legacy_key_adapts_to_synthetic_token() {
        let rel = obj(json!({
            "scope": {"component": "button", "part": "label", "property": "color",
                      "options": {"variant": "accent"}},
            "value": "#fff",
            "uuid": "ctr-0001",
            "legacyKey": "button-label-color-accent"
        }));
        let tok = ctr_to_legacy_token(&rel).unwrap();
        assert_eq!(tok["name"]["property"], "color");
        assert_eq!(tok["name"]["component"], "button");
        assert_eq!(tok["name"]["anatomy"], "label");
        assert_eq!(tok["name"]["variant"], "accent");
        assert_eq!(tok["name"]["legacyKey"], "button-label-color-accent");
        assert_eq!(tok["value"], "#fff");
        assert_eq!(tok["uuid"], "ctr-0001");
    }

    #[test]
    fn a_relationship_with_an_any_of_has_no_legacy_counterpart() {
        let rel = obj(json!({
            "scope": {"component": "button", "property": "color",
                "options": {"anyOf": [{"isSelected": true}, {"isIndeterminate": true}]}},
            "legacyKey": "button-color",
            "$ref": "some-uuid"
        }));
        assert!(ctr_to_legacy_token(&rel).is_none());
        let plain = obj(json!({
            "scope": {"component": "button", "property": "color", "options": {"size": "m"}},
            "legacyKey": "button-color",
            "$ref": "some-uuid"
        }));
        assert!(ctr_to_legacy_token(&plain).is_some());
    }

    #[test]
    fn descriptive_scope_fields_give_the_same_legacy_name_as_options() {
        let old = obj(json!({
            "scope": {"component": "tabs", "property": "gap",
                "options": {"from": "edge", "to": "text", "object": "o", "size": "m"}},
            "legacyKey": "k", "$ref": "u"
        }));
        let new = obj(json!({
            "scope": {"component": "tabs", "property": "gap",
                "between": {"from": "edge", "to": "text"}, "object": "o",
                "options": {"size": "m"}},
            "legacyKey": "k", "$ref": "u"
        }));
        let (old, new) = (
            ctr_to_legacy_token(&old).unwrap(),
            ctr_to_legacy_token(&new).unwrap(),
        );
        assert_eq!(old, new);
        assert_eq!(old["name"]["from"], "edge");
    }

    #[test]
    fn ctr_without_legacy_key_adapts_to_none() {
        let rel = obj(json!({
            "scope": {"component": "button", "property": "color"},
            "context": "informative label color",
            "$ref": "some-uuid"
        }));
        assert!(ctr_to_legacy_token(&rel).is_none());
    }

    #[test]
    fn ctr_camel_case_set_fields_translate_to_snake_case() {
        let rel = obj(json!({
            "scope": {"component": "swatch", "property": "border-color"},
            "value": "#000",
            "uuid": "ctr-0002",
            "legacyKey": "swatch-border-color",
            "setUuid": "set-0001",
            "setSchema": "color-set"
        }));
        let tok = ctr_to_legacy_token(&rel).unwrap();
        assert_eq!(tok["conceptId"], "set-0001");
        assert_eq!(tok["set_schema"], "color-set");
        assert!(tok.get("setUuid").is_none());
        assert!(tok.get("setSchema").is_none());
    }

    #[test]
    fn exclude_from_legacy_flag_skips_token() {
        let arr = json!([
            {"name": {"property": "spacing-100"}, "value": "8px", "uuid": "excl-0001"},
            {"name": {"property": "typography", "variant": "title", "size": "s"},
             "value": "x", "uuid": "excl-0002", "excludeFromLegacy": true},
            {"name": {"property": "spacing-200"}, "value": "9px", "uuid": "excl-0003", "excludeFromLegacy": false}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();
        assert_eq!(out.len(), 2);
        assert!(out.contains_key("spacing-100") && out.contains_key("spacing-200"));
    }

    #[test]
    fn convert_array_emits_ctr_with_legacy_key_byte_identical_to_equivalent_token() {
        let ctr_arr = json!([{
            "scope": {"component": "swatch", "property": "border-color"},
            "$schema": ".../color.json",
            "value": "#000",
            "uuid": "ctr-0003",
            "legacyKey": "swatch-border-color"
        }]);
        let equivalent_token_arr = json!([{
            "name": {"property": "swatch-border-color", "component": "swatch"},
            "$schema": ".../color.json",
            "value": "#000",
            "uuid": "ctr-0003"
        }]);

        let mut summary = LegacySummary::default();
        let from_ctr =
            convert_array(ctr_arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();
        let mut summary2 = LegacySummary::default();
        let from_token = convert_array(
            equivalent_token_arr.as_array().unwrap(),
            &mut summary2,
            &HashMap::new(),
        )
        .unwrap();

        assert_eq!(from_ctr, from_token);
    }

    #[test]
    fn convert_array_drops_relationship_only_ctr_without_legacy_key() {
        let arr = json!([{
            "scope": {"component": "button", "property": "color"},
            "context": "informative label color",
            "$ref": "some-token-uuid"
        }]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();
        assert!(out.is_empty());
    }

    #[test]
    fn color_set_reconstructed_from_two_migrated_ctrs() {
        let arr = json!([
            {"scope": {"component": "overlay", "property": "opacity",
                       "options": {"colorScheme": "light"}},
             "$schema": ".../opacity.json", "value": "0.4", "uuid": "ctr-cs-0001",
             "legacyKey": "overlay-opacity", "setUuid": "set-cs-0001", "setSchema": "opacity-set"},
            {"scope": {"component": "overlay", "property": "opacity",
                       "options": {"colorScheme": "dark"}},
             "$schema": ".../opacity.json", "value": "0.6", "uuid": "ctr-cs-0002",
             "legacyKey": "overlay-opacity", "setUuid": "set-cs-0001", "setSchema": "opacity-set"}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        let entry = &out["overlay-opacity"];
        assert_eq!(entry["sets"]["light"]["uuid"], "ctr-cs-0001");
        assert_eq!(entry["sets"]["dark"]["uuid"], "ctr-cs-0002");
        assert_eq!(summary.sets_reconstructed, 1);
    }

    #[test]
    fn scale_set_reconstructed_from_two_cascade_tokens() {
        let arr = json!([
            {"name": {"property": "spacing-100", "scale": "desktop"},
             "$schema": ".../dimension.json", "value": "8px", "uuid": "ss-0001"},
            {"name": {"property": "spacing-100", "scale": "mobile"},
             "$schema": ".../dimension.json", "value": "10px", "uuid": "ss-0002"}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        let entry = &out["spacing-100"];
        assert!(entry["$schema"]
            .as_str()
            .unwrap()
            .ends_with("scale-set.json"));
        assert_eq!(entry["sets"]["desktop"]["value"], "8px");
        assert_eq!(entry["sets"]["mobile"]["value"], "10px");
    }

    #[test]
    fn consistent_lifecycle_field_hoisted_to_outer() {
        let arr = json!([
            {"name": {"property": "old-color", "colorScheme": "light"},
             "value": "#fff", "uuid": "lc-0001", "lifecycle": {"deprecatedIn": true}},
            {"name": {"property": "old-color", "colorScheme": "dark"},
             "value": "#000", "uuid": "lc-0002", "lifecycle": {"deprecatedIn": true}}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        let entry = &out["old-color"];
        assert_eq!(entry["deprecated"], true);
        assert!(entry["sets"]["light"].get("deprecated").is_none());
        assert!(entry["sets"]["dark"].get("deprecated").is_none());
    }

    #[test]
    fn inconsistent_lifecycle_field_stays_in_mode_entry() {
        // light has no lifecycle at all; dark is deprecated — the whole `lifecycle`
        // object differs across modes (present vs absent), so it must NOT hoist.
        let arr = json!([
            {"name": {"property": "mixed-color", "colorScheme": "light"},
             "value": "#fff", "uuid": "lc-0003"},
            {"name": {"property": "mixed-color", "colorScheme": "dark"},
             "value": "#000", "uuid": "lc-0004", "lifecycle": {"deprecatedIn": true}}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        let entry = &out["mixed-color"];
        assert!(entry.get("deprecated").is_none());
        assert!(entry["sets"]["light"].get("deprecated").is_none());
        assert_eq!(entry["sets"]["dark"]["deprecated"], true);
    }

    #[test]
    fn alias_in_set_denormalized() {
        let arr = json!([
            {"name": {"property": "action-color", "colorScheme": "light"},
             "$schema": ".../alias.json", "$ref": "blue-900", "uuid": "al-0001"},
            {"name": {"property": "action-color", "colorScheme": "dark"},
             "$schema": ".../alias.json", "$ref": "blue-300", "uuid": "al-0002"},
            {"name": {"property": "action-color", "colorScheme": "wireframe"},
             "$schema": ".../alias.json", "$ref": "gray-500", "uuid": "al-0003"}
        ]);
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new()).unwrap();

        let entry = &out["action-color"];
        assert_eq!(entry["sets"]["light"]["value"], "{blue-900}");
        assert_eq!(entry["sets"]["dark"]["value"], "{blue-300}");
        assert!(entry["sets"]["light"].get("$ref").is_none());
    }

    /// Regression for h890.10: a manifest override synthesizes its Platform-layer
    /// token with `{name, value, uuid}` only (no `$schema`, see graph.rs
    /// `apply_platform_manifest`). When every OTHER mode in the set is an alias
    /// (so no non-alias sibling schema is available to borrow), `build_mode_entry`
    /// must derive a literal value-type schema from the set kind (`color.json` for
    /// a colorScheme set) rather than leaking the alias sibling's `alias.json` —
    /// JSONContainerType (tokentool's classic-schema parser) dispatches purely off
    /// `$schema`, so mislabeling a literal as `.alias` breaks parsing downstream.
    #[test]
    fn convert_records_schema_fallback_prefers_alias_ness_match() {
        let arr = json!([
            // "light" is a genuine alias; "dark" is an override with no $schema
            // of its own and no non-alias sibling to borrow from.
            {"name": {"property": "seafoam-bg", "colorScheme": "light"},
             "$schema": ".../alias.json", "$ref": "seafoam-900", "uuid": "bg-light"},
            {"name": {"property": "seafoam-bg", "colorScheme": "dark"},
             "value": "rgba(9,144,120,1.0)", "uuid": "bg-dark"},
        ]);
        let records: Vec<Value> = arr.as_array().unwrap().clone();
        let (out, _summary) = convert_records(&records).unwrap();

        let bg = &out["seafoam-bg"];
        assert_eq!(bg["sets"]["light"]["value"], "{seafoam-900}");
        assert_eq!(bg["sets"]["dark"]["value"], "rgba(9,144,120,1.0)");
        assert_eq!(
            bg["sets"]["dark"]["$schema"],
            "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/color.json"
        );
    }

    /// Regression: the alias-ness sibling search must not match `tok` itself.
    /// `tok` (the override being processed) has no `$schema` by construction —
    /// if the search's `find` predicate matches `tok` before reaching a real
    /// schema-bearing sibling, `and_then` short-circuits to `None` and the
    /// whole `or_else` chain falls through to the hardcoded fallback, silently
    /// discarding a perfectly good sibling schema later in iteration order.
    #[test]
    fn convert_records_schema_fallback_skips_self_to_find_real_sibling_schema() {
        let arr = json!([
            {"name": {"property": "seafoam-bg", "colorScheme": "light"},
             "$schema": ".../alias.json", "$ref": "seafoam-900", "uuid": "bg-light"},
            {"name": {"property": "seafoam-bg", "colorScheme": "dark"},
             "value": "rgba(9,144,120,1.0)", "uuid": "bg-dark"},
            {"name": {"property": "seafoam-bg", "colorScheme": "dim"},
             "value": "rgba(3,80,66,1.0)", "uuid": "bg-dim",
             "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/custom-marker.json"},
        ]);
        let records: Vec<Value> = arr.as_array().unwrap().clone();
        let (out, _summary) = convert_records(&records).unwrap();

        let bg = &out["seafoam-bg"];
        assert_eq!(
            bg["sets"]["dark"]["$schema"],
            "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/custom-marker.json"
        );
    }

    /// Regression for P1: multi-mode-set cascade tokens MUST error, not silently
    /// discard data. A colorScheme × scale matrix cannot be represented in legacy format.
    #[test]
    fn multi_mode_set_tokens_error_not_silently_lose_data() {
        let arr = json!([
            {"name": {"property": "bg", "colorScheme": "light", "scale": "desktop"}, "value": "#fff", "uuid": "md-0001"},
            {"name": {"property": "bg", "colorScheme": "dark",  "scale": "desktop"}, "value": "#000", "uuid": "md-0002"},
            {"name": {"property": "bg", "colorScheme": "light", "scale": "mobile"},  "value": "#eee", "uuid": "md-0003"},
            {"name": {"property": "bg", "colorScheme": "dark",  "scale": "mobile"},  "value": "#111", "uuid": "md-0004"}
        ]);
        let mut summary = LegacySummary::default();
        let result = convert_array(arr.as_array().unwrap(), &mut summary, &HashMap::new());
        assert!(
            result.is_err(),
            "expected Err for multi-mode-set property, got Ok"
        );
        let err = result.unwrap_err().to_string();
        assert!(
            err.contains("bg"),
            "error message should name the property: {err}"
        );
    }

    /// Empty replaced_by array must produce no renamed and must not crash.
    #[test]
    fn replaced_by_empty_array_omits_renamed() {
        let arr = json!([{
            "name": {"property": "old-token"},
            "$schema": ".../alias.json",
            "value": "1px",
            "uuid": "old-uuid-empty",
            "lifecycle": {
                "deprecatedIn": "unknown",
                "replacedBy": []
            }
        }]);
        let global: HashMap<String, String> = HashMap::new();
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();
        assert!(
            out["old-token"].get("renamed").is_none(),
            "empty replaced_by should not produce renamed"
        );
        assert_eq!(out["old-token"]["deprecated"], true);
    }

    /// When replaced_by contains a mix of resolvable and unresolvable UUIDs, and all
    /// resolvable ones collapse to one name, renamed is still emitted.  The unresolvable
    /// UUID is interpreted as "target may be absent from this conversion run" rather than
    /// "unknown second target" — see the comment in normalize_lifecycle_for_legacy.
    #[test]
    fn replaced_by_array_partial_resolution_emits_renamed() {
        let arr = json!([
            {
                "name": {"property": "old-token"},
                "$schema": ".../alias.json",
                "$ref": "known-uuid-0001",
                "uuid": "old-partial-uuid",
                "lifecycle": {
                    "deprecatedIn": "unknown",
                    "replacedBy": ["known-uuid-0001", "no-such-uuid-xyz"]
                }
            },
            {
                "name": {"property": "new-token"},
                "$schema": ".../alias.json",
                "value": "1px",
                "uuid": "known-uuid-0001"
            }
        ]);
        let mut global: HashMap<String, String> = HashMap::new();
        for item in arr.as_array().unwrap() {
            let tok = item.as_object().unwrap();
            if let Some(key) = tok.get("name").and_then(crate::naming::extract_legacy_key) {
                if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                    global.insert(uuid.to_string(), key);
                }
            }
        }
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();
        assert_eq!(
            out["old-token"].get("renamed").and_then(|v| v.as_str()),
            Some("new-token"),
            "one resolvable + one unresolvable UUID should emit renamed from the resolved element"
        );
    }

    /// Per-mode replaced_by strings (different UUID per scale member, both resolving to
    /// the same property name) must produce renamed hoisted to the outer set level.
    #[test]
    fn per_mode_replaced_by_string_hoisted_to_outer() {
        let arr = json!([
            // old-width scale-set: each mode member replaced by the corresponding member
            // of new-width.  The two target UUIDs differ but share the same property name.
            {
                "name": {"property": "old-width", "scale": "desktop"},
                "$schema": ".../alias.json",
                "$ref": "new-desktop-uuid-0001",
                "uuid": "old-desktop-uuid-0001",
                "conceptId": "old-set-uuid-0001",
                "set_schema": ".../scale-set.json",
                "lifecycle": {
                    "deprecatedIn": "unknown",
                    "replacedBy": "new-desktop-uuid-0001"
                }
            },
            {
                "name": {"property": "old-width", "scale": "mobile"},
                "$schema": ".../alias.json",
                "$ref": "new-mobile-uuid-0001",
                "uuid": "old-mobile-uuid-0001",
                "conceptId": "old-set-uuid-0001",
                "set_schema": ".../scale-set.json",
                "lifecycle": {
                    "deprecatedIn": "unknown",
                    "replacedBy": "new-mobile-uuid-0001"
                }
            },
            {
                "name": {"property": "new-width", "scale": "desktop"},
                "$schema": ".../alias.json",
                "value": "240px",
                "uuid": "new-desktop-uuid-0001"
            },
            {
                "name": {"property": "new-width", "scale": "mobile"},
                "$schema": ".../alias.json",
                "value": "288px",
                "uuid": "new-mobile-uuid-0001"
            }
        ]);
        let mut global: HashMap<String, String> = HashMap::new();
        for item in arr.as_array().unwrap() {
            let tok = item.as_object().unwrap();
            if let Some(key) = tok.get("name").and_then(crate::naming::extract_legacy_key) {
                if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                    global.insert(uuid.to_string(), key.clone());
                }
                if let Some(concept_id) = tok.get("conceptId").and_then(|v| v.as_str()) {
                    global.insert(concept_id.to_string(), key);
                }
            }
        }
        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();
        let old = out["old-width"].as_object().unwrap();
        assert_eq!(
            old.get("renamed").and_then(|v| v.as_str()),
            Some("new-width"),
            "renamed should be hoisted to outer set level"
        );
        assert_eq!(old["deprecated"], true);
        let sets = old["sets"].as_object().unwrap();
        assert!(
            sets["desktop"]
                .as_object()
                .unwrap()
                .get("renamed")
                .is_none(),
            "renamed should be absent from sets.desktop after hoisting"
        );
        assert!(
            sets["mobile"].as_object().unwrap().get("renamed").is_none(),
            "renamed should be absent from sets.mobile after hoisting"
        );
    }

    /// Regression: array-form replaced_by where all elements resolve to the same
    /// property name (e.g. two scale-set members) must produce `renamed`.
    #[test]
    fn replaced_by_array_single_target_resolves_to_renamed() {
        let arr = json!([
            // old-token: flat alias, deprecated, replaced_by two scale-set member UUIDs.
            {
                "name": {"property": "old-width"},
                "$schema": ".../alias.json",
                "$ref": "new-desktop-uuid",
                "uuid": "old-uuid-0001",
                "lifecycle": {
                    "deprecatedIn": "unknown",
                    "deprecatedComment": "Use new-width instead.",
                    "replacedBy": ["new-desktop-uuid", "new-mobile-uuid"]
                }
            },
            // new-width desktop: both scale members share the same property name.
            {
                "name": {"property": "new-width", "scale": "desktop"},
                "$schema": ".../alias.json",
                "value": "240px",
                "uuid": "new-desktop-uuid"
            },
            // new-width mobile.
            {
                "name": {"property": "new-width", "scale": "mobile"},
                "$schema": ".../alias.json",
                "value": "288px",
                "uuid": "new-mobile-uuid"
            }
        ]);

        let mut global: HashMap<String, String> = HashMap::new();
        for item in arr.as_array().unwrap() {
            let tok = item.as_object().unwrap();
            if let Some(key) = tok.get("name").and_then(crate::naming::extract_legacy_key) {
                if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                    global.insert(uuid.to_string(), key.clone());
                }
                if let Some(concept_id) = tok.get("conceptId").and_then(|v| v.as_str()) {
                    global.insert(concept_id.to_string(), key);
                }
            }
        }

        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();

        let old = &out["old-width"];
        assert_eq!(
            old.get("renamed").and_then(|v| v.as_str()),
            Some("new-width"),
            "array replaced_by all resolving to same name should produce renamed"
        );
        assert_eq!(old["deprecated"], true, "deprecated should be true");
    }

    /// Array-form replaced_by with two different target names must NOT emit renamed
    /// (no 1:1 legacy mapping; deprecated_comment describes the split).
    #[test]
    fn replaced_by_array_multi_target_omits_renamed() {
        let arr = json!([
            // old-token: replaced by two genuinely distinct tokens.
            {
                "name": {"property": "old-token"},
                "$schema": ".../alias.json",
                "$ref": "target-a-uuid",
                "uuid": "old-uuid-0002",
                "lifecycle": {
                    "deprecatedIn": "unknown",
                    "deprecatedComment": "Split into token-a and token-b.",
                    "replacedBy": ["target-a-uuid", "target-b-uuid"]
                }
            },
            {
                "name": {"property": "token-a"},
                "$schema": ".../alias.json",
                "value": "1px",
                "uuid": "target-a-uuid"
            },
            {
                "name": {"property": "token-b"},
                "$schema": ".../alias.json",
                "value": "2px",
                "uuid": "target-b-uuid"
            }
        ]);

        let mut global: HashMap<String, String> = HashMap::new();
        for item in arr.as_array().unwrap() {
            let tok = item.as_object().unwrap();
            if let Some(key) = tok.get("name").and_then(crate::naming::extract_legacy_key) {
                if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                    global.insert(uuid.to_string(), key);
                }
            }
        }

        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();

        let old = &out["old-token"];
        assert!(
            old.get("renamed").is_none(),
            "multi-target array replaced_by should NOT produce renamed, got: {:?}",
            old.get("renamed")
        );
        assert_eq!(old["deprecated"], true, "deprecated should still be true");
    }

    /// Regression: replaced_by pointing at a set token's outer UUID must resolve
    /// to `renamed` in the legacy output. Previously the global uuid_to_name map
    /// only indexed per-mode UUIDs, so conceptId entries were invisible.
    #[test]
    fn replaced_by_concept_id_resolves_to_renamed() {
        let arr = json!([
            // old-token: flat, deprecated, replaced_by the outer UUID of new-set.
            {
                "name": {"property": "old-token"},
                "$schema": ".../color.json",
                "value": "#fff",
                "uuid": "old-0001",
                "lifecycle": {
                    "deprecatedIn": true,
                    "replacedBy": "set-outer-uuid-0001"
                }
            },
            // new-set light mode: carries conceptId = "set-outer-uuid-0001".
            {
                "name": {"property": "new-set", "colorScheme": "light"},
                "$schema": ".../color.json",
                "value": "#aaa",
                "uuid": "new-0001",
                "conceptId": "set-outer-uuid-0001"
            },
            // new-set dark mode: same conceptId.
            {
                "name": {"property": "new-set", "colorScheme": "dark"},
                "$schema": ".../color.json",
                "value": "#111",
                "uuid": "new-0002",
                "conceptId": "set-outer-uuid-0001"
            },
            // new-set wireframe mode: same conceptId.
            {
                "name": {"property": "new-set", "colorScheme": "wireframe"},
                "$schema": ".../color.json",
                "value": "#888",
                "uuid": "new-0003",
                "conceptId": "set-outer-uuid-0001"
            }
        ]);

        // Build the global map the same way convert_dir does.
        let mut global: HashMap<String, String> = HashMap::new();
        for item in arr.as_array().unwrap() {
            let tok = item.as_object().unwrap();
            let name = tok["name"]["property"].as_str().unwrap();
            if let Some(uuid) = tok.get("uuid").and_then(|v| v.as_str()) {
                global.insert(uuid.to_string(), name.to_string());
            }
            if let Some(concept_id) = tok.get("conceptId").and_then(|v| v.as_str()) {
                global.insert(concept_id.to_string(), name.to_string());
            }
        }

        let mut summary = LegacySummary::default();
        let out = convert_array(arr.as_array().unwrap(), &mut summary, &global).unwrap();

        let old = &out["old-token"];
        assert_eq!(
            old.get("renamed").and_then(|v| v.as_str()),
            Some("new-set"),
            "replaced_by pointing at conceptId should resolve to renamed"
        );
        assert_eq!(old["deprecated"], true);
        // new-set should have its outer UUID reconstructed.
        assert_eq!(out["new-set"]["uuid"], "set-outer-uuid-0001");
    }

    /// Regression: `convert_dir` is invoked by the real pipeline as
    /// `migrate legacy-output ./tokens --output ...` (see `packages/design-data/moon.yml`),
    /// i.e. `input_dir` is `tokens/`, not the dataset root. CTRs live in a sibling
    /// `relationships/` directory (`packages/design-data/relationships/`, per
    /// relationship-format.md), so `convert_dir` must reach across to that sibling
    /// itself — a CTR with a `legacyKey` is unreachable otherwise, however correct
    /// `convert_array`/`ctr_to_legacy_token` are in isolation.
    #[test]
    fn convert_dir_discovers_sibling_relationships_directory() {
        let dataset = tempfile::tempdir().unwrap();
        let tokens_dir = dataset.path().join("tokens");
        let relationships_dir = dataset.path().join("relationships");
        std::fs::create_dir_all(&tokens_dir).unwrap();
        std::fs::create_dir_all(&relationships_dir).unwrap();

        std::fs::write(
            tokens_dir.join("size.tokens.json"),
            json!([{
                "name": {"property": "spacing-100"},
                "value": "8px", "uuid": "dir-tok-0001"
            }])
            .to_string(),
        )
        .unwrap();

        std::fs::write(
            relationships_dir.join("button.json"),
            json!([{
                "scope": {"component": "button", "property": "color"},
                "value": "#fff", "uuid": "dir-ctr-0001",
                "legacyKey": "button-color"
            }])
            .to_string(),
        )
        .unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let summary = convert_dir(&tokens_dir, out_dir.path()).unwrap();

        let button_out: Value = serde_json::from_str(
            &std::fs::read_to_string(out_dir.path().join("button.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(button_out["button-color"]["uuid"], "dir-ctr-0001");
        assert_eq!(summary.flat_tokens, 2);
    }

    /// The five structure-prefixed keys (mra7) keep their original UUIDs and
    /// values; the old unprefixed keys are distinct deprecated compat records.
    #[test]
    fn structure_prefixed_legacy_keys_survive_convert_graph() {
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../packages/design-data/tokens");
        assert!(
            src.exists(),
            "canonical token corpus missing: {}",
            src.display()
        );
        let graph = crate::graph::TokenGraph::from_json_dir(&src).expect("load graph");
        let (map, _) = convert_graph(&graph).expect("convert graph");

        // (live key, original uuid, old key, compat uuid, value)
        let cases = [
            (
                "banner-gap-horizontal",
                "c0571c46-5946-4896-bcbf-270560de5385",
                "gap-horizontal",
                "88c10a5d-9495-44b2-8b03-e9283c79144b",
                "{spacing-400}",
            ),
            (
                "banner-gap-vertical",
                "312ebac2-32a0-47a8-9c4e-e366b2232228",
                "gap-vertical",
                "952a4750-63b2-458e-81b1-bf00cb064934",
                "{spacing-100}",
            ),
            (
                "banner-padding-horizontal",
                "eb386242-21c6-437b-8125-e6d4394dd9c5",
                "padding-horizontal",
                "f0749dc3-1649-4e6f-957e-c2194e191c88",
                "{spacing-300}",
            ),
            (
                "banner-padding-vertical",
                "64fa4ab7-be93-4420-8cdc-a6ef91499852",
                "padding-vertical",
                "9ae57860-2109-4f79-9230-7616e9898fd9",
                "{spacing-200}",
            ),
            (
                "list-gap-regular",
                "b7e1af59-753e-4059-8f46-8d862f631ad8",
                "gap-regular",
                "c2408389-1e7e-4aae-8a49-d8b8233102c7",
                "{spacing-75}",
            ),
        ];
        for (live, live_uuid, old, old_uuid, value) in cases {
            let l = map.get(live).unwrap_or_else(|| panic!("missing {live}"));
            assert_eq!(l["uuid"], live_uuid, "{live} uuid");
            assert_eq!(l["value"], value, "{live} value");
            assert!(l.get("deprecated").is_none(), "{live} must stay live");
            let o = map.get(old).unwrap_or_else(|| panic!("missing {old}"));
            assert_eq!(o["uuid"], old_uuid, "{old} uuid");
            assert_ne!(o["uuid"], l["uuid"]);
            assert_eq!(o["value"], value, "{old} value");
            assert_eq!(o["deprecated"], true, "{old} deprecated");
        }
    }

    /// Integration test: full roundtrip against the real Spectrum token sources.
    /// Skipped automatically when the packages/tokens/src directory is absent
    /// (e.g. in a sparse checkout).
    #[test]
    fn full_roundtrip_clean_against_spectrum_token_sources() {
        let src =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/tokens/src");
        if !src.exists() {
            return;
        }
        let diffs =
            crate::legacy::roundtrip_verify(&src).expect("roundtrip_verify should not error");
        assert!(
            diffs.is_empty(),
            "legacy roundtrip has {} difference(s):\n{:#?}",
            diffs.len(),
            diffs
        );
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
        fn convert_dir_reads_the_dataset_registry_next_to_tokens() {
            let tmp = tempfile::tempdir().unwrap();
            let tokens = tmp.path().join("tokens");
            let reg = tmp.path().join("registry");
            std::fs::create_dir_all(&tokens).unwrap();
            std::fs::create_dir_all(&reg).unwrap();
            let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../packages/design-data/registry");
            for e in std::fs::read_dir(repo).unwrap() {
                let e = e.unwrap();
                std::fs::copy(e.path(), reg.join(e.file_name())).unwrap();
            }
            let p = reg.join("icon-terms.json");
            let mut v: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
            v["values"]
                .as_array_mut()
                .unwrap()
                .push(serde_json::json!({"id": "zz-ic", "tokenName": "zz-icon-long"}));
            std::fs::write(&p, serde_json::to_string(&v).unwrap()).unwrap();
            std::fs::write(
                tokens.join("t.tokens.json"),
                r#"[{"name":{"icon":"zz-ic","property":"size-100"},"value":"1px","uuid":"11111111-1111-4111-8111-111111111111"}]"#,
            )
            .unwrap();
            let out = tmp.path().join("out");
            super::convert_dir(&tokens, &out).unwrap();
            let text = std::fs::read_to_string(out.join("t.json")).unwrap();
            assert!(text.contains("zz-icon-long-size-100"), "{text}");
        }

        #[test]
        fn graph_output_keys_read_the_graph_registry() {
            let (map, _) = super::convert_graph(&icon_graph()).unwrap();
            assert!(
                map.contains_key("zz-icon-long-size-100"),
                "{:?}",
                map.keys()
            );
        }
    }
}
