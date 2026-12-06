// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! [`diff_values`]: read-only, value-level counterpart to
//! [`build_import_overrides`](super::overrides::build_import_overrides) —
//! classifies every Figma variable and design-data token instead of emitting
//! overrides for the divergent ones.

use std::collections::{BTreeSet, HashMap};

use serde::Serialize;
use serde_json::Value;

use super::mode_map::ModeMap;
use super::naming::{invert_name, resolve_alias_target, NameRule};
use super::resolve::{
    collapse_modes, default_source_context, diff_against_source, mode_ctx, multimode_name_field,
    record_concept_id, record_is_font_name, record_is_opacity, resolve_figma_value,
    resolve_ref_chain_in_context, resolve_set_member_in_context, scale_aligned_source_value,
};
use crate::mapping::build_export_payload;
use crate::types::{FigmaVariable, VariablesMeta};
use crate::FigmaError;
use design_data_core::graph::TokenGraph;

/// One variable/token's classification in a [`DiffReport`].
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "class", rename_all = "kebab-case")]
pub enum DiffClass {
    /// Figma's value matches the manifest-resolved source.
    Match,
    /// Figma's value diverges from the manifest-resolved source.
    ValueMismatch { design_data: Value, figma: Value },
    /// A Figma variable with no corresponding design-data token.
    FigmaOnly,
    /// A design-data token the generator would export, but no matching
    /// Figma variable exists in the file.
    DesignDataOnly,
    /// Covered by neither an override (multi-mode divergent) nor a
    /// convertible value (unresolved alias, or an unhandled resolved type).
    SkippedUncovered { reason: String },
    /// A genuinely multi-mode variable (e.g. `.Color theme`'s Light/Dark/
    /// Wireframe) whose modes were compared individually against the
    /// design-data value resolved for that same named mode, rather than
    /// collapsed into one value. Present only when at least one mode isn't a
    /// [`DiffClass::Match`] — full agreement across modes is reported as a
    /// plain [`DiffClass::Match`] instead.
    MultiModeMismatch { modes: Vec<ModeDiff> },
    /// A genuinely multi-mode variable where no mode disagrees but at least
    /// one could not be compared (for example Dark matches and Light holds a
    /// value shape the diff cannot convert). Counted with
    /// [`DiffClass::SkippedUncovered`]; `modes` says which modes were compared.
    PartiallyUncovered { modes: Vec<ModeDiff> },
}

/// One Figma mode's classification within a [`DiffClass::MultiModeMismatch`].
#[derive(Debug, Clone, Serialize)]
pub struct ModeDiff {
    /// The Figma mode name (e.g. "Light", "Dark", "Wireframe").
    pub mode: String,
    /// Reuses [`DiffClass`] for the per-mode outcome — a mode can only ever
    /// land on `Match`, `ValueMismatch`, `FigmaOnly`, or `SkippedUncovered`
    /// (never `DesignDataOnly` or another `MultiModeMismatch`), but a
    /// dedicated enum for that subset isn't worth the duplication.
    #[serde(flatten)]
    pub class: DiffClass,
}

/// One entry in a [`DiffReport`]: a Figma variable name (or, for
/// [`DiffClass::DesignDataOnly`], the name the generator would produce)
/// paired with its classification.
#[derive(Debug, Clone, Serialize)]
pub struct DiffEntry {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub legacy_key: Option<String>,
    /// True when this variable's name came from the `--mapping` rename
    /// artifact rather than the default `{prefix}/{legacyKey}` convention.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub renamed: bool,
    #[serde(flatten)]
    pub class: DiffClass,
}

/// Per-category totals for a [`DiffReport`], for quick scanning.
#[derive(Debug, Clone, Serialize, Default)]
pub struct DiffCounts {
    pub matched: usize,
    pub value_mismatch: usize,
    pub figma_only: usize,
    pub design_data_only: usize,
    pub renamed: usize,
    pub skipped_uncovered: usize,
    pub multi_mode_mismatch: usize,
}

/// Value-level diff report: every Figma variable and every design-data
/// token the generator would export, classified.
#[derive(Debug, Clone, Serialize, Default)]
pub struct DiffReport {
    /// Sorted by name for stable, script-friendly output.
    pub entries: Vec<DiffEntry>,
    pub counts: DiffCounts,
    /// Figma modes (of collections with more than one) that neither the mode map
    /// nor the dataset covers. Set by the caller; empty without a mode map.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub unmapped_modes: Vec<String>,
}

/// `record` is whichever member of its set the key lookup found first. When the caller
/// pinned axes (`--contrast`), switch to the member of the same set that carries them,
/// but only when that member really does: a set with no such member keeps `record`.
fn pin_pinned_axes<'g>(
    graph: &'g TokenGraph,
    record: &'g design_data_core::graph::TokenRecord,
    pinned: &HashMap<String, String>,
) -> &'g design_data_core::graph::TokenRecord {
    let Some(concept_id) = record_concept_id(&record.raw).filter(|_| !pinned.is_empty()) else {
        return record;
    };
    let name_of = |r: &design_data_core::graph::TokenRecord| r.raw.get("name").cloned();
    let record_name = name_of(record);
    graph
        .resolve_concept_in_context(concept_id, pinned)
        .filter(|candidate| {
            let candidate_name = name_of(candidate);
            pinned.iter().all(|(axis, mode)| {
                let has_axis = |n: &Option<Value>| n.as_ref().and_then(|n| n.get(axis)).is_some();
                !has_axis(&record_name)
                    || candidate_name
                        .as_ref()
                        .and_then(|n| n.get(axis))
                        .and_then(Value::as_str)
                        == Some(mode.as_str())
            })
        })
        .unwrap_or(record)
}

/// How a diff reads a Figma file beyond the web defaults.
#[derive(Debug, Clone, Default)]
pub struct DiffConfig {
    /// Compare bare token names (`figma export --no-folder-prefix`).
    pub no_folder_prefix: bool,
    /// How a Figma variable name maps to a legacy key.
    pub name_rule: NameRule,
    /// Figma mode names to design-data mode names; `None` keeps the names as-is.
    pub mode_map: Option<ModeMap>,
    /// Axes pinned for every mode, for example `contrast` = `regular`.
    pub context: HashMap<String, String>,
}

/// Compare a genuinely multi-mode Figma variable (more than one populated
/// mode, backed by a design-data set) mode-by-mode against the design-data
/// value resolved for that same named mode, instead of [`collapse_modes`]'
/// single-value-or-give-up model — the entire point of `.Color theme` is that
/// its Light/Dark/Wireframe modes diverge, so requiring universal agreement
/// discards nearly 60% of that collection as `skipped-uncovered` today.
///
/// Rolls up to a plain [`DiffClass::Match`] when every mode agrees, to
/// [`DiffClass::SkippedUncovered`] when every mode is uncovered (no
/// design-data value to compare in any mode — a coverage gap, not a
/// divergence), to [`DiffClass::MultiModeMismatch`] when at least one mode
/// disagrees (listing every mode's own classification, matches included, for
/// context), else to [`DiffClass::PartiallyUncovered`]: some modes match and
/// the rest could not be compared.
fn diff_multimode(
    variable: &FigmaVariable,
    meta: &VariablesMeta,
    graph: &TokenGraph,
    legacy_key: &str,
    record: &design_data_core::graph::TokenRecord,
    leaf: &design_data_core::graph::TokenRecord,
    cfg: &DiffConfig,
) -> DiffClass {
    let collection = meta
        .variable_collections
        .get(&variable.variable_collection_id);
    let is_opacity = record_is_opacity(leaf);
    let is_font_name = record_is_font_name(leaf);
    let concept_id = record_concept_id(&record.raw);

    let mut mode_ids: Vec<&String> = variable.values_by_mode.keys().collect();
    mode_ids.sort();

    let mut modes = Vec::with_capacity(mode_ids.len());
    for mode_id in mode_ids {
        let mode_name = collection
            .and_then(|c| c.modes.iter().find(|m| &m.mode_id == mode_id))
            .map_or_else(|| mode_id.clone(), |m| m.name.clone());
        let mode_key = match &cfg.mode_map {
            Some(map) => match map.resolve(&mode_name) {
                Some(key) => key,
                None => continue,
            },
            None => mode_name.to_lowercase(),
        };

        let figma_value = variable
            .values_by_mode
            .get(mode_id)
            .and_then(|v| resolve_figma_value(meta, v, 0, Some(&mode_name)));

        // The design-data value resolved for this same named mode: align to
        // the matching set member via `resolve_set_member_in_context` (same
        // helper `scale_aligned_source_value` uses). A mode field we don't
        // recognize (or no concept_id) falls back to `leaf`'s own value, since
        // that's an ordinary single-valued token, not a real per-mode
        // divergence. A *recognized* mode field that fails to resolve (no
        // design-data member matches this Figma mode) is reported
        // `SkippedUncovered` below instead of being compared against an
        // unrelated mode's value.
        let dd_resolution = multimode_name_field(graph, &mode_key).map(|field| {
            let ctx = mode_ctx(&cfg.context, field, &mode_key);
            graph
                .resolve_relationship_ref_in_context(legacy_key, &ctx)
                .and_then(|rec| {
                    rec.resolve_leaf_in_context(graph, &ctx)
                        .raw
                        .get("value")
                        .cloned()
                })
                .or_else(|| {
                    // `record`'s own `conceptId` is only trustworthy as a
                    // fallback when `legacy_key` isn't CTR-backed at all —
                    // for a CTR with sibling records, `record` was resolved
                    // context-free and may be an arbitrary (e.g. Light)
                    // sibling, so falling back to *its* `conceptId` here for
                    // a mode none of the siblings actually cover would
                    // silently compare against the wrong palette step
                    // instead of reporting the mode uncovered.
                    (!graph.has_relationship_record(legacy_key))
                        .then(|| {
                            concept_id.and_then(|concept_id| {
                                resolve_set_member_in_context(
                                    graph,
                                    concept_id,
                                    field,
                                    &mode_key,
                                    &cfg.context,
                                )
                            })
                        })
                        .flatten()
                })
                .or_else(|| {
                    // A record that is not itself a member of this mode set (no
                    // `name.<field>`), for example a single-valued alias such as
                    // `accent-color-100` or a plain literal such as `static-blue-1000`,
                    // has one value for every mode. Resolve it in this mode's context
                    // (following its `$ref` chain if it has one). A set member that is
                    // merely missing this mode is excluded: `record` may then be an
                    // arbitrary sibling, so the mode stays uncovered.
                    (!graph.has_relationship_record(legacy_key)
                        && record.raw.get("name").and_then(|n| n.get(field)).is_none())
                    .then(|| {
                        resolve_ref_chain_in_context(graph, record, field, &mode_key, &cfg.context)
                    })
                    .flatten()
                })
        });

        let class = if let Some(None) = dd_resolution {
            DiffClass::SkippedUncovered {
                reason: "uncovered".to_string(),
            }
        } else {
            let dd_value = dd_resolution
                .flatten()
                .or_else(|| leaf.raw.get("value").cloned());
            match figma_value {
                None => DiffClass::SkippedUncovered {
                    reason: "unconvertible".to_string(),
                },
                Some(figma_value) => match diff_against_source(
                    &variable.resolved_type,
                    &figma_value,
                    dd_value.as_ref(),
                    is_opacity,
                    is_font_name,
                ) {
                    Ok(None) => DiffClass::Match,
                    Ok(Some(_)) if dd_value.is_none() => DiffClass::FigmaOnly,
                    Ok(Some(figma)) => DiffClass::ValueMismatch {
                        design_data: dd_value.clone().unwrap_or(Value::Null),
                        figma,
                    },
                    Err(()) => DiffClass::SkippedUncovered {
                        reason: "unconvertible".to_string(),
                    },
                },
            }
        };
        modes.push(ModeDiff {
            mode: mode_name,
            class,
        });
    }

    if modes.is_empty() {
        DiffClass::SkippedUncovered {
            reason: "no-mapped-mode".to_string(),
        }
    } else if modes.iter().all(|m| matches!(m.class, DiffClass::Match)) {
        DiffClass::Match
    } else if modes
        .iter()
        .all(|m| matches!(m.class, DiffClass::SkippedUncovered { .. }))
    {
        // No mode resolved to a design-data value at all: the concept isn't
        // covered per color-scheme, which is a coverage gap, not a per-mode
        // divergence — don't inflate MultiModeMismatch with it.
        DiffClass::SkippedUncovered {
            reason: "multimode-uncovered".to_string(),
        }
    } else if modes.iter().any(|m| {
        matches!(
            m.class,
            DiffClass::ValueMismatch { .. } | DiffClass::FigmaOnly
        )
    }) {
        DiffClass::MultiModeMismatch { modes }
    } else {
        // Some modes match and the rest could not be compared. No mode
        // disagrees, so this is a coverage gap, not a mismatch.
        DiffClass::PartiallyUncovered { modes }
    }
}

/// Read-only, value-level counterpart to
/// [`build_import_overrides`](super::overrides::build_import_overrides):
/// instead of emitting manifest overrides for divergent variables, classifies
/// *every* Figma variable and design-data token as match / value-mismatch /
/// figma-only / design-data-only / skipped-uncovered (with a `renamed` flag
/// when the `--mapping` artifact supplied the name).
///
/// `mapping` is the forward name-mapping artifact (legacy key → Figma name),
/// the same direction `figma export --mapping` and [`build_export_payload`]
/// use; this reverses it internally for the Figma-driven walk, which needs
/// the opposite direction (as `build_import_overrides` does).
///
/// The design-data-only pass reuses [`build_export_payload`] to compute the
/// set of Figma names the generator would produce (the same approach
/// `figma::audit::audit_names` uses for its `generated_only` bucket), so it
/// requires the file to contain the `.Color theme` and `.Platform scale`
/// collections `build_export_payload` targets.
pub fn diff_values(
    meta: &VariablesMeta,
    graph: &TokenGraph,
    mapping: Option<&HashMap<String, String>>,
) -> Result<DiffReport, FigmaError> {
    diff_values_with_config(meta, graph, mapping, &DiffConfig::default())
}

/// [`diff_values`] for a file whose generated variables use bare token names
/// (`figma export --no-folder-prefix`): a slash-less Figma name is taken as the
/// legacy key itself, and the design-data-only pass compares unprefixed names.
pub fn diff_values_with_options(
    meta: &VariablesMeta,
    graph: &TokenGraph,
    mapping: Option<&HashMap<String, String>>,
    no_folder_prefix: bool,
) -> Result<DiffReport, FigmaError> {
    let cfg = DiffConfig {
        no_folder_prefix,
        ..DiffConfig::default()
    };
    diff_values_with_config(meta, graph, mapping, &cfg)
}

/// [`diff_values`] with a name rule, a mode map and pinned axes (see [`DiffConfig`]).
pub fn diff_values_with_config(
    meta: &VariablesMeta,
    graph: &TokenGraph,
    mapping: Option<&HashMap<String, String>>,
    cfg: &DiffConfig,
) -> Result<DiffReport, FigmaError> {
    let no_folder_prefix = cfg.no_folder_prefix;
    let reversed: Option<HashMap<String, String>> =
        mapping.map(|m| m.iter().map(|(k, v)| (v.clone(), k.clone())).collect());

    let mut entries = Vec::new();
    let mut counts = DiffCounts::default();
    let mut seen: BTreeSet<String> = BTreeSet::new();

    let mut variables: Vec<&FigmaVariable> = meta
        .variables
        .values()
        .filter(|v| !v.remote && !cfg.name_rule.skips(v))
        .collect();
    variables.sort_by(|a, b| a.name.cmp(&b.name));

    for variable in variables {
        seen.insert(variable.name.clone());
        let renamed = reversed
            .as_ref()
            .is_some_and(|m| m.contains_key(&variable.name));
        if renamed {
            counts.renamed += 1;
        }

        // A bare (slash-less) Figma name — e.g. the single-mode
        // `S2.Color-theme` collection's opacity variables, which are all
        // `VARIABLE_ALIAS`es into `.Color theme` — never inverts via
        // `invert_name`'s `{prefix}/{legacyKey}` convention, so it can't
        // reach the alias-target fallback below unless that fallback runs
        // even when inversion itself fails outright (not just when it
        // inverts to something the graph can't resolve).
        let inverted = cfg
            .name_rule
            .invert(variable, reversed.as_ref())
            .or_else(|| {
                (no_folder_prefix && !variable.name.contains('/')).then(|| variable.name.clone())
            });
        let resolved = inverted
            .as_ref()
            .and_then(|legacy_key| {
                graph
                    .resolve_alias_key(legacy_key)
                    .or_else(|| graph.resolve_relationship_ref(legacy_key))
                    .map(|record| (legacy_key.clone(), record))
                    // A naive name inversion can coincidentally land on a real but
                    // wrong-shaped token: a multi-layer composite (e.g. `drop-shadow-
                    // dragged`'s array of shadow layers) has `value: [...]`, which no
                    // scalar Figma variable (COLOR/FLOAT/STRING) can hold — so a
                    // Figma alias named e.g. `Alias/drop-shadow/dragged` whose
                    // inverted name happens to equal that composite's own key isn't
                    // actually a match for it. Treat it as unresolved so the
                    // alias-target fallback below can find the real (flat) sibling
                    // token instead (e.g. `drop-shadow-dragged-color`).
                    .filter(|(_, record)| !record.raw.get("value").is_some_and(Value::is_array))
            })
            // A mobile file's names are authoritative: an alias chain would pair a
            // hand-named variable with its palette target and compare every mode
            // against that target's modes.
            .or_else(|| {
                (cfg.name_rule == NameRule::Web)
                    .then(|| {
                        resolve_alias_target(
                            variable,
                            meta,
                            graph,
                            reversed.as_ref(),
                            cfg.name_rule,
                        )
                    })
                    .flatten()
            });
        let Some((legacy_key, record)) = resolved else {
            counts.figma_only += 1;
            entries.push(DiffEntry {
                name: variable.name.clone(),
                legacy_key: inverted,
                renamed,
                class: DiffClass::FigmaOnly,
            });
            continue;
        };

        let leaf = record.resolve_leaf(graph);

        // A genuinely multi-mode variable backed by a design-data set (e.g.
        // `.Color theme`'s Light/Dark/Wireframe) diverging across modes is
        // the normal case, not the `collapse_modes` "give up" case below —
        // compare each mode against its own named design-data value instead
        // of requiring universal agreement. Single-mode variables and
        // tokens with no set to align to (ordinary single-value tokens) fall
        // through unchanged to the existing collapse-and-compare path.
        if variable.values_by_mode.len() > 1
            && (record_concept_id(&record.raw).is_some()
                || graph.has_relationship_record(&legacy_key))
        {
            let class = diff_multimode(variable, meta, graph, &legacy_key, record, leaf, cfg);
            match &class {
                DiffClass::Match => counts.matched += 1,
                DiffClass::SkippedUncovered { .. } | DiffClass::PartiallyUncovered { .. } => {
                    counts.skipped_uncovered += 1
                }
                _ => counts.multi_mode_mismatch += 1,
            }
            entries.push(DiffEntry {
                name: variable.name.clone(),
                legacy_key: Some(legacy_key),
                renamed,
                class,
            });
            continue;
        }

        let collapsed = match collapse_modes(variable, meta) {
            Ok(Some(v)) => v,
            Ok(None) => {
                counts.skipped_uncovered += 1;
                entries.push(DiffEntry {
                    name: variable.name.clone(),
                    legacy_key: Some(legacy_key),
                    renamed,
                    class: DiffClass::SkippedUncovered {
                        reason: "multimode-divergent".to_string(),
                    },
                });
                continue;
            }
            Err(()) => {
                counts.skipped_uncovered += 1;
                entries.push(DiffEntry {
                    name: variable.name.clone(),
                    legacy_key: Some(legacy_key),
                    renamed,
                    class: DiffClass::SkippedUncovered {
                        reason: "unconvertible".to_string(),
                    },
                });
                continue;
            }
        };

        // `record` may be one of several tokens sharing this legacy_key,
        // disambiguated only by `name.scale`/`name.colorScheme` (a scale-set's
        // desktop/mobile members, a color-set's light/dark/wireframe members).
        // Walking its alias chain context-free (`resolve_leaf`) can drop that
        // axis the moment a hop lands on another concept_id, degrading to an
        // arbitrary (first-indexed) member instead of staying on the same
        // scale/scheme the top-level record was picked for. Pin the chain to
        // that same axis, matching how a mode-less Figma variable's own alias
        // chain stays on one collection mode (its default) throughout.
        let record = pin_pinned_axes(graph, record, &cfg.context);
        let leaf = default_source_context(graph, record)
            .map(|ctx| record.resolve_leaf_in_context(graph, &ctx))
            .unwrap_or(leaf);

        let source_value = scale_aligned_source_value(variable, meta, graph, leaf, cfg);
        let is_opacity = record_is_opacity(leaf);
        let is_font_name = record_is_font_name(leaf);
        let class = match diff_against_source(
            &variable.resolved_type,
            &collapsed,
            source_value.as_ref(),
            is_opacity,
            is_font_name,
        ) {
            Ok(None) => {
                counts.matched += 1;
                DiffClass::Match
            }
            Ok(Some(figma_value)) => {
                counts.value_mismatch += 1;
                DiffClass::ValueMismatch {
                    design_data: source_value.clone().unwrap_or(Value::Null),
                    figma: figma_value,
                }
            }
            Err(()) => {
                counts.skipped_uncovered += 1;
                DiffClass::SkippedUncovered {
                    reason: "unconvertible".to_string(),
                }
            }
        };
        entries.push(DiffEntry {
            name: variable.name.clone(),
            legacy_key: Some(legacy_key),
            renamed,
            class,
        });
    }

    // Design-data-only pass: names the generator would produce that no real
    // Figma variable in the file covers.
    // A file missing the `.Color theme`/`.Platform scale` collections can't
    // produce an export payload at all; that's a reason to skip this one
    // pass, not to discard the Figma-driven diff already computed above.
    // The generator's names are web names and its collections need the web mode
    // sets, so the pass means nothing (and can fail) for a file named by another rule.
    if cfg.name_rule != NameRule::Web {
        entries.sort_by(|a, b| a.name.cmp(&b.name));
        return Ok(DiffReport {
            entries,
            counts,
            unmapped_modes: Vec::new(),
        });
    }
    let export_tokens = crate::mapping::export_tokens(graph)?;
    let specs = crate::mapping::collection_specs(&graph.mode_sets)?;
    let specs = if no_folder_prefix {
        crate::mapping::without_folder_prefix(specs)
    } else {
        specs
    };
    if let Ok((body, _summary)) = build_export_payload(&export_tokens, &specs, meta, mapping) {
        for action in &body.variables {
            if !seen.contains(&action.name) {
                let legacy_key = invert_name(&action.name, reversed.as_ref()).or_else(|| {
                    (no_folder_prefix && !action.name.contains('/')).then(|| action.name.clone())
                });
                // A legacy key that never resolved (e.g. a cascade-format
                // token with no usable `name`/`legacyKey` field) falls back
                // to its synthetic `path:index` graph key, which always
                // contains `.json:` — surface that as a skip, not a
                // misleading "real gap" entry.
                if action.name.contains(".json:") {
                    counts.skipped_uncovered += 1;
                    entries.push(DiffEntry {
                        name: action.name.clone(),
                        legacy_key,
                        renamed: false,
                        class: DiffClass::SkippedUncovered {
                            reason: "legacy-key-unresolved".to_string(),
                        },
                    });
                    continue;
                }
                counts.design_data_only += 1;
                entries.push(DiffEntry {
                    name: action.name.clone(),
                    legacy_key,
                    renamed: false,
                    class: DiffClass::DesignDataOnly,
                });
            }
        }
    }

    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(DiffReport {
        entries,
        counts,
        unmapped_modes: Vec::new(),
    })
}
