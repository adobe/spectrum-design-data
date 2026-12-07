// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The `context` string of a structured relationship record, derived from its `contextRole`
//! and `scope.between` (SPEC-134).
//!
//! The derived string is the role labels joined (`RegistryData::derive_context`) followed by
//! the bracket `({from} to {to})`, each endpoint being the registry id with its hyphens read
//! as spaces (`top-edge` is `top edge`). A record with no `contextRole`, no `scope.between`
//! or an endpoint missing has no label and is not checked.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::graph::RelationshipRecord;
use crate::registry::{split_context, RegistryData};
use crate::validate::rules::color_util::is_deprecated;

/// Why a stored context differs from the derived one, most specific first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum MismatchKind {
    /// The stored bracket names the endpoints the other way round.
    EndpointsSwapped,
    /// The stored bracket joins several endpoints (`start/end edges`, `top and bottom edge`).
    MultiPart,
    /// The stored string has no bracket.
    NoBracket,
    /// The role words differ, the bracket agrees.
    RoleWording,
    /// The role words agree, the bracket words differ.
    EndpointWording,
    /// Both differ.
    BothWording,
}

impl MismatchKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::EndpointsSwapped => "endpoints-swapped",
            Self::MultiPart => "multi-part",
            Self::NoBracket => "no-bracket",
            Self::RoleWording => "role-wording",
            Self::EndpointWording => "endpoint-wording",
            Self::BothWording => "both-wording",
        }
    }
}

fn words(id: &str) -> String {
    id.replace('-', " ")
}

/// One endpoint of a record's `scope.between` (`from` or `to`), trimmed, or `None` when it is
/// missing or blank.
pub fn between_endpoint<'a>(raw: &'a Value, key: &str) -> Option<&'a str> {
    raw.pointer("/scope/between")
        .and_then(|b| b.get(key))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

/// The bracket `from to to` of a record's `scope.between`, each endpoint trimmed with its hyphens
/// read as spaces, or `None` when an endpoint is missing or blank. SPEC-090 and SPEC-134 share it.
pub fn between_bracket(raw: &Value) -> Option<String> {
    Some(format!(
        "{} to {}",
        words(between_endpoint(raw, "from")?),
        words(between_endpoint(raw, "to")?)
    ))
}

/// The endpoint words an "X to Y" bracket of a `context` string names: each comma-separated
/// clause of the parenthesised detail that has ` to ` gives its two sides, trimmed, blanks
/// dropped (`(header to body, body to footer)` gives header, body, body, footer). A string with
/// no bracket gives none. SPEC-135 reads these for a record that has no `scope.between`.
pub fn bracket_endpoints(context: &str) -> Vec<String> {
    let Some(detail) = split_context(context).1 else {
        return Vec::new();
    };
    detail
        .split(',')
        .filter_map(|clause| clause.split_once(" to "))
        .flat_map(|(a, b)| [a, b])
        .map(|w| w.trim().to_string())
        .filter(|w| !w.is_empty())
        .collect()
}

/// The derived context of a record, or `None` when it has no label (no `contextRole`, a role
/// that is not a string, or no complete `scope.between`).
pub fn derive(registry: &RegistryData, raw: &Value) -> Option<String> {
    let roles = raw
        .get("contextRole")?
        .as_array()?
        .iter()
        .map(Value::as_str)
        .collect::<Option<Vec<&str>>>()?;
    registry.derive_context(&roles, Some(&between_bracket(raw)?))
}

/// How `stored` differs from `derived`, or `None` when it does not.
pub fn classify(stored: &str, derived: &str) -> Option<MismatchKind> {
    let stored = stored.trim();
    if stored == derived {
        return None;
    }
    let (s_head, s_detail) = split_context(stored);
    let (d_head, d_detail) = split_context(derived);
    let Some(s_detail) = s_detail else {
        return Some(MismatchKind::NoBracket);
    };
    let swapped = d_detail
        .and_then(|d| d.split_once(" to "))
        .map(|(a, b)| format!("{b} to {a}"));
    if s_head == d_head && swapped.as_deref() == Some(s_detail) {
        return Some(MismatchKind::EndpointsSwapped);
    }
    if s_detail.contains('/') || s_detail.contains(" and ") {
        return Some(MismatchKind::MultiPart);
    }
    Some(match (s_head == d_head, Some(s_detail) == d_detail) {
        (true, _) => MismatchKind::EndpointWording,
        (false, true) => MismatchKind::RoleWording,
        (false, false) => MismatchKind::BothWording,
    })
}

/// One live record whose stored context differs from the derived one.
#[derive(Debug, Clone)]
pub struct Mismatch {
    pub index: usize,
    pub component: String,
    pub stored: String,
    pub derived: String,
    pub kind: MismatchKind,
}

/// Counts for the migration that would make the stored strings follow the derived ones.
#[derive(Debug, Default)]
pub struct Report {
    /// Live records with a `context` string.
    pub live_with_context: usize,
    /// Of those, the ones with no derivable label.
    pub no_label: usize,
    pub matched: usize,
    /// Mismatches whose `contextQualifier` or `contextPart` equals the stored bracket: fixing
    /// the string means changing that field too (SPEC-090 compares them).
    pub field_equals_bracket: usize,
    pub mismatches: Vec<(std::path::PathBuf, Mismatch)>,
}

impl Report {
    pub fn per_component(&self) -> BTreeMap<&str, usize> {
        let mut m = BTreeMap::new();
        for (_, x) in &self.mismatches {
            *m.entry(x.component.as_str()).or_default() += 1;
        }
        m
    }

    pub fn per_kind(&self) -> BTreeMap<&'static str, usize> {
        let mut m = BTreeMap::new();
        for (_, x) in &self.mismatches {
            *m.entry(x.kind.as_str()).or_default() += 1;
        }
        m
    }
}

/// Checks every live record that has a `context`; a deprecated record is skipped.
pub fn check(registry: &RegistryData, records: &[RelationshipRecord]) -> Report {
    let mut report = Report::default();
    for rel in records.iter().filter(|r| !is_deprecated(r)) {
        let Some(stored) = rel.raw.get("context").and_then(Value::as_str) else {
            continue;
        };
        report.live_with_context += 1;
        let Some(derived) = derive(registry, &rel.raw) else {
            report.no_label += 1;
            continue;
        };
        match classify(stored, &derived) {
            None => report.matched += 1,
            Some(kind) => {
                let bracket = split_context(stored).1;
                let field = |k: &str| rel.raw.get(k).and_then(Value::as_str).map(str::trim);
                if bracket.is_some()
                    && (field("contextQualifier") == bracket || field("contextPart") == bracket)
                {
                    report.field_equals_bracket += 1;
                }
                report.mismatches.push((
                    rel.file.clone(),
                    Mismatch {
                        index: rel.index,
                        component: rel
                            .raw
                            .pointer("/scope/component")
                            .and_then(Value::as_str)
                            .unwrap_or("?")
                            .to_string(),
                        stored: stored.trim().to_string(),
                        derived,
                        kind,
                    },
                ))
            }
        }
    }
    report
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn d(role: Value, from: &str, to: &str) -> Option<String> {
        derive(
            RegistryData::embedded(),
            &json!({"contextRole": role, "scope": {"between": {"from": from, "to": to}}}),
        )
    }

    #[test]
    fn derivation_table() {
        for (role, from, to, want) in [
            (
                json!(["spacing"]),
                "top-edge",
                "control",
                "Spacing (top edge to control)",
            ),
            (
                json!(["spacing"]),
                "control",
                "label",
                "Spacing (control to label)",
            ),
            (
                json!(["spacing"]),
                "start-edge",
                "icon",
                "Spacing (start edge to icon)",
            ),
            (
                json!(["spacing"]),
                "end-edge",
                "disclosure-icon",
                "Spacing (end edge to disclosure icon)",
            ),
            (
                json!(["spacing"]),
                "edge",
                "label",
                "Spacing (edge to label)",
            ),
            (
                json!(["background", "border"]),
                "a",
                "b",
                "Background and border (a to b)",
            ),
            (
                json!(["label", "icon", "border"]),
                "a",
                "b",
                "Label, icon, and border (a to b)",
            ),
        ] {
            assert_eq!(d(role, from, to).as_deref(), Some(want));
        }
    }

    #[test]
    fn no_label_without_role_or_both_endpoints() {
        let r = RegistryData::embedded();
        let between = json!({"from": "icon", "to": "label"});
        assert!(derive(r, &json!({"scope": {"between": between}})).is_none());
        assert!(derive(
            r,
            &json!({"contextRole": [], "scope": {"between": between}})
        )
        .is_none());
        assert!(derive(
            r,
            &json!({"contextRole": ["nope"], "scope": {"between": between}})
        )
        .is_none());
        assert!(derive(r, &json!({"contextRole": ["spacing"]})).is_none());
        assert!(derive(
            r,
            &json!({"contextRole": ["spacing", 123], "scope": {"between": between}})
        )
        .is_none());
        for b in [
            json!({"from": "icon", "to": "  "}),
            json!({"from": " ", "to": "x"}),
            json!({"from": "icon"}),
            json!({"to": "icon"}),
            json!({}),
            json!({"from": "", "to": "x"}),
        ] {
            assert!(derive(
                r,
                &json!({"contextRole": ["spacing"], "scope": {"between": b}})
            )
            .is_none());
        }
    }

    #[test]
    fn classification_table() {
        let derived = "Spacing (icon to label)";
        for (stored, want) in [
            ("Spacing (icon to label)", None),
            (
                "Spacing (label to icon)",
                Some(MismatchKind::EndpointsSwapped),
            ),
            ("Spacing (start/end edges)", Some(MismatchKind::MultiPart)),
            (
                "Spacing (top and bottom edge to label)",
                Some(MismatchKind::MultiPart),
            ),
            ("  Spacing (icon to label)  ", None),
            ("Padding (label to icon)", Some(MismatchKind::BothWording)),
            ("Spacing", Some(MismatchKind::NoBracket)),
            ("Padding (icon to label)", Some(MismatchKind::RoleWording)),
            (
                "Spacing (glyph to label)",
                Some(MismatchKind::EndpointWording),
            ),
            ("Padding (glyph to label)", Some(MismatchKind::BothWording)),
        ] {
            assert_eq!(classify(stored, derived), want, "{stored}");
        }
    }

    #[test]
    fn check_counts_matches_mismatches_and_no_label() {
        let rec = |index: usize, raw: Value| RelationshipRecord {
            file: "x.json".into(),
            index,
            uuid: None,
            raw,
        };
        let scope = json!({"component": "x", "between": {"from": "icon", "to": "label"}});
        let records = vec![
            rec(
                0,
                json!({"scope": scope, "contextRole": ["spacing"], "context": "Spacing (icon to label)"}),
            ),
            rec(
                1,
                json!({"scope": scope, "contextRole": ["spacing"], "context": "  Spacing (label to icon) ",
                    "contextQualifier": "label to icon", "lifecycle": {"deprecatedIn": null}}),
            ),
            rec(
                2,
                json!({"scope": {"component": "x"}, "context": "Spacing"}),
            ),
            rec(3, json!({"scope": scope, "contextRole": ["spacing"]})),
            rec(
                4,
                json!({"scope": scope, "contextRole": ["spacing"], "context": "Nope",
                "lifecycle": {"deprecatedIn": "3.0.0"}}),
            ),
        ];
        let r = check(RegistryData::embedded(), &records);
        assert_eq!(
            (
                r.live_with_context,
                r.matched,
                r.no_label,
                r.mismatches.len()
            ),
            (3, 1, 1, 1)
        );
        assert_eq!(r.field_equals_bracket, 1);
        assert_eq!(r.mismatches[0].1.stored, "Spacing (label to icon)");
        assert_eq!(r.per_component().get("x"), Some(&1));
        assert_eq!(r.per_kind().get("endpoints-swapped"), Some(&1));
    }
}
