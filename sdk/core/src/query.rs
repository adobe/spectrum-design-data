// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Query filter engine — parse and evaluate filter expressions against tokens.
//!
//! Implements the query notation defined in `spec/query.md`: `key=value` pairs
//! with `,` (AND), `|` (OR), `!=` (negation), and `*` (glob wildcard).

use std::collections::HashMap;

use crate::graph::{TokenGraph, TokenRecord};
use crate::registry::FieldCatalog;
use crate::CoreError;

// ── Allowed keys (per spec) ─────────────────────────────────────────────────

/// Keys that may appear in filter expressions.
pub(crate) const ALLOWED_KEYS: &[&str] = &[
    "property",
    "component",
    "variant",
    "state",
    "colorScheme",
    "scale",
    "contrast",
    "uuid",
    "$schema",
    "tier",
    "object",
    "anatomy",
    "colorRole",
];

/// Keys that are never indexed, so a query on them always scans: `tier` is derived from the
/// embedded field catalog, and the purpose fields are filters on the name only. The cache has
/// no table for them either, so an older cache needs no rebuild.
const SCAN_ONLY_KEYS: &[&str] = &["tier", "object", "anatomy", "colorRole"];

/// Return the list of filter keys that are meaningfully supported in the
/// embedded dataset.
///
/// `component` is included: few tokens carry `name.component`, so it is also
/// matched through Component/Token Relationship (CTR) entries — a token belongs
/// to a component when a CTR scoped to that component `$ref`s its `uuid` or
/// `conceptId` (see [`ComponentBindings`]).
pub fn indexed_fields() -> &'static [&'static str] {
    &[
        "property",
        "component",
        "variant",
        "state",
        "colorScheme",
        "scale",
        "contrast",
        "uuid",
        "$schema",
    ]
}

// ── AST types ───────────────────────────────────────────────────────────────

/// A parsed filter expression.
#[derive(Debug, Clone)]
pub struct TokenFilter {
    expr: FilterExpr,
}

impl TokenFilter {
    fn uses_key(&self, key: &str) -> bool {
        match &self.expr {
            FilterExpr::All => false,
            FilterExpr::Or(alts) => alts.iter().flatten().any(|c| c.key == key),
        }
    }

    /// If this filter is exactly one `key=value` equality condition (no `,`,
    /// `|`, `!=`, or `*`), return `(key, value)`. Used to choose the index-backed
    /// fast path in [`filter_with_index`].
    fn single_equality(&self) -> Option<(&str, &str)> {
        let FilterExpr::Or(alternatives) = &self.expr else {
            return None;
        };
        let [group] = alternatives.as_slice() else {
            return None;
        };
        let [cond] = group.as_slice() else {
            return None;
        };
        if cond.op != Operator::Eq || cond.value.contains('*') {
            return None;
        }
        Some((&cond.key, &cond.value))
    }
}

#[derive(Debug, Clone)]
enum FilterExpr {
    /// Universal match (empty expression).
    All,
    /// `|`-separated alternatives.
    Or(Vec<Vec<Condition>>),
}

/// Comparison operator.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Operator {
    Eq,
    NotEq,
}

/// A single `key=value` or `key!=value` condition.
#[derive(Debug, Clone)]
struct Condition {
    key: String,
    op: Operator,
    value: String,
}

// ── Parser ──────────────────────────────────────────────────────────────────

/// Parse a filter expression string into a `TokenFilter`.
///
/// Returns `CoreError` for syntax errors or unknown keys.
pub fn parse(input: &str) -> Result<TokenFilter, CoreError> {
    parse_with(input, validate_key)
}

/// Parse a platform-manifest query (`include`, `exclude`, `overrides[].target`).
///
/// Syntax is the same as [`parse`], but a key may be any field of the token name object
/// (`colorFamily`, `scaleIndex`, ...), matched exactly like the listed keys. Whether such a
/// key exists in the dataset is checked against a graph by [`check_manifest_keys`].
pub fn parse_manifest_query(input: &str) -> Result<TokenFilter, CoreError> {
    parse_with(input, validate_manifest_key)
}

/// Name-object field names a manifest query may use: every field some token's name object
/// carries, plus the fields catalog. Take it from the unfiltered foundation graph, before
/// include and exclude prune it.
pub fn manifest_query_keys(graph: &TokenGraph) -> std::collections::HashSet<String> {
    let mut keys: std::collections::HashSet<String> =
        graph.fields.iter().map(|f| f.name.clone()).collect();
    keys.extend(
        graph
            .registry()
            .fields()
            .entries_by_position()
            .iter()
            .map(|e| e.name.clone()),
    );
    for t in graph.tokens.values() {
        if let Some(name) = t.raw.get("name").and_then(|n| n.as_object()) {
            keys.extend(name.keys().cloned());
        }
    }
    keys
}

/// Reject a manifest query key that is neither a listed key nor in `known` (see
/// [`manifest_query_keys`]), so a typo is an error rather than a query that matches nothing.
pub fn check_manifest_keys(
    known: &std::collections::HashSet<String>,
    filter: &TokenFilter,
) -> Result<(), CoreError> {
    let FilterExpr::Or(alts) = &filter.expr else {
        return Ok(());
    };
    for cond in alts.iter().flatten() {
        let key = cond.key.as_str();
        if ALLOWED_KEYS.contains(&key) || known.contains(key) {
            continue;
        }
        return Err(CoreError::QueryParse(format!(
            "unknown key {key:?}: no token name object has this field; allowed keys are the \
             fields of the token name object and: {}",
            ALLOWED_KEYS.join(", ")
        )));
    }
    Ok(())
}

fn validate_manifest_key(key: &str) -> Result<(), CoreError> {
    if key.is_empty() {
        return Err(CoreError::QueryParse("empty key".to_string()));
    }
    let ident = key
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$');
    if ident {
        return Ok(());
    }
    Err(CoreError::QueryParse(format!(
        "invalid key {key:?}: a key is a token name field such as colorFamily"
    )))
}

fn parse_with(
    input: &str,
    validate: fn(&str) -> Result<(), CoreError>,
) -> Result<TokenFilter, CoreError> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Ok(TokenFilter {
            expr: FilterExpr::All,
        });
    }

    // Split on `|` first (OR — lower precedence).
    let or_parts: Vec<&str> = split_top_level(trimmed, '|');
    let mut alternatives = Vec::new();

    for or_part in or_parts {
        let and_parts: Vec<&str> = split_top_level(or_part.trim(), ',');
        let mut conditions = Vec::new();
        for part in and_parts {
            conditions.push(parse_condition(part.trim(), validate)?);
        }
        alternatives.push(conditions);
    }

    Ok(TokenFilter {
        expr: FilterExpr::Or(alternatives),
    })
}

/// Split a string on a delimiter, respecting that we don't have nesting.
fn split_top_level(s: &str, delim: char) -> Vec<&str> {
    s.split(delim).collect()
}

/// Parse a single `key=value` or `key!=value` condition.
fn parse_condition(
    s: &str,
    validate_key: fn(&str) -> Result<(), CoreError>,
) -> Result<Condition, CoreError> {
    // Try `!=` first (longer operator).
    if let Some(pos) = s.find("!=") {
        let key = s[..pos].trim().to_string();
        let value = s[pos + 2..].trim().to_string();
        validate_key(&key)?;
        return Ok(Condition {
            key,
            op: Operator::NotEq,
            value,
        });
    }
    // Then `=`.
    if let Some(pos) = s.find('=') {
        let key = s[..pos].trim().to_string();
        let value = s[pos + 1..].trim().to_string();
        validate_key(&key)?;
        return Ok(Condition {
            key,
            op: Operator::Eq,
            value,
        });
    }
    Err(CoreError::QueryParse(format!(
        "invalid condition (missing operator): {s:?}"
    )))
}

/// Validate that a key is in the allowed set.
fn validate_key(key: &str) -> Result<(), CoreError> {
    if key.is_empty() {
        return Err(CoreError::QueryParse("empty key".to_string()));
    }
    if ALLOWED_KEYS.contains(&key) {
        return Ok(());
    }
    Err(CoreError::QueryParse(format!(
        "unknown key {key:?}; allowed keys are: {}",
        ALLOWED_KEYS.join(", ")
    )))
}

// ── Filter evaluation ───────────────────────────────────────────────────────

/// Filter tokens in a graph that match the given expression.
///
/// Returns references to matching `TokenRecord`s, sorted by name for
/// deterministic output.
pub fn filter<'a>(graph: &'a TokenGraph, expr: &TokenFilter) -> Vec<&'a TokenRecord> {
    let bindings = if expr.uses_key("component") {
        ComponentBindings::build(graph)
    } else {
        ComponentBindings::default()
    };
    let catalog = graph.registry().fields();
    let mut results: Vec<&TokenRecord> = graph
        .tokens
        .values()
        .filter(|t| matches_expr(catalog, &t.raw, &expr.expr, &bindings))
        .collect();
    results.sort_by(|a, b| a.name.cmp(&b.name));
    results
}

/// Evaluate a filter expression against a token's raw JSON.
fn matches_expr(
    catalog: &FieldCatalog,
    raw: &serde_json::Value,
    expr: &FilterExpr,
    bindings: &ComponentBindings,
) -> bool {
    match expr {
        FilterExpr::All => true,
        FilterExpr::Or(alternatives) => alternatives.iter().any(|and_group| {
            and_group
                .iter()
                .all(|cond| matches_condition(catalog, raw, cond, bindings))
        }),
    }
}

/// Evaluate a single condition against a token's raw JSON.
///
/// A field can resolve to more than one value (Proposal 006: `state` is an
/// ordered array), so `Eq` matches if *any* value matches, and `NotEq` matches
/// if *no* value matches — this is also correct for the single-value case, and
/// for a missing field (empty list): `Eq` → false, `NotEq` → true.
fn matches_condition(
    catalog: &FieldCatalog,
    raw: &serde_json::Value,
    cond: &Condition,
    bindings: &ComponentBindings,
) -> bool {
    let values = if cond.key == "component" {
        bindings.components(raw)
    } else {
        resolve_key(catalog, raw, &cond.key)
    };
    let any_match = values.iter().any(|v| glob_match(&cond.value, v));

    match cond.op {
        Operator::Eq => any_match,
        Operator::NotEq => !any_match,
    }
}

/// Token → component membership derived from Component/Token Relationship
/// entries: each CTR scoped to a component and carrying a `$ref` binds that
/// component to the referenced token `uuid` or `conceptId`.
#[derive(Debug, Default)]
pub struct ComponentBindings(HashMap<String, Vec<String>>);

impl ComponentBindings {
    pub fn build(graph: &TokenGraph) -> Self {
        let mut map: HashMap<String, Vec<String>> = HashMap::new();
        for rel in &graph.relationships {
            let component = rel.raw.pointer("/scope/component").and_then(|v| v.as_str());
            let target = rel.raw.get("$ref").and_then(|v| v.as_str());
            if let (Some(component), Some(target)) = (component, target) {
                let entry = map.entry(target.to_string()).or_default();
                if !entry.iter().any(|c| c == component) {
                    entry.push(component.to_string());
                }
            }
        }
        Self(map)
    }

    /// Components a token belongs to: its own `name.component` plus CTR bindings.
    pub fn components(&self, raw: &serde_json::Value) -> Vec<String> {
        let mut out = resolve_field(raw, "component");
        for key in ["uuid", "conceptId"] {
            if let Some(extra) = raw
                .get(key)
                .and_then(|v| v.as_str())
                .and_then(|id| self.0.get(id))
            {
                out.extend(extra.iter().cloned());
            }
        }
        out
    }

    pub fn matches(&self, raw: &serde_json::Value, pattern: &str) -> bool {
        self.components(raw).iter().any(|c| glob_match(pattern, c))
    }
}

/// Match a name-object field using the same scalar/array and glob semantics as
/// query filters.
pub fn matches_name_field(raw: &serde_json::Value, key: &str, pattern: &str) -> bool {
    resolve_field(raw, key)
        .iter()
        .any(|value| glob_match(pattern, value))
}

/// Resolve a query key to the field's value(s) in a token's raw JSON.
///
/// Most name-object fields are a single string. `state` (Proposal 006) is an
/// ordered array of atomic ids — handled generically here so any array-valued
/// field resolves to each of its elements.
pub(crate) fn resolve_key(
    catalog: &FieldCatalog,
    raw: &serde_json::Value,
    key: &str,
) -> Vec<String> {
    if key == "tier" {
        return vec![crate::token_tier::effective_raw(catalog, raw).to_string()];
    }
    resolve_field(raw, key)
}

/// [`resolve_key`] for every key but the derived `tier`, which needs a field catalog.
pub(crate) fn resolve_field(raw: &serde_json::Value, key: &str) -> Vec<String> {
    let field = if key == "uuid" {
        raw.get("uuid")
    } else if key == "$schema" {
        raw.get("$schema")
    } else {
        // Every other key reads the name object: the listed ones, and any other
        // name field a manifest query names (`colorFamily`, `scaleIndex`, ...).
        raw.get("name").and_then(|n| n.get(key))
    };

    match field {
        Some(v) if v.is_number() => vec![v.to_string()],
        Some(v) if v.is_string() => v.as_str().map(String::from).into_iter().collect(),
        Some(v) if v.is_array() => v
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|e| e.as_str().map(String::from))
            .collect(),
        _ => Vec::new(),
    }
}

// ── Glob matching ───────────────────────────────────────────────────────────

/// Simple glob matching: `*` matches zero or more characters.
/// Case-sensitive, per spec.
fn glob_match(pattern: &str, text: &str) -> bool {
    // No wildcards → exact match.
    if !pattern.contains('*') {
        return pattern == text;
    }

    let parts: Vec<&str> = pattern.split('*').collect();
    let mut pos = 0;

    for (i, part) in parts.iter().enumerate() {
        if part.is_empty() {
            continue;
        }
        match text[pos..].find(part) {
            Some(found) => {
                // First segment must match at the start.
                if i == 0 && found != 0 {
                    return false;
                }
                pos += found + part.len();
            }
            None => return false,
        }
    }

    // If pattern doesn't end with *, text must be fully consumed.
    if !pattern.ends_with('*') {
        return pos == text.len();
    }

    true
}

// ── Secondary index (#783) ──────────────────────────────────────────────────

/// A prebuilt secondary index: `field -> value -> graph keys`.
///
/// Accelerates single-field equality queries from an O(n) scan over every token
/// to an O(matches) lookup. Built once from a [`TokenGraph`] (or hydrated from
/// the cache's multimap tables) and reused across queries.
#[derive(Debug, Clone, Default)]
pub struct TokenIndex {
    by_field: HashMap<String, HashMap<String, Vec<String>>>,
}

impl TokenIndex {
    /// Build an index over every queryable field of every token in `graph`.
    pub fn build(graph: &TokenGraph) -> Self {
        let mut index = TokenIndex::default();
        for (graph_key, token) in &graph.tokens {
            for key in ALLOWED_KEYS {
                // `tier` is the only key that needs a field catalog, and it is scan-only.
                if SCAN_ONLY_KEYS.contains(key) {
                    continue;
                }
                for value in resolve_field(&token.raw, key) {
                    index.insert(key, &value, graph_key);
                }
            }
        }
        index
    }

    /// Insert one `field=value -> graph key` mapping (used when loading the
    /// index from the cache's multimap tables).
    pub(crate) fn insert(&mut self, field: &str, value: &str, graph_key: &str) {
        self.by_field
            .entry(field.to_string())
            .or_default()
            .entry(value.to_string())
            .or_default()
            .push(graph_key.to_string());
    }

    /// Graph keys matching `field == value`, if that field is indexed.
    fn lookup(&self, field: &str, value: &str) -> Option<&[String]> {
        self.by_field
            .get(field)
            .and_then(|m| m.get(value))
            .map(Vec::as_slice)
    }

    /// Distinct values of `field` present in the corpus, each paired with the
    /// number of tokens that carry that value.  Sorted alphabetically by value.
    ///
    /// Returns an empty vec when the field has no indexed entries (e.g. the graph
    /// is empty or the field is not present on any token).
    pub fn field_value_counts(&self, field: &str) -> Vec<(String, usize)> {
        match self.by_field.get(field) {
            None => Vec::new(),
            Some(m) => {
                let mut counts: Vec<(String, usize)> =
                    m.iter().map(|(v, keys)| (v.clone(), keys.len())).collect();
                counts.sort_by(|a, b| a.0.cmp(&b.0));
                counts
            }
        }
    }
}

/// Build a secondary index mapping a single field's values to token graph keys.
///
/// Retained for callers that only need one field; prefer [`TokenIndex`] when
/// querying repeatedly across fields.
pub fn build_index(graph: &TokenGraph, key: &str) -> HashMap<String, Vec<String>> {
    let mut index: HashMap<String, Vec<String>> = HashMap::new();
    let catalog = graph.registry().fields();
    for (graph_key, token) in &graph.tokens {
        for value in resolve_key(catalog, &token.raw, key) {
            index.entry(value).or_default().push(graph_key.clone());
        }
    }
    index
}

/// Compute the distinct values of `field` among tokens matching `expr`, paired
/// with their per-value counts.
///
/// Runs `filter_with_index(graph, index, expr)` to obtain the candidate record set,
/// then groups the results by the value of `field` in each record.  Only values
/// that appear in at least one matching token are returned (count ≥ 1 by
/// construction).  Sorted alphabetically by value.
///
/// This is the "constrained facet" primitive used by the TUI find wizard to show
/// how many tokens each option leads to given the other filter fields already set.
pub fn facet_counts(
    graph: &TokenGraph,
    index: &TokenIndex,
    expr: &TokenFilter,
    field: &str,
) -> Vec<(String, usize)> {
    let records = filter_with_index(graph, index, expr);
    let catalog = graph.registry().fields();
    let mut counts: HashMap<String, usize> = HashMap::new();
    for rec in records {
        for value in resolve_key(catalog, &rec.raw, field) {
            *counts.entry(value).or_insert(0) += 1;
        }
    }
    let mut result: Vec<(String, usize)> = counts.into_iter().collect();
    result.sort_by(|a, b| a.0.cmp(&b.0));
    result
}

/// Filter tokens using a prebuilt [`TokenIndex`] for the common single-field
/// equality case, falling back to the full [`filter`] scan for everything else
/// (wildcards, negation, `AND`/`OR` compositions).
///
/// Results are identical to [`filter`]; only the evaluation strategy differs.
pub fn filter_with_index<'a>(
    graph: &'a TokenGraph,
    index: &TokenIndex,
    expr: &TokenFilter,
) -> Vec<&'a TokenRecord> {
    // `component` also matches through CTR bindings, which the index does not hold.
    let single = expr
        .single_equality()
        .filter(|(key, _)| *key != "component");
    if let Some((key, value)) = single {
        if let Some(graph_keys) = index.lookup(key, value) {
            let mut results: Vec<&TokenRecord> = graph_keys
                .iter()
                .filter_map(|k| graph.tokens.get(k))
                .collect();
            results.sort_by(|a, b| a.name.cmp(&b.name));
            return results;
        }
        // Indexed field, but no entries for this value → empty (not a fallback).
        if index.by_field.contains_key(key) {
            return Vec::new();
        }
    }
    filter(graph, expr)
}

// ── Fuzzy subsequence matching ───────────────────────────────────────────────

/// Characters that mark a word boundary in a token name.  A match immediately
/// after one of these (or at the start of the string) earns a boundary bonus.
const BOUNDARY_CHARS: &[char] = &['-', '_', '.', '[', ']', ' ', ',', '='];

/// Score `needle` as a subsequence of `haystack` (both matched case-insensitively),
/// and return the matched char indices into `haystack`'s character sequence.
///
/// Returns `None` when `needle` is not a subsequence of `haystack`.  An empty
/// needle matches everything with score `0` and an empty index list.  Higher
/// scores indicate tighter matches: each matched character scores `1`, with a
/// `+3` bonus for runs of consecutive matches and a `+5` bonus for matches
/// landing on a word boundary (so `btnbg` ranks `button-background` above
/// incidental hits).
///
/// The returned indices are positions in the **lowercased** char sequence of
/// `haystack`, which is 1:1 with the original positions for ASCII input.
pub fn subsequence_match(haystack: &str, needle: &str) -> Option<(i32, Vec<usize>)> {
    if needle.is_empty() {
        return Some((0, vec![]));
    }
    let hay: Vec<char> = haystack.chars().flat_map(char::to_lowercase).collect();
    let pat: Vec<char> = needle.chars().flat_map(char::to_lowercase).collect();

    let mut score: i32 = 0;
    let mut hi: usize = 0;
    let mut last_match: Option<usize> = None;
    let mut indices: Vec<usize> = Vec::with_capacity(pat.len());

    for &pc in &pat {
        let mut found = false;
        while hi < hay.len() {
            let idx = hi;
            let hc = hay[idx];
            hi += 1;
            if hc == pc {
                score += 1;
                let at_boundary = idx == 0 || BOUNDARY_CHARS.contains(&hay[idx - 1]);
                if at_boundary {
                    score += 5;
                }
                if idx > 0 && last_match == Some(idx - 1) {
                    score += 3;
                }
                last_match = Some(idx);
                indices.push(idx);
                found = true;
                break;
            }
        }
        if !found {
            return None;
        }
    }

    Some((score, indices))
}

/// Score `needle` as a subsequence of `haystack` (both matched case-insensitively).
///
/// Returns `None` when `needle` is not a subsequence of `haystack`.  An empty
/// needle matches everything with a score of `0`.  Higher scores indicate
/// tighter matches: each matched character scores `1`, with a `+3` bonus for
/// runs of consecutive matches and a `+5` bonus for matches landing on a word
/// boundary (so `btnbg` ranks `button-background` above incidental hits).
///
/// Use [`subsequence_match`] instead when matched-character positions are needed
/// (e.g. for highlight rendering).
pub fn subsequence_score(haystack: &str, needle: &str) -> Option<i32> {
    subsequence_match(haystack, needle).map(|(score, _)| score)
}

// ── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    #[test]
    fn a_numeric_name_field_resolves_as_decimal_text() {
        let raw = serde_json::json!({"name": {"scaleIndex": 500}});
        assert_eq!(
            super::resolve_key(
                crate::registry::FieldCatalog::embedded(),
                &raw,
                "scaleIndex"
            ),
            vec!["500".to_string()]
        );
    }

    use super::*;
    use crate::graph::TokenGraph;
    use serde_json::json;
    use std::path::PathBuf;

    fn make_graph(tokens: Vec<(&str, serde_json::Value)>) -> TokenGraph {
        TokenGraph::from_pairs(
            tokens
                .into_iter()
                .map(|(name, raw)| (name.to_string(), PathBuf::from("test.json"), raw))
                .collect(),
        )
    }

    #[test]
    fn tier_filter_uses_declared_then_derived_tier() {
        let g = TokenGraph::from_pairs(vec![
            (
                "p".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "name": { "property": "color", "scaleIndex": 100 }, "value": "#fff" }),
            ),
            (
                "s".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "name": { "property": "gap", "structure": "accessory" }, "value": "1px" }),
            ),
            (
                "o".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "tokenTier": "component", "name": { "property": "gap" }, "value": "1px" }),
            ),
        ]);
        let names = |q: &str| -> Vec<String> {
            filter(&g, &parse(q).unwrap())
                .iter()
                .map(|t| t.name.clone())
                .collect()
        };
        assert_eq!(names("tier=primitive"), vec!["p"]);
        assert_eq!(names("tier=semantic"), vec!["s"]);
        assert_eq!(names("tier=component"), vec!["o"]);
    }

    #[test]
    fn purpose_field_filters_scan_and_match_the_name() {
        let g = TokenGraph::from_pairs(vec![
            (
                "a".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "name": { "property": "color", "colorRole": "accent", "object": "background", "state": ["hover"] }, "value": "#1" }),
            ),
            (
                "b".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "name": { "property": "color", "colorRole": "neutral", "object": "border" }, "value": "#2" }),
            ),
            (
                "c".into(),
                PathBuf::from("a.json"),
                serde_json::json!({ "name": { "property": "color", "anatomy": "track" }, "value": "#3" }),
            ),
        ]);
        let index = TokenIndex::build(&g);
        let names = |q: &str| -> Vec<String> {
            filter_with_index(&g, &index, &parse(q).unwrap())
                .iter()
                .map(|t| t.name.clone())
                .collect()
        };
        assert_eq!(names("object=background"), vec!["a"]);
        assert_eq!(names("colorRole=neutral,object=border"), vec!["b"]);
        assert_eq!(names("anatomy=track"), vec!["c"]);
        assert_eq!(names("colorRole=accent|colorRole=neutral").len(), 2);
        assert!(names("object=nothing").is_empty());
        assert!(!indexed_fields().contains(&"object"));
    }

    // ── indexed_fields ──────────────────────────────────────────────────

    #[test]
    fn indexed_fields_contains_expected_keys() {
        let fields = super::indexed_fields();
        let expected = [
            "property",
            "variant",
            "state",
            "colorScheme",
            "scale",
            "contrast",
            "uuid",
            "$schema",
        ];
        assert_eq!(fields.len(), expected.len() + 1);
        for key in &expected {
            assert!(fields.contains(key), "indexed_fields missing key: {key}");
        }
        assert!(fields.contains(&"component"));
    }

    // ── Parser tests ────────────────────────────────────────────────────

    #[test]
    fn parse_empty_matches_all() {
        let f = parse("").unwrap();
        assert!(matches!(f.expr, FilterExpr::All));
    }

    #[test]
    fn parse_single_condition() {
        let f = parse("component=button").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts.len(), 1);
            assert_eq!(alts[0].len(), 1);
            assert_eq!(alts[0][0].key, "component");
            assert_eq!(alts[0][0].value, "button");
            assert_eq!(alts[0][0].op, Operator::Eq);
        } else {
            panic!("expected Or");
        }
    }

    #[test]
    fn parse_and_conditions() {
        let f = parse("component=button,state=hover").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts.len(), 1);
            assert_eq!(alts[0].len(), 2);
        } else {
            panic!("expected Or");
        }
    }

    #[test]
    fn parse_or_conditions() {
        let f = parse("property=bg|property=fg").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts.len(), 2);
        } else {
            panic!("expected Or");
        }
    }

    #[test]
    fn parse_negation() {
        let f = parse("colorScheme!=light").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts[0][0].op, Operator::NotEq);
        } else {
            panic!("expected Or");
        }
    }

    #[test]
    fn parse_unknown_key_rejected() {
        let err = parse("unknown=value");
        assert!(err.is_err());
    }

    #[test]
    fn parse_dollar_schema_key() {
        let f = parse("$schema=https://example.com/token.json").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts[0][0].key, "$schema");
        } else {
            panic!("expected Or");
        }
    }

    #[test]
    fn parse_whitespace_trimmed() {
        let f = parse("  component = button , state = hover  ").unwrap();
        if let FilterExpr::Or(alts) = &f.expr {
            assert_eq!(alts[0][0].key, "component");
            assert_eq!(alts[0][0].value, "button");
            assert_eq!(alts[0][1].key, "state");
            assert_eq!(alts[0][1].value, "hover");
        } else {
            panic!("expected Or");
        }
    }

    // ── Glob matching ───────────────────────────────────────────────────

    #[test]
    fn glob_exact() {
        assert!(glob_match("hello", "hello"));
        assert!(!glob_match("hello", "world"));
    }

    #[test]
    fn glob_star_prefix() {
        assert!(glob_match("*-color", "background-color"));
        assert!(!glob_match("*-color", "background-size"));
    }

    #[test]
    fn glob_star_suffix() {
        assert!(glob_match("color-*", "color-default"));
        assert!(glob_match("color-*", "color-"));
        assert!(!glob_match("color-*", "background-color"));
    }

    #[test]
    fn glob_star_middle() {
        assert!(glob_match("a*z", "abcz"));
        assert!(glob_match("a*z", "az"));
        assert!(!glob_match("a*z", "abcd"));
    }

    #[test]
    fn glob_multiple_stars() {
        assert!(glob_match("*bg*color*", "my-bg-base-color-default"));
    }

    // ── Filter evaluation ───────────────────────────────────────────────

    #[test]
    fn filter_single_match() {
        let g = make_graph(vec![
            (
                "btn",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "chk",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "2"}),
            ),
        ]);
        let f = parse("component=button").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].raw["name"]["component"], "button");
    }

    #[test]
    fn filter_component_matches_ctr_bindings() {
        use crate::graph::RelationshipRecord;
        let g = TokenGraph::from_pairs(vec![
            (
                "bound".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg"}, "value": "1", "uuid": "u-1"}),
            ),
            (
                "bound-by-concept".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg"}, "value": "2", "uuid": "u-2", "conceptId": "c-2"}),
            ),
            (
                "unbound".into(),
                PathBuf::from("a.json"),
                json!({"name": {"property": "bg"}, "value": "3", "uuid": "u-3"}),
            ),
        ])
        .with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/button.json"),
                index: 0,
                uuid: None,
                raw: json!({"scope": {"component": "button"}, "$ref": "u-1"}),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/button.json"),
                index: 1,
                uuid: None,
                raw: json!({"scope": {"component": "button"}, "$ref": "c-2"}),
            },
        ]);
        let names = |expr: &str| -> Vec<String> {
            filter(&g, &parse(expr).unwrap())
                .iter()
                .map(|t| t.name.clone())
                .collect()
        };
        assert_eq!(names("component=button"), vec!["bound", "bound-by-concept"]);
        assert_eq!(names("component=checkbox"), Vec::<String>::new());
        assert_eq!(names("component!=button"), vec!["unbound"]);
        let index = TokenIndex::build(&g);
        let via_index = filter_with_index(&g, &index, &parse("component=button").unwrap());
        assert_eq!(via_index.len(), 2);
    }

    #[test]
    fn filter_and() {
        let g = make_graph(vec![
            (
                "btn-hover",
                json!({"name": {"property": "bg", "component": "button", "state": ["hover"]}, "value": "1"}),
            ),
            (
                "btn-default",
                json!({"name": {"property": "bg", "component": "button"}, "value": "2"}),
            ),
            (
                "chk-hover",
                json!({"name": {"property": "bg", "component": "checkbox", "state": ["hover"]}, "value": "3"}),
            ),
        ]);
        let f = parse("component=button,state=hover").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 1);
    }

    #[test]
    fn filter_state_matches_any_element_of_compound_array() {
        let g = make_graph(vec![
            (
                "btn-selected-hover",
                json!({"name": {"property": "bg", "component": "button", "state": ["selected", "hover"]}, "value": "1"}),
            ),
            (
                "btn-default",
                json!({"name": {"property": "bg", "component": "button", "state": ["default"]}, "value": "2"}),
            ),
        ]);
        let f = parse("state=hover").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].raw["value"], "1");

        let f = parse("state!=hover").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].raw["value"], "2");
    }

    #[test]
    fn filter_or() {
        let g = make_graph(vec![
            (
                "btn",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "chk",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "2"}),
            ),
            (
                "slider",
                json!({"name": {"property": "bg", "component": "slider"}, "value": "3"}),
            ),
        ]);
        let f = parse("component=button|component=checkbox").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn filter_negation() {
        let g = make_graph(vec![
            (
                "light",
                json!({"name": {"property": "bg", "colorScheme": "light"}, "value": "1"}),
            ),
            (
                "dark",
                json!({"name": {"property": "bg", "colorScheme": "dark"}, "value": "2"}),
            ),
            ("none", json!({"name": {"property": "bg"}, "value": "3"})),
        ]);
        let f = parse("colorScheme!=light").unwrap();
        let results = filter(&g, &f);
        // "dark" matches (not light), "none" matches (absent field satisfies !=).
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn filter_wildcard() {
        let g = make_graph(vec![
            (
                "bg",
                json!({"name": {"property": "background-color"}, "value": "1"}),
            ),
            (
                "border",
                json!({"name": {"property": "border-color"}, "value": "2"}),
            ),
            (
                "size",
                json!({"name": {"property": "font-size"}, "value": "3"}),
            ),
        ]);
        let f = parse("property=*-color").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn filter_schema_key() {
        let g = make_graph(vec![
            (
                "color",
                json!({"name": {"property": "bg"}, "$schema": "https://example.com/color.json", "value": "1"}),
            ),
            (
                "size",
                json!({"name": {"property": "sz"}, "$schema": "https://example.com/dimension.json", "value": "2"}),
            ),
        ]);
        let f = parse("$schema=https://example.com/color.json").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 1);
    }

    #[test]
    fn filter_empty_matches_all() {
        let g = make_graph(vec![
            ("a", json!({"name": {"property": "a"}, "value": "1"})),
            ("b", json!({"name": {"property": "b"}, "value": "2"})),
        ]);
        let f = parse("").unwrap();
        let results = filter(&g, &f);
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn filter_no_matches() {
        let g = make_graph(vec![(
            "a",
            json!({"name": {"property": "bg"}, "value": "1"}),
        )]);
        let f = parse("component=nonexistent").unwrap();
        let results = filter(&g, &f);
        assert!(results.is_empty());
    }

    // ── filter_with_index equivalence (#783) ─────────────────────────────

    /// Assert `filter` and `filter_with_index` return the same names for `expr`.
    fn assert_filter_equivalent(graph: &TokenGraph, expr_str: &str) {
        let expr = parse(expr_str).unwrap();
        let index = TokenIndex::build(graph);
        let scan: Vec<_> = filter(graph, &expr)
            .into_iter()
            .map(|t| t.name.clone())
            .collect();
        let indexed: Vec<_> = filter_with_index(graph, &index, &expr)
            .into_iter()
            .map(|t| t.name.clone())
            .collect();
        assert_eq!(scan, indexed, "expr={expr_str:?}");
    }

    #[test]
    fn filter_with_index_matches_filter_single_equality() {
        let g = make_graph(vec![
            (
                "btn",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "chk",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "2"}),
            ),
        ]);
        assert_filter_equivalent(&g, "component=button");
        assert_filter_equivalent(&g, "property=bg");
    }

    #[test]
    fn filter_with_index_matches_filter_complex_expressions() {
        let g = make_graph(vec![
            (
                "btn",
                json!({"name": {"property": "bg", "component": "button", "state": ["hover"]}, "value": "1"}),
            ),
            (
                "chk",
                json!({"name": {"property": "bg", "component": "checkbox", "state": ["hover"]}, "value": "2"}),
            ),
            (
                "slider",
                json!({"name": {"property": "bg", "component": "slider", "state": ["default"]}, "value": "3"}),
            ),
            (
                "light",
                json!({"name": {"property": "fg", "colorScheme": "light"}, "value": "4"}),
            ),
            (
                "dark",
                json!({"name": {"property": "fg", "colorScheme": "dark"}, "value": "5"}),
            ),
        ]);
        assert_filter_equivalent(&g, "");
        assert_filter_equivalent(&g, "component=button,state=hover");
        assert_filter_equivalent(&g, "component=button|component=checkbox");
        assert_filter_equivalent(&g, "colorScheme!=light");
        assert_filter_equivalent(&g, "property=*-bg");
        assert_filter_equivalent(&g, "component=missing");
    }

    // ── Index builder ───────────────────────────────────────────────────

    #[test]
    fn build_index_groups_by_value() {
        let g = make_graph(vec![
            (
                "a",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "b",
                json!({"name": {"property": "fg", "component": "button"}, "value": "2"}),
            ),
            (
                "c",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "3"}),
            ),
        ]);
        let idx = build_index(&g, "component");
        assert_eq!(idx.get("button").map(|v| v.len()), Some(2));
        assert_eq!(idx.get("checkbox").map(|v| v.len()), Some(1));
    }

    // ── field_value_counts / facet_counts ───────────────────────────────

    #[test]
    fn field_value_counts_returns_all_distinct_values_with_counts() {
        let g = make_graph(vec![
            (
                "a",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "b",
                json!({"name": {"property": "fg", "component": "button"}, "value": "2"}),
            ),
            (
                "c",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "3"}),
            ),
        ]);
        let idx = TokenIndex::build(&g);
        let counts = idx.field_value_counts("component");
        // Sorted alphabetically: button=2, checkbox=1.
        let map: std::collections::HashMap<_, _> = counts.into_iter().collect();
        assert_eq!(map.get("button"), Some(&2));
        assert_eq!(map.get("checkbox"), Some(&1));
    }

    #[test]
    fn field_value_counts_returns_empty_for_unknown_field() {
        let g = make_graph(vec![(
            "a",
            json!({"name": {"property": "bg"}, "value": "1"}),
        )]);
        let idx = TokenIndex::build(&g);
        assert!(idx.field_value_counts("nonexistent").is_empty());
    }

    #[test]
    fn facet_counts_narrows_by_constraint() {
        let g = make_graph(vec![
            (
                "a",
                json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
            ),
            (
                "b",
                json!({"name": {"property": "fg", "component": "button"}, "value": "2"}),
            ),
            (
                "c",
                json!({"name": {"property": "bg", "component": "checkbox"}, "value": "3"}),
            ),
        ]);
        let idx = TokenIndex::build(&g);
        // Constrain to component=button; property should show bg(1) and fg(1).
        let filter = parse("component=button").unwrap();
        let counts = facet_counts(&g, &idx, &filter, "property");
        let map: std::collections::HashMap<_, _> = counts.into_iter().collect();
        assert_eq!(map.get("bg"), Some(&1));
        assert_eq!(map.get("fg"), Some(&1));
        // "bg" is also on checkbox, but that token doesn't pass the filter.
        assert_eq!(
            map.len(),
            2,
            "only values reachable under the filter appear"
        );
    }

    #[test]
    fn facet_counts_returns_empty_when_constraint_matches_nothing() {
        let g = make_graph(vec![(
            "a",
            json!({"name": {"property": "bg", "component": "button"}, "value": "1"}),
        )]);
        let idx = TokenIndex::build(&g);
        let filter = parse("component=missing").unwrap();
        let counts = facet_counts(&g, &idx, &filter, "property");
        assert!(counts.is_empty());
    }

    #[test]
    fn facet_counts_full_constraint_gives_per_value_counts() {
        let g = make_graph(vec![
            (
                "a",
                json!({"name": {"property": "bg", "component": "button", "state": ["hover"]}, "value": "1"}),
            ),
            (
                "b",
                json!({"name": {"property": "bg", "component": "button", "state": ["default"]}, "value": "2"}),
            ),
            (
                "c",
                json!({"name": {"property": "bg", "component": "checkbox", "state": ["hover"]}, "value": "3"}),
            ),
        ]);
        let idx = TokenIndex::build(&g);
        // Constrain to property=bg,state=hover; only "button" and "checkbox" should appear.
        let filter = parse("property=bg,state=hover").unwrap();
        let counts = facet_counts(&g, &idx, &filter, "component");
        let map: std::collections::HashMap<_, _> = counts.into_iter().collect();
        assert_eq!(map.get("button"), Some(&1));
        assert_eq!(map.get("checkbox"), Some(&1));
        assert_eq!(map.len(), 2);
    }

    // ── subsequence_match / subsequence_score ───────────────────────────

    #[test]
    fn subsequence_match_empty_needle() {
        let result = super::subsequence_match("anything", "");
        assert_eq!(result, Some((0, vec![])));
    }

    #[test]
    fn subsequence_match_no_match_returns_none() {
        assert!(super::subsequence_match("query", "xyz").is_none());
        // Out-of-order subsequence must also fail.
        assert!(super::subsequence_match("abc", "cba").is_none());
    }

    #[test]
    fn subsequence_match_returns_correct_indices() {
        // "query" chars: q=0, u=1, e=2, r=3, y=4.
        // "qry" matches: q→0, r→3, y→4.
        let (score, indices) = super::subsequence_match("query", "qry").unwrap();
        assert_eq!(indices, vec![0, 3, 4]);
        assert!(score > 0);
    }

    #[test]
    fn subsequence_match_all_chars_consecutive_bonus() {
        let (tight, _) = super::subsequence_match("validate", "val").unwrap();
        let (loose, _) = super::subsequence_match("variable", "val").unwrap();
        // "val" is a prefix of "validate" → consecutive bonus; "variable" spreads.
        assert!(tight > loose, "tight={tight} loose={loose}");
    }

    #[test]
    fn subsequence_match_score_agrees_with_subsequence_score() {
        let pairs = &[("query", "qry"), ("validate", "vld"), ("resolve", "rsv")];
        for (hay, needle) in pairs {
            let via_match = super::subsequence_match(hay, needle).map(|(s, _)| s);
            let direct = super::subsequence_score(hay, needle);
            assert_eq!(
                via_match, direct,
                "score mismatch for haystack={hay} needle={needle}"
            );
        }
    }

    #[test]
    fn subsequence_match_boundary_bonus_applies() {
        // 'd' at the start of "describe" earns the boundary bonus.
        let (boundary, _) = super::subsequence_match("describe", "d").unwrap();
        // 'd' in "validate" is mid-word (no boundary before 'd' in "validate").
        let (mid, _) = super::subsequence_match("validate", "d").unwrap();
        assert!(boundary > mid, "boundary={boundary} mid={mid}");
    }
}
