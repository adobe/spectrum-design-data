// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The endpoint words of a live relationship record that are not a declared anatomy part of its
//! component (SPEC-135).
//!
//! The words are `scope.between.from` and `scope.between.to`, or, for a record with no
//! `scope.between`, the "X to Y" words of its `context` bracket (`context_string::bracket_endpoints`).
//! A word is read with its spaces as hyphens. It resolves when it is a declared part of the
//! component, a position or an axis phrase made only of position words (`edge`, `top/bottom edge`),
//! or a registry anatomy alias of a declared part (`RegistryData::anatomy_alias`, the lookup
//! SPEC-035 uses). A generic anatomy term the component does not declare does not resolve. A
//! deprecated record is a frozen archive and is skipped, and so is a record whose component is
//! unknown or declares no anatomy.

use std::collections::{BTreeMap, HashSet};

use serde_json::Value;

use crate::context_string::{between_endpoint, bracket_endpoints};
use crate::graph::{ComponentRecord, RelationshipRecord};
use crate::registry::RegistryData;
use crate::validate::rules::color_util::is_deprecated;

/// Words that only point at a side of a part: they never name a part.
const AXIS_WORDS: &[&str] = &[
    "edge", "edges", "side", "sides", "left", "right", "row", "rows",
];

/// The declared anatomy part names of `component`, or `None` when it is unknown or has no anatomy.
pub fn declared_parts<'a>(
    components: &'a [ComponentRecord],
    component: &str,
) -> Option<HashSet<&'a str>> {
    let parts: HashSet<&str> = components
        .iter()
        .find(|c| c.name == component)?
        .raw
        .get("anatomy")?
        .as_array()?
        .iter()
        .filter_map(|p| p.get("name").and_then(Value::as_str))
        .collect();
    (!parts.is_empty()).then_some(parts)
}

fn is_axis(registry: &RegistryData, word: &str) -> bool {
    let positions = registry.for_field("position");
    positions.is_some_and(|p| p.contains(word))
        || word
            .split(['-', '/'])
            .all(|t| AXIS_WORDS.contains(&t) || positions.is_some_and(|p| p.contains(t)))
}

/// Whether `word` (already hyphenated and lower-cased) names a declared part, an axis, or an alias
/// of a declared part.
pub fn resolves(registry: &RegistryData, parts: &HashSet<&str>, word: &str) -> bool {
    parts.contains(word)
        || is_axis(registry, word)
        || registry
            .anatomy_alias(word)
            .is_some_and(|canonical| parts.contains(canonical))
}

/// The raw endpoint words of a record: `scope.between` when it has either endpoint, else the
/// bracket of its `context` unless it uses the legacy `options.from/to` shape.
fn endpoint_words(raw: &Value) -> Vec<String> {
    if raw.pointer("/scope/between").is_some() {
        return ["from", "to"]
            .iter()
            .filter_map(|k| between_endpoint(raw, k))
            .map(str::to_string)
            .collect();
    }
    if raw.pointer("/scope/options/from").is_some() || raw.pointer("/scope/options/to").is_some() {
        return Vec::new();
    }
    raw.get("context")
        .and_then(Value::as_str)
        .map(bracket_endpoints)
        .unwrap_or_default()
}

/// The endpoint words of `raw` that do not resolve against `parts`, hyphenated and lower-cased,
/// in order and without repeats.
pub fn unresolved_words(
    registry: &RegistryData,
    parts: &HashSet<&str>,
    raw: &Value,
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for w in endpoint_words(raw) {
        let word = w
            .to_lowercase()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join("-");
        if !word.is_empty() && !resolves(registry, parts, &word) && !out.contains(&word) {
            out.push(word);
        }
    }
    out
}

/// One live record with an endpoint word that is not a declared part.
#[derive(Debug, Clone)]
pub struct Unresolved {
    pub index: usize,
    pub component: String,
    pub words: Vec<String>,
}

/// Counts for the ratchet baseline of SPEC-135.
#[derive(Debug, Default)]
pub struct Report {
    /// Live records whose endpoint words were checked (at least one word).
    pub checked: usize,
    pub records: Vec<(std::path::PathBuf, Unresolved)>,
}

impl Report {
    pub fn per_component(&self) -> BTreeMap<&str, usize> {
        let mut m = BTreeMap::new();
        for (_, x) in &self.records {
            *m.entry(x.component.as_str()).or_default() += 1;
        }
        m
    }

    /// Records per unresolved word, by component.
    pub fn words_per_component(&self) -> BTreeMap<&str, BTreeMap<&str, usize>> {
        let mut m: BTreeMap<&str, BTreeMap<&str, usize>> = BTreeMap::new();
        for (_, x) in &self.records {
            for w in &x.words {
                *m.entry(x.component.as_str())
                    .or_default()
                    .entry(w.as_str())
                    .or_default() += 1;
            }
        }
        m
    }
}

/// Checks every live record whose component is known and declares anatomy.
pub fn check(
    registry: &RegistryData,
    components: &[ComponentRecord],
    records: &[RelationshipRecord],
) -> Report {
    let mut report = Report::default();
    for rel in records.iter().filter(|r| !is_deprecated(r)) {
        let Some(component) = rel.raw.pointer("/scope/component").and_then(Value::as_str) else {
            continue;
        };
        let Some(parts) = declared_parts(components, component) else {
            continue;
        };
        if endpoint_words(&rel.raw).is_empty() {
            continue;
        }
        report.checked += 1;
        let words = unresolved_words(registry, &parts, &rel.raw);
        if !words.is_empty() {
            report.records.push((
                rel.file.clone(),
                Unresolved {
                    index: rel.index,
                    component: component.to_string(),
                    words,
                },
            ));
        }
    }
    report
}
