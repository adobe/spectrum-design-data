// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Cascade resolution: specificity, context matching, and the resolution engine.
//!
//! Implements the algorithm defined in `spec/cascade.md`:
//! 1. Filter candidates by context match (mode set values).
//! 2. Select by layer precedence: highest layer wins (Product > Platform > Foundation).
//! 3. Within a layer, select by specificity (non-default mode set count).
//! 4. Tie-break by document order (file path lexicographic, then array index).
//! 5. Resolve alias chain on the winner.

use std::collections::HashMap;

use crate::graph::{ModeSetRecord, TokenGraph, TokenRecord};
use crate::query::{matches_name_field, ComponentBindings};

// ── Resolution context ────────────────────────────────────────────────────────

/// Context for cascade resolution: the mode set modes being resolved.
///
/// # Example
/// ```
/// use design_data_core::cascade::ResolutionContext;
/// let ctx = ResolutionContext::new()
///     .with("colorScheme", "dark")
///     .with("scale", "mobile");
/// ```
#[derive(Debug, Clone, Default)]
pub struct ResolutionContext {
    /// Map of mode set name → requested mode value.
    pub mode_sets: HashMap<String, String>,
    /// Platform manifest mode set restrictions: mode set name → allowed mode values.
    /// Candidates naming a mode value absent from the allowed list are filtered out
    /// before context matching (spec cascade.md step 0). Empty = no restrictions.
    pub mode_set_restrictions: HashMap<String, Vec<String>>,
}

impl ResolutionContext {
    pub fn new() -> Self {
        Self::default()
    }

    /// Builder: add a mode set → mode pair.
    pub fn with(mut self, mode_set: impl Into<String>, mode: impl Into<String>) -> Self {
        self.mode_sets.insert(mode_set.into(), mode.into());
        self
    }

    /// Builder: add a mode set restriction (allowed modes for a given mode set).
    pub fn with_restriction(
        mut self,
        mode_set: impl Into<String>,
        allowed: Vec<impl Into<String>>,
    ) -> Self {
        self.mode_set_restrictions.insert(
            mode_set.into(),
            allowed.into_iter().map(Into::into).collect(),
        );
        self
    }
}

// ── Specificity ───────────────────────────────────────────────────────────────

/// Compute the specificity of a token's name object against declared mode sets.
///
/// Specificity = count of mode set fields on the name object whose value is
/// **not** the declared default for that mode set. Non-mode-set fields
/// (`property`, `component`, `state`, etc.) are ignored.
///
/// Per spec `cascade.md`: default mode set values MUST NOT contribute to
/// specificity.
pub fn specificity(
    name_obj: &serde_json::Map<String, serde_json::Value>,
    mode_sets: &[ModeSetRecord],
) -> u32 {
    let mut count = 0u32;
    for ms in mode_sets {
        if let Some(val) = name_obj.get(&ms.name).and_then(|v| v.as_str()) {
            if val != ms.default_mode {
                count += 1;
            }
        }
        // Absent mode set field → matches default → does not increase specificity.
    }
    count
}

// ── Context matching ──────────────────────────────────────────────────────────

/// Returns `true` if a token's name object matches the given resolution context.
///
/// Matching rules (per spec `cascade.md`):
/// - Mode set present in **context** but **absent** from name object → matches
///   any value (the token applies to all modes for that mode set).
/// - Mode set present in **both** → must match exactly.
/// - Mode set in name object but **not** in context → ignored.
pub fn matches_context(
    name_obj: &serde_json::Map<String, serde_json::Value>,
    context: &ResolutionContext,
) -> bool {
    for (ms_name, ctx_mode) in &context.mode_sets {
        if let Some(token_mode) = name_obj.get(ms_name).and_then(|v| v.as_str()) {
            if token_mode != ctx_mode {
                return false;
            }
        }
        // Mode set absent from name → wildcard, no rejection.
    }
    true
}

// ── Resolution engine ─────────────────────────────────────────────────────────

/// Resolve the winning token for a given context.
///
/// Applies the full cascade algorithm from `spec/cascade.md`:
/// 1. Filter to tokens whose name object matches `context`.
/// 2. Sort by layer descending (Product > Platform > Foundation).
/// 3. Within a layer, sort by specificity descending.
/// 4. Tie-break by document order: lexicographically earlier file path wins;
///    within the same file, lower `index` wins.
///
/// Returns `None` when no candidate matches the context.
pub fn resolve<'a>(graph: &'a TokenGraph, context: &ResolutionContext) -> Option<&'a TokenRecord> {
    // 0. Collect all candidates, then apply platform mode-set restrictions (spec cascade.md step 0).
    //    Candidates that set a mode set field to a disallowed value are filtered out before
    //    context matching. Candidates that omit the mode set field (wildcard) are not affected —
    //    restriction is orthogonal to matches_context, which only checks explicit name-object fields.
    let restriction_filter = |t: &&TokenRecord| -> bool {
        if context.mode_set_restrictions.is_empty() {
            return true;
        }
        let Some(name_obj) = t.raw.get("name").and_then(|v| v.as_object()) else {
            return true;
        };
        for (ms_name, allowed) in &context.mode_set_restrictions {
            if let Some(mode) = name_obj.get(ms_name).and_then(|v| v.as_str()) {
                if !allowed.iter().any(|a| a == mode) {
                    return false;
                }
            }
            // Mode set absent from name object → wildcard → passes restriction filter.
        }
        true
    };

    // 1. Collect candidates with a `name` object matching the context.
    let mut candidates: Vec<&TokenRecord> = graph
        .tokens
        .values()
        .filter(restriction_filter)
        .filter(|t| {
            t.raw
                .get("name")
                .and_then(|v| v.as_object())
                .is_some_and(|name_obj| matches_context(name_obj, context))
        })
        .collect();

    if candidates.is_empty() {
        return None;
    }

    // 2. Sort: layer descending, then specificity descending, then document order.
    candidates.sort_by(|a, b| {
        let spec_a = a
            .raw
            .get("name")
            .and_then(|v| v.as_object())
            .map(|n| specificity(n, &graph.mode_sets))
            .unwrap_or(0);
        let spec_b = b
            .raw
            .get("name")
            .and_then(|v| v.as_object())
            .map(|n| specificity(n, &graph.mode_sets))
            .unwrap_or(0);
        b.layer
            .cmp(&a.layer) // descending layer: Product > Platform > Foundation
            .then_with(|| spec_b.cmp(&spec_a)) // descending specificity
            .then_with(|| a.file.cmp(&b.file)) // lex file path
            .then_with(|| a.index.cmp(&b.index)) // document order within file
    });

    candidates.into_iter().next()
}

// ── Property-scoped resolution ────────────────────────────────────────────────

/// One candidate returned by [`resolve_property`]: a token matching the
/// requested property, its cascade specificity, and whether it won resolution.
#[derive(Debug, Clone)]
pub struct ResolvedCandidate {
    pub record: TokenRecord,
    pub specificity: u32,
    pub is_winner: bool,
    pub deprecated: bool,
}

/// Optional non-mode-set fields used to narrow property resolution.
#[derive(Debug, Clone, Default)]
pub struct PropertyNarrowing {
    pub component: Option<String>,
    pub variant: Option<String>,
    pub state: Option<String>,
    pub color_role: Option<String>,
    pub exclude_deprecated: bool,
}

impl PropertyNarrowing {
    fn matches(&self, record: &TokenRecord, bindings: &ComponentBindings) -> bool {
        if let Some(component) = self.component.as_deref() {
            if !bindings.matches(&record.raw, component) {
                return false;
            }
        }
        let fields = [
            ("variant", self.variant.as_deref()),
            ("state", self.state.as_deref()),
            ("colorRole", self.color_role.as_deref()),
        ];
        fields.into_iter().all(|(key, value)| {
            value.is_none_or(|value| matches_name_field(&record.raw, key, value))
        })
    }
}

/// Resolve all tokens whose `name.property` equals `property`, ranked by cascade
/// precedence, with the winning token flagged.
///
/// Builds a property-filtered subgraph (preserving full records and their cascade
/// `layer` so Platform-layer manifest overrides correctly win over Foundation
/// tokens), sorts candidates by layer/specificity/document order, and runs
/// [`resolve`] on the subgraph to determine the winner.
pub fn resolve_property(
    graph: &TokenGraph,
    property: &str,
    ctx: &ResolutionContext,
) -> Vec<ResolvedCandidate> {
    resolve_property_narrowed(graph, property, ctx, &PropertyNarrowing::default())
}

/// Resolve property candidates with optional name-object narrowing.
pub fn resolve_property_narrowed(
    graph: &TokenGraph,
    property: &str,
    ctx: &ResolutionContext,
    narrowing: &PropertyNarrowing,
) -> Vec<ResolvedCandidate> {
    let bindings = if narrowing.component.is_some() {
        ComponentBindings::build(graph)
    } else {
        ComponentBindings::default()
    };
    let candidates: Vec<TokenRecord> = graph
        .tokens
        .values()
        .filter(|t| {
            t.raw
                .get("name")
                .and_then(|v| v.as_object())
                .and_then(|n| n.get("property"))
                .and_then(|v| v.as_str())
                == Some(property)
        })
        .filter(|t| narrowing.matches(t, &bindings))
        .filter(|t| {
            !narrowing.exclude_deprecated
                || t.raw
                    .get("lifecycle")
                    .and_then(|v| v.get("deprecatedIn"))
                    .is_none()
        })
        .cloned()
        .collect();

    if candidates.is_empty() {
        return Vec::new();
    }

    let filtered_graph =
        TokenGraph::from_records(candidates).with_mode_sets(graph.mode_sets.clone());

    let mut with_spec: Vec<(&TokenRecord, u32)> = filtered_graph
        .tokens
        .values()
        .map(|t| {
            let s = t
                .raw
                .get("name")
                .and_then(|v| v.as_object())
                .map(|n| specificity(n, &filtered_graph.mode_sets))
                .unwrap_or(0);
            (t, s)
        })
        .collect();

    with_spec.sort_by(|(a, sa), (b, sb)| {
        b.layer
            .cmp(&a.layer)
            .then_with(|| sb.cmp(sa))
            .then_with(|| a.file.cmp(&b.file))
            .then_with(|| a.index.cmp(&b.index))
    });

    let is_deprecated = |t: &TokenRecord| {
        t.raw
            .get("lifecycle")
            .and_then(|v| v.get("deprecatedIn"))
            .is_some()
    };
    // A deprecated token only wins when no active token matches the context.
    let winner = resolve(&filtered_graph, ctx)
        .filter(|w| !is_deprecated(w))
        .or_else(|| {
            let active: Vec<TokenRecord> = filtered_graph
                .tokens
                .values()
                .filter(|t| !is_deprecated(t))
                .cloned()
                .collect();
            let active_graph =
                TokenGraph::from_records(active).with_mode_sets(graph.mode_sets.clone());
            resolve(&active_graph, ctx)
                .map(|w| w.name.clone())
                .and_then(|name| filtered_graph.tokens.get(&name))
                .or_else(|| resolve(&filtered_graph, ctx))
        });

    with_spec
        .into_iter()
        .map(|(t, spec)| ResolvedCandidate {
            record: t.clone(),
            specificity: spec,
            is_winner: winner.map(|w| w.name == t.name).unwrap_or(false),
            deprecated: t
                .raw
                .get("lifecycle")
                .and_then(|v| v.get("deprecatedIn"))
                .is_some(),
        })
        .collect()
}

// ── Dataset-wide resolution ────────────────────────────────────────────────────

/// Stable identity key for a token's name object with mode-set fields removed —
/// two tokens sharing this key are cascade siblings: the same logical token slot,
/// differing only by mode-set values (and cascade layer). Used by
/// [`resolve_dataset`] to group candidates, instead of grouping by `property`
/// alone (too coarse — many distinct tokens, e.g. differing `state`/`variant`/
/// `colorRole`, share a property name).
pub fn token_identity_key(
    name_obj: &serde_json::Map<String, serde_json::Value>,
    mode_sets: &[ModeSetRecord],
) -> String {
    let mode_set_names: std::collections::HashSet<&str> =
        mode_sets.iter().map(|m| m.name.as_str()).collect();
    let mut entries: Vec<(&str, String)> = name_obj
        .iter()
        .filter(|(k, _)| !mode_set_names.contains(k.as_str()))
        .map(|(k, v)| (k.as_str(), v.to_string()))
        .collect();
    entries.sort();
    entries
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&")
}

/// Resolve every distinct token in the dataset for a given context: group tokens
/// into cascade-sibling sets via [`token_identity_key`], then resolve the winner
/// of each group with [`resolve`]. Unlike [`resolve_property`] (grouped by
/// `property` alone), this yields exactly one winner per distinct token identity,
/// so tokens sharing a property but differing by state/variant/colorRole are not
/// collapsed into one arbitrary winner.
pub fn resolve_dataset(graph: &TokenGraph, ctx: &ResolutionContext) -> Vec<TokenRecord> {
    let mut groups: HashMap<String, Vec<TokenRecord>> = HashMap::new();
    for t in graph.tokens.values() {
        let key = t
            .raw
            .get("name")
            .and_then(|v| v.as_object())
            .map(|n| token_identity_key(n, &graph.mode_sets))
            .unwrap_or_default();
        groups.entry(key).or_default().push(t.clone());
    }

    groups
        .into_values()
        .filter_map(|candidates| {
            let sub = TokenGraph::from_records(candidates).with_mode_sets(graph.mode_sets.clone());
            resolve(&sub, ctx).cloned()
        })
        .collect()
}

// ── Resolve context helpers ───────────────────────────────────────────────────

/// Parse a comma-separated `property=<name>,<modeSet>=<mode>,...` expression into a
/// `(property, ResolutionContext)` pair.
///
/// The `property` key is special: its value becomes the first return value; all other
/// `key=value` pairs are inserted into the context.  Unknown keys are silently ignored
/// (no token query semantics here — just mode-set dimension bindings).
///
/// ```rust
/// use design_data_core::cascade::parse_resolve_context;
/// let (prop, ctx) = parse_resolve_context("property=color,colorScheme=dark").unwrap();
/// assert_eq!(prop, "color");
/// ```
pub fn parse_resolve_context(expr: &str) -> Result<(String, ResolutionContext), String> {
    let mut property: Option<String> = None;
    let mut ctx = ResolutionContext::new();
    for pair in expr.split(',') {
        let pair = pair.trim();
        if let Some((k, v)) = pair.split_once('=') {
            let k = k.trim();
            let v = v.trim();
            if k == "property" {
                property = Some(v.to_string());
            } else if !k.is_empty() && !v.is_empty() {
                ctx = ctx.with(k, v);
            }
        }
    }
    let prop = property.ok_or_else(|| "missing property= in expression".to_string())?;
    if prop.is_empty() {
        return Err("property value must not be empty".to_string());
    }
    Ok((prop, ctx))
}

/// Apply a set of manifest mode-set restrictions to a `ResolutionContext`.
///
/// Each `(mode_set, allowed_modes)` pair from the manifest is added to the context as a
/// restriction.  This is the same operation both CLI and TUI perform before calling
/// [`resolve_property`].
pub fn apply_restrictions(
    ctx: ResolutionContext,
    restrictions: &HashMap<String, Vec<String>>,
) -> ResolutionContext {
    restrictions.iter().fold(ctx, |acc, (mode_set, allowed)| {
        acc.with_restriction(mode_set.clone(), allowed.clone())
    })
}

// ── Legacy-slug reference resolution ─────────────────────────────────────────

/// The resolved value and alias chain from [`resolve_reference`].
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ReferenceChainResult {
    /// The resolved terminal value (absent when all aliases in the chain dangle).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<serde_json::Value>,
    /// Ordered list: original `{slug}` → intermediate `{name}` hops → terminal value string.
    pub chain: Vec<String>,
}

/// Resolve a legacy token reference by slug in a given context, returning the
/// terminal value and the full alias chain.
///
/// This is the engine-agnostic core of `Dataset.resolveReference` (wasm surface).
/// It bridges the legacy *object-map* slug model used by `docs/s2-tokens-viewer`
/// to the cascade dataset: `{blue-100}` → UUID alias chain → `"rgb(245, 249, 255)"`.
///
/// `ctx` maps cascade name-object field names to their requested values, e.g.
/// `{"colorScheme": "dark"}` or `{"scale": "mobile"}`.
///
/// When an alias targets a **set-level UUID** (a common pattern after `migrate convert`
/// explodes color-set tokens into per-mode records), [`TokenGraph::resolve_alias_in_context`]
/// picks the mode-appropriate child so chains traverse the correct light/dark/wireframe
/// variant.
///
/// Graceful degradation: if the chain dangling (a `$ref` target is absent), the walk
/// stops and returns whatever value/chain was accumulated so far.  Callers receive a
/// `ReferenceChainResult` with `value: None` rather than an error.
///
/// Returns `None` when no token matches `slug` at all.
pub fn resolve_reference(
    graph: &TokenGraph,
    slug: &str,
    ctx: &std::collections::HashMap<String, String>,
) -> Option<ReferenceChainResult> {
    resolve_reference_in(graph, slug, ctx, None)
}

/// Legacy name (or direct graph key) → keys into `TokenGraph::tokens`, for
/// [`resolve_reference_in`].
pub type LegacyKeys = std::collections::HashMap<String, Vec<String>>;

/// Build the [`LegacyKeys`] index of `graph`: one pass instead of one per reference.
pub fn legacy_keys(graph: &TokenGraph) -> LegacyKeys {
    use crate::naming::extract_legacy_key_in;
    let mut index = LegacyKeys::new();
    for (key, t) in &graph.tokens {
        let legacy = t
            .raw
            .get("name")
            .and_then(|n| extract_legacy_key_in(graph.registry(), n));
        if let Some(k) = &legacy {
            index.entry(k.clone()).or_default().push(key.clone());
        }
        if legacy.as_deref() != Some(t.name.as_str()) {
            index.entry(t.name.clone()).or_default().push(key.clone());
        }
    }
    index
}

/// [`resolve_reference`] that finds the candidates in a prebuilt `index` ([`legacy_keys`]) when
/// one is given, instead of scanning every token.
pub fn resolve_reference_in(
    graph: &TokenGraph,
    slug: &str,
    ctx: &std::collections::HashMap<String, String>,
    index: Option<&LegacyKeys>,
) -> Option<ReferenceChainResult> {
    use crate::naming::extract_legacy_key_in;
    let reg = graph.registry();

    // Strip optional `{…}` wrapper.
    let name = slug.trim().trim_start_matches('{').trim_end_matches('}');

    // Collect all cascade tokens whose computed legacy key equals `name`,
    // or whose direct graph key equals `name` (object-format legacy tokens).
    let candidates: Vec<&crate::graph::TokenRecord> = match index {
        Some(i) => i
            .get(name)
            .into_iter()
            .flatten()
            .filter_map(|k| graph.tokens.get(k))
            .collect(),
        None => graph
            .tokens
            .values()
            .filter(|t| {
                let legacy_match = t
                    .raw
                    .get("name")
                    .and_then(|n| extract_legacy_key_in(reg, n))
                    .is_some_and(|k| k == name);
                let direct_match = t.name == name;
                legacy_match || direct_match
            })
            .collect(),
    };

    if candidates.is_empty() {
        return None;
    }

    // Pick the candidate with the most name-object fields matching the context.
    // Tie-break is stable: secondary-sort by uuid ascending so repeated calls
    // with the same arguments always return the same token.
    let best = candidates
        .iter()
        .max_by(|a, b| {
            let sa = crate::graph::name_ctx_score(&a.raw, ctx);
            let sb = crate::graph::name_ctx_score(&b.raw, ctx);
            sa.cmp(&sb).then_with(|| {
                // Lower uuid string = higher priority (stable, deterministic).
                let ua = a.uuid.as_deref().unwrap_or("");
                let ub = b.uuid.as_deref().unwrap_or("");
                ub.cmp(ua) // reversed: max_by, so larger comparator = winner
            })
        })
        .copied()
        .expect("candidates is non-empty"); // safe

    // Build the chain by walking alias edges, using context-aware set resolution.
    let mut chain: Vec<String> = vec![format!("{{{name}}}")];
    let mut current = best;
    let mut seen = std::collections::HashSet::new();
    seen.insert(current.name.clone());

    while let Some(alias_target) = current.alias_target.as_deref() {
        let Some(next) = graph.resolve_alias_in_context(alias_target, ctx) else {
            break; // dangling ref — degrade gracefully
        };
        if !seen.insert(next.name.clone()) {
            break; // cycle guard
        }
        // Represent the hop as `{legacy-key}` when derivable, else as UUID.
        let hop_label = next
            .raw
            .get("name")
            .and_then(|n| extract_legacy_key_in(reg, n))
            .map(|k| format!("{{{k}}}"))
            .unwrap_or_else(|| format!("(uuid:{})", next.uuid.as_deref().unwrap_or("?")));
        chain.push(hop_label);
        current = next;
    }

    // Append the terminal value as the last chain entry.
    let value = current.raw.get("value").cloned();
    if let Some(ref v) = value {
        chain.push(match v {
            serde_json::Value::String(s) => s.clone(),
            other => other.to_string(),
        });
    }

    Some(ReferenceChainResult { value, chain })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use serde_json::json;

    use super::*;
    use crate::graph::{Layer, ModeSetRecord, TokenGraph, TokenRecord};

    fn color_scheme_mode_set() -> ModeSetRecord {
        ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".into(),
            modes: vec!["light".into(), "dark".into(), "wireframe".into()],
            default_mode: "light".into(),
        }
    }

    fn scale_mode_set() -> ModeSetRecord {
        ModeSetRecord {
            file: PathBuf::from("mode-sets/scale.json"),
            name: "scale".into(),
            modes: vec!["desktop".into(), "mobile".into()],
            default_mode: "desktop".into(),
        }
    }

    // ── specificity ──────────────────────────────────────────────────────────

    #[test]
    fn specificity_zero_for_no_mode_sets() {
        let name = json!({"property": "foo"});
        let mode_sets = [color_scheme_mode_set()];
        assert_eq!(specificity(name.as_object().unwrap(), &mode_sets), 0);
    }

    #[test]
    fn specificity_zero_for_default_value() {
        let name = json!({"property": "foo", "colorScheme": "light"});
        let mode_sets = [color_scheme_mode_set()]; // default is "light"
        assert_eq!(specificity(name.as_object().unwrap(), &mode_sets), 0);
    }

    #[test]
    fn specificity_one_for_non_default() {
        let name = json!({"property": "foo", "colorScheme": "dark"});
        let mode_sets = [color_scheme_mode_set()];
        assert_eq!(specificity(name.as_object().unwrap(), &mode_sets), 1);
    }

    #[test]
    fn specificity_two_for_two_non_defaults() {
        let name = json!({"property": "foo", "colorScheme": "dark", "scale": "mobile"});
        let mode_sets = [color_scheme_mode_set(), scale_mode_set()];
        assert_eq!(specificity(name.as_object().unwrap(), &mode_sets), 2);
    }

    // ── matches_context ──────────────────────────────────────────────────────

    #[test]
    fn matches_when_token_omits_mode_set() {
        let name = json!({"property": "foo"}); // no colorScheme
        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        assert!(matches_context(name.as_object().unwrap(), &ctx));
    }

    #[test]
    fn matches_when_mode_set_values_equal() {
        let name = json!({"property": "foo", "colorScheme": "dark"});
        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        assert!(matches_context(name.as_object().unwrap(), &ctx));
    }

    #[test]
    fn no_match_when_mode_set_values_differ() {
        let name = json!({"property": "foo", "colorScheme": "light"});
        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        assert!(!matches_context(name.as_object().unwrap(), &ctx));
    }

    // ── resolve ──────────────────────────────────────────────────────────────

    #[test]
    fn resolve_returns_none_for_empty_graph() {
        let g = TokenGraph::default();
        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        assert!(resolve(&g, &ctx).is_none());
    }

    #[test]
    fn resolve_picks_matching_token() {
        let g = TokenGraph::from_pairs(vec![
            (
                "t-light".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg"}, "value": "#fff"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        let winner = resolve(&g, &ctx).expect("should find a winner");
        // dark-specific token has higher specificity than the base token
        assert_eq!(
            winner
                .raw
                .get("name")
                .unwrap()
                .get("colorScheme")
                .unwrap()
                .as_str()
                .unwrap(),
            "dark"
        );
    }

    #[test]
    fn resolve_falls_back_to_base_token_when_no_specific_match() {
        let g = TokenGraph::from_pairs(vec![(
            "t-base".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "bg"}, "value": "#fff"}),
        )])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        // Asking for dark, only base token exists — base matches (wildcard)
        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        assert!(resolve(&g, &ctx).is_some());
    }

    #[test]
    fn resolve_tie_broken_by_file_order() {
        let g = TokenGraph::from_pairs(vec![
            (
                "t1".into(),
                PathBuf::from("a.tokens.json"), // lex-first file
                json!({"name": {"property": "bg"}, "value": "#aaa"}),
            ),
            (
                "t2".into(),
                PathBuf::from("b.tokens.json"),
                json!({"name": {"property": "bg"}, "value": "#bbb"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new();
        let winner = resolve(&g, &ctx).expect("should find a winner");
        // a.tokens.json comes before b.tokens.json lexicographically
        assert_eq!(winner.file, PathBuf::from("a.tokens.json"));
    }

    // ── mode-set restrictions ────────────────────────────────────────────────

    #[test]
    fn restriction_filters_out_disallowed_mode_candidate() {
        // Only light is allowed; dark token should be filtered out.
        let g = TokenGraph::from_pairs(vec![
            (
                "t-light".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "light"}, "value": "#fff"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new()
            .with("colorScheme", "light")
            .with_restriction("colorScheme", vec!["light"]);
        let winner = resolve(&g, &ctx).expect("should find the light candidate");
        assert_eq!(
            winner
                .raw
                .get("name")
                .unwrap()
                .get("colorScheme")
                .unwrap()
                .as_str()
                .unwrap(),
            "light"
        );
    }

    #[test]
    fn restriction_allows_wildcard_candidate_through() {
        // Wildcard token (no colorScheme) survives even when dark is restricted.
        let g = TokenGraph::from_pairs(vec![
            (
                "t-wildcard".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg"}, "value": "#ccc"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new()
            .with("colorScheme", "light")
            .with_restriction("colorScheme", vec!["light"]);
        let winner = resolve(&g, &ctx).expect("wildcard should survive");
        // t-dark is filtered; t-wildcard wins.
        assert!(
            winner.raw.get("name").unwrap().get("colorScheme").is_none(),
            "wildcard token should win"
        );
    }

    #[test]
    fn restriction_returns_none_when_all_candidates_are_restricted() {
        // Only dark token exists; restriction allows only light → no candidate survives.
        let g = TokenGraph::from_pairs(vec![(
            "t-dark".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
        )])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new()
            .with("colorScheme", "light")
            .with_restriction("colorScheme", vec!["light"]);
        assert!(resolve(&g, &ctx).is_none());
    }

    #[test]
    fn empty_restrictions_do_not_change_behavior() {
        let g = TokenGraph::from_pairs(vec![(
            "t-dark".into(),
            PathBuf::from("a.tokens.json"),
            json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
        )])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        // No restrictions set — dark token resolves normally.
        assert!(resolve(&g, &ctx).is_some());
    }

    #[test]
    fn product_layer_beats_foundation_layer() {
        // Foundation token with same name-object as the Product override.
        let foundation = TokenRecord {
            name: "foundation-bg".into(),
            file: PathBuf::from("foundation.tokens.json"),
            index: 0,
            schema_url: None,
            uuid: Some("uuid-bg".into()),
            alias_target: None,
            raw: json!({"name": {"property": "bg"}, "uuid": "uuid-bg", "value": "#foundation"}),
            layer: Layer::Foundation,
        };
        // Product override: same name-object, overrides value.
        let product = TokenRecord {
            name: "product-context:uuid-bg:0".into(),
            file: PathBuf::from("product-context.json"),
            index: 0,
            schema_url: None,
            uuid: Some("uuid-bg".into()),
            alias_target: None,
            raw: json!({"name": {"property": "bg"}, "uuid": "uuid-bg", "value": "#product"}),
            layer: Layer::Product,
        };
        let g = TokenGraph::from_records(vec![foundation, product]);
        let ctx = ResolutionContext::new();
        let winner = resolve(&g, &ctx).expect("should find a winner");
        assert_eq!(winner.layer, Layer::Product);
        assert_eq!(
            winner.raw.get("value").and_then(|v| v.as_str()),
            Some("#product")
        );
    }

    // ── resolve_property ─────────────────────────────────────────────────────

    #[test]
    fn resolve_property_flags_winner_and_filters_by_property() {
        let g = TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "value": "#aaa"}),
            ),
            (
                "btn-fg".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "color", "component": "button"}, "value": "#111"}),
            ),
        ]);
        let ctx = ResolutionContext::new();
        let results = resolve_property(&g, "background-color", &ctx);
        assert_eq!(results.len(), 1);
        assert!(results[0].is_winner);
        assert_eq!(results[0].record.name, "btn-bg");
        assert!(!results[0].deprecated);
    }

    #[test]
    fn resolve_property_narrowed_matches_scalar_and_array_name_fields() {
        let g = TokenGraph::from_pairs(vec![
            (
                "default".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "background-color", "variant": "accent", "state": ["hover"]}, "value": "#aaa"}),
            ),
            (
                "subdued".into(),
                PathBuf::from("b.json"),
                json!({"name": {"property": "background-color", "variant": "subdued", "state": ["down"]}, "value": "#bbb"}),
            ),
        ]);
        let ctx = ResolutionContext::new();
        let narrowing = PropertyNarrowing {
            variant: Some("subdued".into()),
            state: Some("down".into()),
            ..Default::default()
        };
        let results = resolve_property_narrowed(&g, "background-color", &ctx, &narrowing);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].record.name, "subdued");
    }

    #[test]
    fn resolve_property_narrowed_matches_component_via_ctr_binding() {
        use crate::graph::RelationshipRecord;
        let g = TokenGraph::from_pairs(vec![
            (
                "btn".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "background-color"}, "value": "#aaa", "uuid": "u-btn"}),
            ),
            (
                "other".into(),
                PathBuf::from("b.json"),
                json!({"name": {"property": "background-color"}, "value": "#bbb", "uuid": "u-other"}),
            ),
        ])
        .with_relationships(vec![RelationshipRecord {
            file: PathBuf::from("relationships/button.json"),
            index: 0,
            uuid: None,
            raw: json!({"scope": {"component": "button"}, "$ref": "u-btn"}),
        }]);
        let results = resolve_property_narrowed(
            &g,
            "background-color",
            &ResolutionContext::new(),
            &PropertyNarrowing {
                component: Some("button".into()),
                ..Default::default()
            },
        );
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].record.name, "btn");
    }

    #[test]
    fn resolve_property_narrowed_prefers_active_winner_over_deprecated() {
        let g = TokenGraph::from_pairs(vec![
            (
                "old".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "variant": "negative"}, "value": "#aaa", "lifecycle": {"deprecatedIn": "1.0.0"}}),
            ),
            (
                "new".into(),
                PathBuf::from("b.json"),
                json!({"name": {"property": "bg"}, "value": "#bbb"}),
            ),
        ]);
        let results = resolve_property_narrowed(
            &g,
            "bg",
            &ResolutionContext::new(),
            &PropertyNarrowing::default(),
        );
        let winner = results.iter().find(|c| c.is_winner).unwrap();
        assert_eq!(winner.record.name, "new");
    }

    #[test]
    fn resolve_property_narrowed_matches_color_role_and_component() {
        let g = TokenGraph::from_pairs(vec![
            (
                "accent".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "color", "colorRole": "accent"}, "value": "#aaa"}),
            ),
            (
                "tabs".into(),
                PathBuf::from("b.json"),
                json!({"name": {"property": "thickness", "component": "tabs"}, "value": "1px"}),
            ),
            (
                "other".into(),
                PathBuf::from("c.json"),
                json!({"name": {"property": "thickness", "component": "slider"}, "value": "2px"}),
            ),
        ]);
        let ctx = ResolutionContext::new();

        let role_results = resolve_property_narrowed(
            &g,
            "color",
            &ctx,
            &PropertyNarrowing {
                color_role: Some("accent".into()),
                ..Default::default()
            },
        );
        assert_eq!(role_results.len(), 1);
        assert_eq!(role_results[0].record.name, "accent");

        let component_results = resolve_property_narrowed(
            &g,
            "thickness",
            &ctx,
            &PropertyNarrowing {
                component: Some("tabs".into()),
                ..Default::default()
            },
        );
        assert_eq!(component_results.len(), 1);
        assert_eq!(component_results[0].record.name, "tabs");
    }

    #[test]
    fn resolve_property_narrowed_can_exclude_deprecated_candidates() {
        let g = TokenGraph::from_pairs(vec![
            (
                "old".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "color"}, "lifecycle": {"deprecatedIn": "1.0.0"}, "value": "#aaa"}),
            ),
            (
                "new".into(),
                PathBuf::from("b.json"),
                json!({"name": {"property": "color"}, "value": "#bbb"}),
            ),
        ]);
        let ctx = ResolutionContext::new();
        let narrowing = PropertyNarrowing {
            exclude_deprecated: true,
            ..Default::default()
        };
        let results = resolve_property_narrowed(&g, "color", &ctx, &narrowing);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].record.name, "new");
    }

    #[test]
    fn resolve_property_respects_restrictions() {
        let g = TokenGraph::from_pairs(vec![
            (
                "t-light".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "light"}, "value": "#fff"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new()
            .with("colorScheme", "light")
            .with_restriction("colorScheme", vec!["light"]);
        let results = resolve_property(&g, "bg", &ctx);
        assert_eq!(results.len(), 2);
        let winner = results.iter().find(|c| c.is_winner).expect("winner");
        assert_eq!(
            winner.record.raw["name"]["colorScheme"].as_str(),
            Some("light")
        );
    }

    // ── resolve_dataset ────────────────────────────────────────────────────────

    #[test]
    fn resolve_dataset_keeps_distinct_tokens_sharing_a_property() {
        // Two tokens share `property: "background-color"` but differ by `state` —
        // not a mode-set field. resolve_property alone would collapse these into
        // one winner; resolve_dataset must keep both as distinct identities.
        let g = TokenGraph::from_pairs(vec![
            (
                "bg-default".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "background-color", "state": "default"}, "value": "#fff"}),
            ),
            (
                "bg-hover".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "background-color", "state": "hover"}, "value": "#eee"}),
            ),
        ]);
        let ctx = ResolutionContext::new();
        let mut winners = resolve_dataset(&g, &ctx);
        winners.sort_by(|a, b| a.name.cmp(&b.name));
        assert_eq!(winners.len(), 2);
        assert_eq!(winners[0].name, "bg-default");
        assert_eq!(winners[1].name, "bg-hover");
    }

    #[test]
    fn resolve_dataset_picks_mode_context_winner_per_identity() {
        // Same identity (property, no other distinguishing name fields) with two
        // colorScheme siblings — resolve_dataset should pick the context-matching one.
        let g = TokenGraph::from_pairs(vec![
            (
                "t-light".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "light"}, "value": "#fff"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#000"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        let winners = resolve_dataset(&g, &ctx);
        assert_eq!(winners.len(), 1);
        assert_eq!(winners[0].name, "t-dark");
    }

    // ── Layer ordering: Platform > Foundation ────────────────────────────────

    #[test]
    fn platform_layer_beats_foundation_layer() {
        // Foundation token and Platform override for the same name object.
        let foundation = TokenRecord {
            name: "foundation-bg".into(),
            file: PathBuf::from("foundation.tokens.json"),
            index: 0,
            schema_url: None,
            uuid: None,
            alias_target: None,
            raw: json!({"name": {"property": "bg"}, "value": "#foundation"}),
            layer: Layer::Foundation,
        };
        let platform = TokenRecord {
            name: "platform-bg".into(),
            file: PathBuf::from("platform.tokens.json"),
            index: 0,
            schema_url: None,
            uuid: None,
            alias_target: None,
            raw: json!({"name": {"property": "bg"}, "value": "#platform"}),
            layer: Layer::Platform,
        };
        let g = TokenGraph::from_records(vec![foundation, platform]);
        let ctx = ResolutionContext::new();
        let winner = resolve(&g, &ctx).expect("should find a winner");
        assert_eq!(winner.layer, Layer::Platform);
        assert_eq!(
            winner.raw.get("value").and_then(|v| v.as_str()),
            Some("#platform")
        );
    }

    // ── Specificity tie-break within same layer ──────────────────────────────

    #[test]
    fn higher_specificity_beats_lower_within_same_layer() {
        // Same layer (Foundation), different specificity.
        // dark token (colorScheme=dark, non-default) has specificity 1.
        // light token (colorScheme=light, IS default) has specificity 0.
        // When asking for dark, dark-specific token wins via specificity.
        let g = TokenGraph::from_pairs(vec![
            (
                "t-light".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "light"}, "value": "#light"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.tokens.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#dark"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set()]); // default_mode = "light"

        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        let winner = resolve(&g, &ctx).expect("should find a winner");
        // t-dark: colorScheme=dark (non-default) → specificity 1.
        // t-light: colorScheme=light (IS default) → specificity 0.
        // t-dark wins even though both files are the same.
        assert_eq!(winner.raw["name"]["colorScheme"].as_str(), Some("dark"));
    }

    #[test]
    fn equal_specificity_same_layer_falls_back_to_document_index() {
        // Two tokens in the same file: same layer, same specificity.
        // Lower index wins (document order).
        // Note: from_pairs sets index=0 for all tokens; use from_records instead
        // so we can control the index explicitly.
        use crate::graph::TokenRecord;
        let first = TokenRecord {
            name: "t-first".into(),
            file: PathBuf::from("same.json"),
            index: 0,
            schema_url: None,
            uuid: None,
            alias_target: None,
            raw: json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#first"}),
            layer: Layer::Foundation,
        };
        let second = TokenRecord {
            name: "t-second".into(),
            file: PathBuf::from("same.json"),
            index: 1, // higher index → loses tie-break
            schema_url: None,
            uuid: None,
            alias_target: None,
            raw: json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#second"}),
            layer: Layer::Foundation,
        };
        let g = TokenGraph::from_records(vec![first, second])
            .with_mode_sets(vec![color_scheme_mode_set()]);

        let ctx = ResolutionContext::new().with("colorScheme", "dark");
        let winner = resolve(&g, &ctx).expect("should find a winner");
        // Both have the same file path and same specificity (dark=non-default → 1).
        // t-first (index 0) beats t-second (index 1) via document order.
        assert_eq!(
            winner.raw.get("value").and_then(|v| v.as_str()),
            Some("#first")
        );
    }

    #[test]
    fn double_mode_set_token_beats_single_mode_set_token() {
        // Token with both colorScheme=dark AND scale=mobile has specificity 2.
        // Token with only colorScheme=dark has specificity 1.
        // The double-specific token wins when context matches both.
        let g = TokenGraph::from_pairs(vec![
            (
                "t-dark-mobile".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark", "scale": "mobile"}, "value": "#double"}),
            ),
            (
                "t-dark".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "#single"}),
            ),
        ])
        .with_mode_sets(vec![color_scheme_mode_set(), scale_mode_set()]);

        let ctx = ResolutionContext::new()
            .with("colorScheme", "dark")
            .with("scale", "mobile");
        let winner = resolve(&g, &ctx).expect("should find a winner");
        assert_eq!(
            winner.raw.get("value").and_then(|v| v.as_str()),
            Some("#double"),
            "double-specific token (specificity 2) should beat single-specific (specificity 1)"
        );
    }

    // ── parse_resolve_context ───────────────────────────────────────────────

    #[test]
    fn parse_resolve_context_accepts_arbitrary_mode_set_name() {
        // parse_resolve_context has no fixed vocabulary of mode-set names — any
        // `k=v` pair becomes a context entry — so a manifest-declared axis like
        // `interfaceLevel` (not a foundation mode set) works with zero code
        // changes, confirming no new CLI entry point is needed for it.
        let (prop, ctx) =
            parse_resolve_context("property=background-color,interfaceLevel=elevated").unwrap();
        assert_eq!(prop, "background-color");
        assert_eq!(
            ctx.mode_sets.get("interfaceLevel").map(String::as_str),
            Some("elevated")
        );
    }

    mod non_embedded {
        use super::*;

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
        fn legacy_keys_and_reference_chains_read_the_graph_registry() {
            let g = icon_graph();
            assert!(legacy_keys(&g).contains_key("zz-icon-long-size-100"));
            let ctx = std::collections::HashMap::new();
            assert!(resolve_reference_in(&g, "zz-icon-long-size-100", &ctx, None).is_some());
        }
    }
}
