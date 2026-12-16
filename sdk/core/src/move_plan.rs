// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! The pure planner behind `design-data platform promote` and `platform demote`
//! (`spec/artifact-moves.md`).
//!
//! It reads records already loaded as JSON (the foundation's token and relationship files, and
//! each platform's manifest and `extensions/` files) and returns the [`Edit`]s a writer applies
//! plus a [`MoveReport`]: it touches no file and mints no identity. Tokens and relationships
//! are supported; the caller refuses every other kind before it gets here.

use std::collections::{BTreeMap, HashSet};

use serde::Serialize;
use serde_json::{json, Map, Value};

/// Which way an artifact moves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    /// Platform manifest to the foundation.
    Promote,
    /// Foundation to one platform manifest.
    Demote,
    /// One platform manifest to another (`plan_platform_move`).
    Move,
}

/// The kinds of record this slice moves.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Token,
    Relationship,
}

impl Kind {
    fn label(self) -> &'static str {
        match self {
            Kind::Token => "token",
            Kind::Relationship => "relationship",
        }
    }
}

/// The records of one file, in file order.
#[derive(Debug, Clone, Default)]
pub struct Records {
    pub file: String,
    pub records: Vec<Value>,
}

/// One platform as the planner sees it.
#[derive(Debug, Clone)]
pub struct PlatformDoc {
    pub id: String,
    /// Whether its manifest is a directory of this checkout the writer can edit.
    pub local: bool,
    /// The merged manifest document (`manifest.json` with its `extensions/` folded in).
    pub manifest: Value,
    /// `extensions/tokens/` records, by file.
    pub tokens: Vec<Records>,
    /// `extensions/relationships/` records, by file.
    pub relationships: Vec<Records>,
    /// Whether the platform's applied graph holds the moved record before the move; `None`
    /// when it could not be loaded.
    pub ships: Option<bool>,
}

/// Everything the planner reads.
#[derive(Debug, Clone)]
pub struct MoveInput {
    pub direction: Direction,
    pub kind: Kind,
    pub platform: String,
    pub uuid: String,
    /// Recorded as `lifecycle.moves[].proposal`.
    pub proposal: String,
    /// The foundation version that contains the move.
    pub version: String,
    pub date: Option<String>,
    /// The foundation file a promoted record goes to (default: chosen from the foundation).
    pub to_file: Option<String>,
    pub foundation_tokens: Vec<Records>,
    pub foundation_relationships: Vec<Records>,
    /// Every component name the foundation holds.
    pub foundation_components: HashSet<String>,
    /// Every platform, the mover included.
    pub platforms: Vec<PlatformDoc>,
    /// A demotion only: whether the record's `$ref` target is in the receiving platform's applied
    /// graph (it may exclude or narrow the target away). `None`: not checked.
    pub platform_holds_ref: Option<bool>,
}

/// One change to a file. The writer applies them in order.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "edit", rename_all = "camelCase")]
pub enum Edit {
    AddFoundationRecord {
        kind: Kind,
        file: String,
        record: Value,
    },
    ReplaceFoundationRecord {
        kind: Kind,
        file: String,
        uuid: String,
        record: Value,
    },
    AddPlatformRecord {
        platform: String,
        kind: Kind,
        file: String,
        record: Value,
    },
    RemovePlatformRecord {
        platform: String,
        kind: Kind,
        uuid: String,
    },
    RemoveOverride {
        platform: String,
        target: String,
    },
    AddOverride {
        platform: String,
        entry: Value,
    },
    SetOverrideBasis {
        platform: String,
        target: String,
        basis: Value,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Info,
    Blocking,
}

/// One line of the impact report.
#[derive(Debug, Clone, Serialize)]
pub struct Finding {
    pub platform: Option<String>,
    pub severity: Severity,
    pub message: String,
}

/// A `basis` override entry the move adds to another platform so its output does not change.
#[derive(Debug, Clone, Serialize)]
pub struct GeneratedBasis {
    pub platform: String,
    /// `false`: the manifest is not in this checkout, so the entry must be added by hand.
    pub local: bool,
    pub entry: Value,
}

/// What a move does and who it reaches.
#[derive(Debug, Clone, Serialize)]
pub struct MoveReport {
    pub direction: Direction,
    pub kind: Kind,
    pub platform: String,
    /// A manifest-to-manifest move: the manifest the record enters (`platform` is the one it
    /// leaves).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_platform: Option<String>,
    pub uuid: String,
    pub proposal: String,
    pub version: String,
    pub summary: Vec<String>,
    pub generated_basis: Vec<GeneratedBasis>,
    /// Other platforms the move reaches.
    pub affected: Vec<Finding>,
    /// References that no longer resolve, or that block removing a stub.
    pub dangling: Vec<Finding>,
    /// Platforms that narrow or exclude the record.
    pub excluded: Vec<Finding>,
    /// Same-uuid conflicts between manifests (`MANIFEST-009`).
    pub conflicts: Vec<Finding>,
}

impl MoveReport {
    /// Whether any finding refuses the move.
    pub fn blocking(&self) -> bool {
        self.dangling
            .iter()
            .chain(&self.conflicts)
            .chain(&self.affected)
            .chain(&self.excluded)
            .any(|f| f.severity == Severity::Blocking)
    }
}

/// The edits and the report of one move.
#[derive(Debug, Clone, Serialize)]
pub struct MovePlan {
    pub edits: Vec<Edit>,
    pub report: MoveReport,
}

/// Foundation token fields a manifest `extensions/tokens` record does not allow (the cascade
/// token schema rejects them): they describe the foundation's legacy output and concept grouping.
/// A demotion leaves them off the platform's copy; the stub keeps them.
pub const FOUNDATION_ONLY_FIELDS: [&str; 2] = ["set_schema", "conceptId"];

fn uuid_of(v: &Value) -> Option<&str> {
    v.get("uuid").and_then(Value::as_str)
}

fn find_in(files: &[Records], uuid: &str) -> Option<(String, usize)> {
    files.iter().find_map(|f| {
        f.records
            .iter()
            .position(|r| uuid_of(r) == Some(uuid))
            .map(|i| (f.file.clone(), i))
    })
}

fn record_at<'a>(files: &'a [Records], at: &(String, usize)) -> &'a Value {
    &files
        .iter()
        .find(|f| f.file == at.0)
        .expect("file of a found record")
        .records[at.1]
}

/// The note fields a manifest entry carries next to its record: not part of the record.
fn strip_notes(rec: &mut Value) {
    if let Some(o) = rec.as_object_mut() {
        for k in ["reason", "basis", "op"] {
            o.shift_remove(k);
        }
    }
}

fn stripped(rec: &Value) -> Value {
    let mut r = rec.clone();
    strip_notes(&mut r);
    r
}

fn lifecycle_mut(rec: &mut Value) -> &mut Map<String, Value> {
    let o = rec.as_object_mut().expect("a record is an object");
    if !o.get("lifecycle").is_some_and(Value::is_object) {
        o.insert("lifecycle".to_string(), json!({}));
    }
    o.get_mut("lifecycle")
        .and_then(Value::as_object_mut)
        .expect("lifecycle is an object")
}

fn is_deprecated(rec: &Value) -> bool {
    rec.pointer("/lifecycle/deprecatedIn")
        .is_some_and(|v| v.as_str().is_none_or(|s| !s.is_empty()))
}

fn looks_like_uuid(s: &str) -> bool {
    s.len() == 36 && s.bytes().filter(|b| *b == b'-').count() == 4
}

fn move_entry(inp: &MoveInput, from: Value, to: Value, evidence: &[String]) -> Value {
    let direction = match inp.direction {
        Direction::Promote => "promote",
        Direction::Demote => "demote",
        Direction::Move => "move",
    };
    entry_json(
        direction,
        from,
        to,
        &inp.version,
        &inp.proposal,
        inp.date.as_deref(),
        evidence,
    )
}

fn entry_json(
    direction: &str,
    from: Value,
    to: Value,
    version: &str,
    proposal: &str,
    date: Option<&str>,
    evidence: &[String],
) -> Value {
    let mut e = json!({
        "direction": direction,
        "from": from,
        "to": to,
        "version": version,
        "proposal": proposal,
    });
    let o = e.as_object_mut().expect("object");
    if let Some(d) = date {
        o.insert("date".into(), json!(d));
    }
    if !evidence.is_empty() {
        o.insert("evidence".into(), json!(evidence));
    }
    e
}

fn push_move(rec: &mut Value, entry: Value) {
    let lc = lifecycle_mut(rec);
    match lc.get_mut("moves").and_then(Value::as_array_mut) {
        Some(a) => a.push(entry),
        None => {
            lc.insert("moves".into(), json!([entry]));
        }
    }
}

fn platform<'a>(inp: &'a MoveInput, id: &str) -> Result<&'a PlatformDoc, String> {
    inp.platforms
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("platform `{id}` is not configured"))
}

fn foundation(inp: &MoveInput) -> &[Records] {
    match inp.kind {
        Kind::Token => &inp.foundation_tokens,
        Kind::Relationship => &inp.foundation_relationships,
    }
}

fn platform_records(p: &PlatformDoc, kind: Kind) -> &[Records] {
    match kind {
        Kind::Token => &p.tokens,
        Kind::Relationship => &p.relationships,
    }
}

fn overrides_of(p: &PlatformDoc) -> &[Value] {
    p.manifest
        .get("overrides")
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn override_for<'a>(p: &'a PlatformDoc, uuid: &str) -> Option<&'a Value> {
    overrides_of(p)
        .iter()
        .find(|e| e.get("target").and_then(Value::as_str) == Some(uuid))
}

fn finding(platform: Option<&str>, severity: Severity, message: String) -> Finding {
    Finding {
        platform: platform.map(str::to_string),
        severity,
        message,
    }
}

/// Plan one promote or demote.
///
/// # Errors
///
/// A message when the move cannot be planned at all: an unknown platform or uuid, a record that
/// is owned in both places already, a deprecated record, a rename, a divergence of a
/// relationship, or a missing proposal or version. Findings that only block the move (a
/// dangling reference, a same-uuid conflict) are in the report instead.
pub fn plan_move(inp: &MoveInput) -> Result<MovePlan, String> {
    if inp.proposal.trim().is_empty() {
        return Err(
            "a move needs a proposal: pass `--proposal <file under docs/proposals/>`".into(),
        );
    }
    if inp.version.trim().is_empty() {
        return Err("a move needs the foundation version that contains it".into());
    }
    let mut report = MoveReport {
        direction: inp.direction,
        kind: inp.kind,
        platform: inp.platform.clone(),
        to_platform: None,
        uuid: inp.uuid.clone(),
        proposal: inp.proposal.clone(),
        version: inp.version.clone(),
        summary: vec![],
        generated_basis: vec![],
        affected: vec![],
        dangling: vec![],
        excluded: vec![],
        conflicts: vec![],
    };
    let mut edits = Vec::new();
    match inp.direction {
        Direction::Promote => promote(inp, &mut report, &mut edits)?,
        Direction::Demote => demote(inp, &mut report, &mut edits)?,
        Direction::Move => {
            return Err("use `plan_platform_move` for a manifest-to-manifest move".into())
        }
    }
    Ok(MovePlan { edits, report })
}

fn includes_key(kind: Kind) -> &'static str {
    match kind {
        Kind::Token => "tokens",
        Kind::Relationship => "relationships",
    }
}

/// The foundation and the platform both hold the record: a deprecated foundation record is the
/// demotion window (a stub, with the platform as owner), which `validate` accepts; a live one is
/// a half-done move.
fn both_own(inp: &MoveInput, foundation_rec: &Value) -> String {
    let label = inp.kind.label();
    if is_deprecated(foundation_rec) {
        format!(
            "{label} {} is in its demotion window: the foundation holds a deprecated stub and \
             `{}` owns the record, so there is nothing to move. Remove the stub after the notice \
             window (two minor versions after its `deprecatedIn`); moving it back is not \
             supported by this command",
            inp.uuid, inp.platform
        )
    } else {
        format!(
            "{label} {} is owned by the foundation and by `{}` (MANIFEST-008): a half-done \
             move; delete the manifest copy or the foundation record by hand",
            inp.uuid, inp.platform
        )
    }
}

fn promote(inp: &MoveInput, report: &mut MoveReport, edits: &mut Vec<Edit>) -> Result<(), String> {
    let p = platform(inp, &inp.platform)?;
    let in_foundation = find_in(foundation(inp), &inp.uuid);
    let in_manifest = find_in(platform_records(p, inp.kind), &inp.uuid);
    let label = inp.kind.label();
    match (in_foundation, in_manifest) {
        (Some(f), Some(_)) => Err(both_own(inp, record_at(foundation(inp), &f))),
        (None, Some(at)) => promote_record(inp, p, &at, report, edits),
        (Some(at), None) => promote_divergence(inp, p, &at, report, edits),
        (None, None) => Err(format!(
            "{label} {} is not in the `{}` manifest's extensions or in the foundation",
            inp.uuid, inp.platform
        )),
    }
}

fn promote_record(
    inp: &MoveInput,
    p: &PlatformDoc,
    at: &(String, usize),
    report: &mut MoveReport,
    edits: &mut Vec<Edit>,
) -> Result<(), String> {
    let original = record_at(platform_records(p, inp.kind), at);
    let mut record = stripped(original);
    let mut evidence = vec![p.id.clone()];

    // References the record makes must resolve in the foundation.
    let foundation_uuids: HashSet<&str> = inp
        .foundation_tokens
        .iter()
        .chain(&inp.foundation_relationships)
        .flat_map(|f| f.records.iter().filter_map(uuid_of))
        .collect();
    if let Some(target) = record.get("$ref").and_then(Value::as_str) {
        if looks_like_uuid(target) && !foundation_uuids.contains(target) {
            report.dangling.push(finding(
                None,
                Severity::Blocking,
                format!(
                    "`$ref` {target} does not resolve in the foundation: promote its target in \
                     the same change"
                ),
            ));
        }
    }
    let component = record
        .pointer("/scope/component")
        .and_then(Value::as_str)
        .map(str::to_string);
    if inp.kind == Kind::Relationship {
        if let Some(c) = &component {
            if !inp.foundation_components.contains(c) {
                report.dangling.push(finding(
                    None,
                    Severity::Blocking,
                    format!(
                        "scope.component `{c}` is not a foundation component: components are \
                         not moved by this command"
                    ),
                ));
            }
        }
    }

    // The same uuid owned by another manifest (MANIFEST-009).
    for q in inp.platforms.iter().filter(|q| q.id != p.id) {
        if let Some(theirs) = find_in(platform_records(q, inp.kind), &inp.uuid) {
            let other = record_at(platform_records(q, inp.kind), &theirs);
            if stripped(other) == record {
                report.conflicts.push(finding(
                    Some(&q.id),
                    Severity::Info,
                    format!(
                        "`{}` owns the same {} with the same content (MANIFEST-009): its copy is \
                         removed in this change",
                        q.id,
                        inp.kind.label()
                    ),
                ));
                evidence.push(q.id.clone());
                if q.local {
                    edits.push(Edit::RemovePlatformRecord {
                        platform: q.id.clone(),
                        kind: inp.kind,
                        uuid: inp.uuid.clone(),
                    });
                }
            } else {
                report.conflicts.push(finding(
                    Some(&q.id),
                    Severity::Blocking,
                    format!(
                        "`{}` owns the same {} with different content (MANIFEST-009): the \
                         foundation team must choose the values, and `{}` keeps its own as an \
                         `overrides` entry",
                        q.id,
                        inp.kind.label(),
                        q.id
                    ),
                ));
            }
        }
    }

    // The foundation file.
    let file = match &inp.to_file {
        Some(f) => f.clone(),
        None => match default_foundation_file(inp, &record, component.as_deref()) {
            Ok(f) => f,
            Err(why) => {
                report
                    .conflicts
                    .push(finding(None, Severity::Blocking, why));
                String::new()
            }
        },
    };
    if inp.kind == Kind::Token {
        let entry = move_entry(
            inp,
            json!({ "platform": p.id }),
            json!({ "foundation": true }),
            &evidence,
        );
        push_move(&mut record, entry);
    }
    report.summary.push(format!(
        "move the {} record {} from the `{}` manifest into foundation file `{file}`",
        inp.kind.label(),
        inp.uuid,
        p.id
    ));
    if inp.kind == Kind::Relationship {
        report.summary.push(
            "a relationship has no `lifecycle.moves`: the proposal names the move".to_string(),
        );
    }
    edits.insert(
        0,
        Edit::AddFoundationRecord {
            kind: inp.kind,
            file,
            record,
        },
    );
    edits.insert(
        1,
        Edit::RemovePlatformRecord {
            platform: p.id.clone(),
            kind: inp.kind,
            uuid: inp.uuid.clone(),
        },
    );

    // Everyone else now receives the record from the foundation.
    let key = includes_key(inp.kind);
    for q in inp.platforms.iter().filter(|q| q.id != p.id) {
        if override_for(q, &inp.uuid).is_some() {
            report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "an `overrides` entry targets this uuid and starts to apply".to_string(),
            ));
        }
        let narrowed = q
            .manifest
            .pointer(&format!("/includeNames/{key}"))
            .is_some_and(Value::is_array);
        let excludes = q
            .manifest
            .get("exclude")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        let note = if narrowed {
            format!(
                "`includeNames.{key}` is present and does not list the record: it will not \
                 ship there"
            )
        } else if inp.kind == Kind::Token && excludes > 0 {
            format!(
                "now ships it unless one of its {excludes} `exclude` entries matches (not \
                 evaluated); its lists are not edited"
            )
        } else {
            "now ships it; to keep it out the platform must exclude it".to_string()
        };
        report
            .excluded
            .push(finding(Some(&q.id), Severity::Info, note));
    }
    Ok(())
}

fn default_foundation_file(
    inp: &MoveInput,
    record: &Value,
    component: Option<&str>,
) -> Result<String, String> {
    match inp.kind {
        Kind::Token => {
            let schema = record.get("$schema").and_then(Value::as_str);
            let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
            for f in &inp.foundation_tokens {
                let n = f
                    .records
                    .iter()
                    .filter(|r| r.get("$schema").and_then(Value::as_str) == schema)
                    .count();
                if n > 0 {
                    counts.insert(f.file.as_str(), n);
                }
            }
            counts
                .into_iter()
                .max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(a.0)))
                .map(|(f, _)| f.to_string())
                .ok_or_else(|| {
                    "no foundation token file holds tokens of this `$schema`: pass `--to-file`"
                        .to_string()
                })
        }
        Kind::Relationship => component
            .map(|c| format!("{c}.json"))
            .ok_or_else(|| "the relationship has no scope.component: pass `--to-file`".to_string()),
    }
}

fn promote_divergence(
    inp: &MoveInput,
    p: &PlatformDoc,
    at: &(String, usize),
    report: &mut MoveReport,
    edits: &mut Vec<Edit>,
) -> Result<(), String> {
    if inp.kind == Kind::Relationship {
        return Err(format!(
            "relationship {} is foundation-owned: a divergence of a relationship (an `op` \
             entry) is not promoted by this command; change the foundation record by hand",
            inp.uuid
        ));
    }
    let Some(entry) = override_for(p, &inp.uuid) else {
        return Err(format!(
            "token {} is owned by the foundation and `{}` has no `overrides` entry that targets \
             it by uuid: nothing to promote (an entry that targets by name or query is not \
             promoted; target the uuid)",
            inp.uuid, p.id
        ));
    };
    let foundation_rec = record_at(foundation(inp), at);
    if is_deprecated(foundation_rec) {
        return Err(format!(
            "token {} is deprecated: a deprecated record is a frozen archive, and a promotion \
             does not edit it",
            inp.uuid
        ));
    }
    if let Some(name) = entry.get("name") {
        return Err(format!(
            "promoting the rename of token {} is refused: it would rename the foundation record \
             in place and change its legacyKey (foundation name {} -> {}), a breaking change \
             that needs its own deprecation window",
            inp.uuid,
            foundation_rec.get("name").cloned().unwrap_or(Value::Null),
            name
        ));
    }
    let mut new_rec = foundation_rec.clone();
    let mut old: Option<(&str, Value)> = None;
    let mut new: Option<(&str, Value)> = None;
    {
        let o = new_rec.as_object_mut().expect("a record is an object");
        for key in ["value", "$ref"] {
            if foundation_rec.get(key).is_some() && old.is_none() {
                old = Some((key, foundation_rec[key].clone()));
            }
        }
        for key in ["value", "$ref"] {
            if let Some(v) = entry.get(key) {
                let other = if key == "value" { "$ref" } else { "value" };
                o.shift_remove(other);
                o.insert(key.to_string(), v.clone());
                new = Some((key, v.clone()));
            }
        }
    }
    let Some((new_key, new_val)) = new else {
        return Err(format!(
            "the `{}` override of token {} sets no value or `$ref`: nothing to promote",
            p.id, inp.uuid
        ));
    };
    let Some((old_key, old_val)) = old else {
        return Err(format!(
            "foundation token {} holds no value or `$ref`",
            inp.uuid
        ));
    };
    if let Some(target) = new_rec.get("$ref").and_then(Value::as_str) {
        let known: HashSet<&str> = inp
            .foundation_tokens
            .iter()
            .chain(&inp.foundation_relationships)
            .flat_map(|f| f.records.iter().filter_map(uuid_of))
            .collect();
        if looks_like_uuid(target) && !known.contains(target) {
            report.dangling.push(finding(
                None,
                Severity::Blocking,
                format!("`$ref` {target} does not resolve in the foundation"),
            ));
        }
    }
    push_move(
        &mut new_rec,
        move_entry(
            inp,
            json!({ "platform": p.id }),
            json!({ "foundation": true }),
            std::slice::from_ref(&p.id),
        ),
    );
    report.summary.push(format!(
        "fold the `{}` override of token {} into the foundation record ({new_key} replaces \
         {old_key}) and delete the override entry",
        p.id, inp.uuid
    ));
    edits.push(Edit::ReplaceFoundationRecord {
        kind: Kind::Token,
        file: at.0.clone(),
        uuid: inp.uuid.clone(),
        record: new_rec,
    });
    edits.push(Edit::RemoveOverride {
        platform: p.id.clone(),
        target: inp.uuid.clone(),
    });

    // Every other platform that ships the token keeps the old value.
    for q in inp.platforms.iter().filter(|q| q.id != p.id) {
        if let Some(theirs) = override_for(q, &inp.uuid) {
            if theirs.get("basis").is_some() {
                edits.push(Edit::SetOverrideBasis {
                    platform: q.id.clone(),
                    target: inp.uuid.clone(),
                    basis: json!({ new_key: new_val.clone() }),
                });
            }
            report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "its own override of this token is kept; its `basis` is rewritten to the new \
                 foundation value"
                    .to_string(),
            ));
            continue;
        }
        if q.ships == Some(false) {
            report.excluded.push(finding(
                Some(&q.id),
                Severity::Info,
                "does not ship this token (excluded or narrowed): no `basis` entry is needed"
                    .to_string(),
            ));
            continue;
        }
        let entry = json!({
            "target": inp.uuid,
            old_key: old_val.clone(),
            "basis": { new_key: new_val.clone() },
            "reason": format!(
                "keeps the value the foundation held before `{}` promoted this token ({})",
                p.id, inp.proposal
            ),
        });
        report.generated_basis.push(GeneratedBasis {
            platform: q.id.clone(),
            local: q.local,
            entry: entry.clone(),
        });
        if q.local {
            edits.push(Edit::AddOverride {
                platform: q.id.clone(),
                entry,
            });
        } else {
            report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "its manifest is not in this checkout: add the reported `basis` entry by hand \
                 before it takes this release"
                    .to_string(),
            ));
        }
    }
    Ok(())
}

fn demote(inp: &MoveInput, report: &mut MoveReport, edits: &mut Vec<Edit>) -> Result<(), String> {
    let p = platform(inp, &inp.platform)?;
    let label = inp.kind.label();
    let Some(at) = find_in(foundation(inp), &inp.uuid) else {
        return Err(format!("{label} {} is not in the foundation", inp.uuid));
    };
    if find_in(platform_records(p, inp.kind), &inp.uuid).is_some() {
        return Err(both_own(inp, record_at(foundation(inp), &at)));
    }
    let foundation_rec = record_at(foundation(inp), &at);
    if is_deprecated(foundation_rec) {
        return Err(format!(
            "{label} {} is deprecated: a deprecated record is a frozen archive, and a demotion \
             does not edit it",
            inp.uuid
        ));
    }

    // The platform's own record: the foundation record, with the platform's divergence folded in.
    let mut theirs = foundation_rec.clone();
    if inp.kind == Kind::Token {
        if let Some(entry) = override_for(p, &inp.uuid) {
            let o = theirs.as_object_mut().expect("a record is an object");
            for key in ["value", "$ref"] {
                if let Some(v) = entry.get(key) {
                    let other = if key == "value" { "$ref" } else { "value" };
                    o.shift_remove(other);
                    o.insert(key.to_string(), v.clone());
                }
            }
            if let Some(n) = entry.get("name") {
                o.insert("name".to_string(), n.clone());
            }
            report.summary.push(format!(
                "fold the `{}` override into its new record and delete the override entry",
                p.id
            ));
            edits.push(Edit::RemoveOverride {
                platform: p.id.clone(),
                target: inp.uuid.clone(),
            });
        }
    }
    if inp.kind == Kind::Token {
        if let Some(o) = theirs.as_object_mut() {
            let dropped: Vec<&str> = FOUNDATION_ONLY_FIELDS
                .into_iter()
                .filter(|k| o.shift_remove(*k).is_some())
                .collect();
            if !dropped.is_empty() {
                report.summary.push(format!(
                    "leave {} off the platform's copy (a manifest token record does not allow \
                     them); the foundation stub keeps them",
                    dropped.join(" and ")
                ));
            }
        }
    }
    let entry = move_entry(
        inp,
        json!({ "foundation": true }),
        json!({ "platform": p.id }),
        &[],
    );
    if inp.kind == Kind::Token {
        push_move(&mut theirs, entry.clone());
    }
    if let Some(o) = theirs.as_object_mut() {
        o.insert(
            "reason".to_string(),
            json!(format!(
                "demoted from the foundation ({}); the foundation keeps a deprecated stub for \
                 the notice period",
                inp.proposal
            )),
        );
    }

    // The foundation stub: same identity and value, deprecated, and the move recorded.
    let mut stub = foundation_rec.clone();
    {
        let lc = lifecycle_mut(&mut stub);
        lc.insert("deprecatedIn".into(), json!(inp.version));
        lc.insert(
            "deprecatedComment".into(),
            json!(format!(
                "Moved to the `{}` platform manifest ({}). Copy it into your own extensions \
                 before this stub is removed.",
                p.id, inp.proposal
            )),
        );
    }
    if inp.kind == Kind::Token {
        push_move(&mut stub, entry);
    }

    report.summary.push(format!(
        "keep foundation {label} {} as a deprecated stub (deprecatedIn {})",
        inp.uuid, inp.version
    ));
    let platform_file = at.0.clone();
    report.summary.push(format!(
        "write the full record into the `{}` manifest's extensions file `{platform_file}`",
        p.id
    ));
    if inp.kind == Kind::Relationship {
        report.summary.push(
            "a relationship has no `lifecycle.moves`: the stub's deprecatedComment and the \
             proposal name the move"
                .to_string(),
        );
    }
    edits.push(Edit::ReplaceFoundationRecord {
        kind: inp.kind,
        file: at.0.clone(),
        uuid: inp.uuid.clone(),
        record: stub,
    });
    edits.push(Edit::AddPlatformRecord {
        platform: p.id.clone(),
        kind: inp.kind,
        file: platform_file,
        record: theirs,
    });

    if inp.platform_holds_ref == Some(false) {
        let target = foundation_rec
            .get("$ref")
            .and_then(Value::as_str)
            .unwrap_or_default();
        report.dangling.push(finding(
            Some(&p.id),
            Severity::Blocking,
            format!(
                "`$ref` {target} is not in the `{}` platform's applied graph (it excludes or \
                 narrows it away), so the moved record would not resolve there",
                p.id
            ),
        ));
    }

    // Who still resolves the stub.
    for q in inp.platforms.iter().filter(|q| q.id != p.id) {
        if override_for(q, &inp.uuid).is_some() {
            report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "an `overrides` entry targets the stub: it keeps working during the notice \
                 period and loses its target when the stub is removed"
                    .to_string(),
            ));
        }
        if find_in(platform_records(q, inp.kind), &inp.uuid).is_some() {
            report.conflicts.push(finding(
                Some(&q.id),
                Severity::Blocking,
                format!(
                    "`{}` already owns the same {label} (MANIFEST-009): resolve it before the \
                     move",
                    q.id
                ),
            ));
        }
        match q.ships {
            Some(false) => report.excluded.push(finding(
                Some(&q.id),
                Severity::Info,
                "does not ship this record: no change".to_string(),
            )),
            _ => report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "keeps resolving the stub unchanged for the notice period".to_string(),
            )),
        }
    }
    let users = inp
        .foundation_tokens
        .iter()
        .chain(&inp.foundation_relationships)
        .flat_map(|f| f.records.iter())
        .filter(|r| r.get("$ref").and_then(Value::as_str) == Some(inp.uuid.as_str()))
        .count();
    if users > 0 {
        report.dangling.push(finding(
            None,
            Severity::Info,
            format!(
                "{users} foundation record(s) alias this {label}: they resolve to the stub now \
                 and block removing it"
            ),
        ));
    }
    Ok(())
}

/// Everything the planner reads for a manifest-to-manifest move.
#[derive(Debug, Clone)]
pub struct PlatformMoveInput {
    pub kind: Kind,
    /// The manifest the record leaves.
    pub from: String,
    /// The manifest the record enters.
    pub to: String,
    pub uuid: String,
    /// Recorded as `lifecycle.moves[].proposal`.
    pub proposal: String,
    /// Recorded as `lifecycle.moves[].version`.
    pub version: String,
    pub date: Option<String>,
    pub foundation_tokens: Vec<Records>,
    pub foundation_relationships: Vec<Records>,
    /// The component names a relationship written into the target can scope to: the foundation's
    /// and the target's own.
    pub components: HashSet<String>,
    /// Whether the record's `$ref` target is in the target's applied graph; `None`: not checked.
    pub target_holds_ref: Option<bool>,
    /// Every platform, both endpoints included.
    pub platforms: Vec<PlatformDoc>,
}

fn aliases_of<'a>(files: &'a [Records], uuid: &'a str) -> impl Iterator<Item = &'a Value> + 'a {
    files
        .iter()
        .flat_map(|f| f.records.iter())
        .filter(move |r| r.get("$ref").and_then(Value::as_str) == Some(uuid))
}

/// The record without the `lifecycle.moves` entries of a manifest-to-manifest move from `from`
/// to `to` (whatever their version, proposal or date): what an earlier, interrupted run of this
/// move wrote into the target.
fn without_own_move(rec: &Value, from: &str, to: &str) -> Value {
    let mut r = rec.clone();
    let Some(lc) = r.get_mut("lifecycle").and_then(Value::as_object_mut) else {
        return r;
    };
    if let Some(moves) = lc.get_mut("moves").and_then(Value::as_array_mut) {
        moves.retain(|m| {
            !(m.get("direction").and_then(Value::as_str) == Some("move")
                && m.pointer("/from/platform").and_then(Value::as_str) == Some(from)
                && m.pointer("/to/platform").and_then(Value::as_str) == Some(to))
        });
        if moves.is_empty() {
            lc.shift_remove("moves");
        }
    }
    if lc.is_empty() {
        if let Some(o) = r.as_object_mut() {
            o.shift_remove("lifecycle");
        }
    }
    r
}

/// Plan one move of a token or relationship record from one manifest to another. The record
/// keeps its `uuid`; it is added to the target and removed from the source in the same change
/// (the writer applies the add first). A target that already holds an equal record (a move
/// that stopped after its add) gets no second copy: the plan only removes the source's.
///
/// # Errors
///
/// A message when the move cannot be planned: a missing proposal or version, the same manifest
/// on both ends, a manifest outside this checkout, a record the foundation owns, or a record
/// that is in neither manifest. Findings that block (a target copy that differs, a reference
/// that would not resolve) are in the report.
pub fn plan_platform_move(inp: &PlatformMoveInput) -> Result<MovePlan, String> {
    if inp.proposal.trim().is_empty() {
        return Err(
            "a move needs a proposal: pass `--proposal <file under docs/proposals/>`".into(),
        );
    }
    if inp.version.trim().is_empty() {
        return Err(
            "a move needs a version for its `lifecycle.moves` entry: pass `--version`".into(),
        );
    }
    if inp.from == inp.to {
        return Err(format!("`{}` is both ends of the move", inp.from));
    }
    let find = |id: &str| {
        inp.platforms
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| format!("platform `{id}` is not configured"))
    };
    let (src, dst) = (find(&inp.from)?, find(&inp.to)?);
    for p in [src, dst] {
        if !p.local {
            return Err(format!(
                "platform `{}` keeps its manifest in another repository: a move edits source \
                 files, so both ends need a local manifest",
                p.id
            ));
        }
    }
    let label = inp.kind.label();
    let found = match inp.kind {
        Kind::Token => &inp.foundation_tokens,
        Kind::Relationship => &inp.foundation_relationships,
    };
    let in_src = find_in(platform_records(src, inp.kind), &inp.uuid);
    let in_dst = find_in(platform_records(dst, inp.kind), &inp.uuid);
    if find_in(found, &inp.uuid).is_some() {
        return Err(if in_src.is_some() || in_dst.is_some() {
            format!(
                "{label} {} is owned by the foundation and by a manifest (MANIFEST-008): resolve \
                 that by hand before moving it",
                inp.uuid
            )
        } else {
            format!(
                "{label} {} is owned by the foundation: a divergence (an `overrides` entry) is \
                 not a record and does not move between manifests; use `platform demote` to give \
                 it to a platform",
                inp.uuid
            )
        });
    }
    let mut report = MoveReport {
        direction: Direction::Move,
        kind: inp.kind,
        platform: inp.from.clone(),
        to_platform: Some(inp.to.clone()),
        uuid: inp.uuid.clone(),
        proposal: inp.proposal.clone(),
        version: inp.version.clone(),
        summary: vec![],
        generated_basis: vec![],
        affected: vec![],
        dangling: vec![],
        excluded: vec![],
        conflicts: vec![],
    };
    let mut edits = Vec::new();
    let Some(at) = in_src else {
        return Err(if in_dst.is_some() {
            format!(
                "{label} {} is already in the `{}` manifest and not in `{}`: the move is done",
                inp.uuid, inp.to, inp.from
            )
        } else {
            format!(
                "{label} {} is not in the `{}` or the `{}` manifest's extensions",
                inp.uuid, inp.from, inp.to
            )
        });
    };
    let record = stripped(record_at(platform_records(src, inp.kind), &at));
    let mut new_rec = record.clone();
    if inp.kind == Kind::Token {
        push_move(
            &mut new_rec,
            entry_json(
                "move",
                json!({ "platform": inp.from }),
                json!({ "platform": inp.to }),
                &inp.version,
                &inp.proposal,
                inp.date.as_deref(),
                &[],
            ),
        );
    } else {
        report.summary.push(
            "a relationship has no `lifecycle.moves`: the proposal names the move".to_string(),
        );
    }

    // Other records of the source that point at it lose their target.
    let mut users = 0usize;
    for files in [&src.tokens, &src.relationships] {
        users += aliases_of(files, &inp.uuid).count();
    }
    users += overrides_of(src)
        .iter()
        .filter(|e| e.get("$ref").and_then(Value::as_str) == Some(inp.uuid.as_str()))
        .count();
    if users > 0 {
        report.dangling.push(finding(
            Some(&inp.from),
            Severity::Blocking,
            format!(
                "{users} other record(s) of `{}` point at this {label} by `$ref` and would no \
                 longer resolve: move them in the same change",
                inp.from
            ),
        ));
    }
    // What the record points at must resolve in the target.
    if inp.target_holds_ref == Some(false) {
        let target = record
            .get("$ref")
            .and_then(Value::as_str)
            .unwrap_or_default();
        report.dangling.push(finding(
            Some(&inp.to),
            Severity::Blocking,
            format!(
                "`$ref` {target} is not in the `{}` platform's applied graph, so the record \
                 would not resolve there",
                inp.to
            ),
        ));
    }
    if inp.kind == Kind::Relationship {
        if let Some(c) = record.pointer("/scope/component").and_then(Value::as_str) {
            if !inp.components.contains(c) {
                report.dangling.push(finding(
                    Some(&inp.to),
                    Severity::Blocking,
                    format!(
                        "scope.component `{c}` is not a component the `{}` manifest can see",
                        inp.to
                    ),
                ));
            }
        }
    }

    match in_dst {
        Some(held) => {
            let theirs = stripped(record_at(platform_records(dst, inp.kind), &held));
            let theirs = without_own_move(&theirs, &inp.from, &inp.to);
            if theirs == record {
                report.conflicts.push(finding(
                    Some(&inp.to),
                    Severity::Info,
                    format!(
                        "`{}` already holds the same {label} with the same content (MANIFEST-009): \
                         a move that stopped after its add, or a shared record. The move only \
                         removes it from `{}`",
                        inp.to, inp.from
                    ),
                ));
                report.summary.push(format!(
                    "remove the {label} record {} from the `{}` manifest; `{}` already holds it",
                    inp.uuid, inp.from, inp.to
                ));
            } else {
                report.conflicts.push(finding(
                    Some(&inp.to),
                    Severity::Blocking,
                    format!(
                        "`{}` already holds a {label} with this uuid and different content \
                         (MANIFEST-009): the move cannot choose between them",
                        inp.to
                    ),
                ));
            }
        }
        None => {
            report.summary.push(format!(
                "move the {label} record {} from the `{}` manifest into the `{}` manifest's \
                 file `{}`",
                inp.uuid, inp.from, inp.to, at.0
            ));
            edits.push(Edit::AddPlatformRecord {
                platform: inp.to.clone(),
                kind: inp.kind,
                file: at.0.clone(),
                record: new_rec,
            });
        }
    }
    edits.push(Edit::RemovePlatformRecord {
        platform: inp.from.clone(),
        kind: inp.kind,
        uuid: inp.uuid.clone(),
    });

    for q in inp
        .platforms
        .iter()
        .filter(|q| q.id != inp.from && q.id != inp.to)
    {
        if override_for(q, &inp.uuid).is_some() {
            report.affected.push(finding(
                Some(&q.id),
                Severity::Info,
                "an `overrides` entry targets this uuid; it is kept".to_string(),
            ));
        }
        if let Some(theirs) = find_in(platform_records(q, inp.kind), &inp.uuid) {
            let same = stripped(record_at(platform_records(q, inp.kind), &theirs)) == record;
            report.conflicts.push(finding(
                Some(&q.id),
                Severity::Info,
                format!(
                    "also owns this {label} ({} content, MANIFEST-009); it is not edited",
                    if same { "the same" } else { "different" }
                ),
            ));
        }
    }
    if inp.kind == Kind::Token {
        let excludes = dst
            .manifest
            .get("exclude")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        if excludes > 0 {
            report.excluded.push(finding(
                Some(&inp.to),
                Severity::Info,
                format!("has {excludes} `exclude` entries (not evaluated): check the record still ships there"),
            ));
        }
    }
    Ok(MovePlan { edits, report })
}

#[cfg(test)]
mod tests {
    use super::*;

    const U: &str = "11111111-1111-4111-8111-111111111111";
    const T: &str = "22222222-2222-4222-8222-222222222222";

    fn tok(uuid: &str, value: &str) -> Value {
        json!({"name": {"property": "x"}, "$schema": "s", "value": value, "uuid": uuid})
    }

    fn input(direction: Direction) -> MoveInput {
        MoveInput {
            direction,
            kind: Kind::Token,
            platform: "ios".into(),
            uuid: U.into(),
            proposal: "docs/proposals/001.md".into(),
            version: "4.28.0".into(),
            date: None,
            to_file: None,
            foundation_tokens: vec![Records {
                file: "a.tokens.json".into(),
                records: vec![tok(T, "1")],
            }],
            foundation_relationships: vec![],
            foundation_components: HashSet::new(),
            platform_holds_ref: None,
            platforms: vec![
                PlatformDoc {
                    id: "ios".into(),
                    local: true,
                    manifest: json!({}),
                    tokens: vec![Records {
                        file: "n.tokens.json".into(),
                        records: vec![tok(U, "2")],
                    }],
                    relationships: vec![],
                    ships: Some(true),
                },
                PlatformDoc {
                    id: "web".into(),
                    local: true,
                    manifest: json!({}),
                    tokens: vec![],
                    relationships: vec![],
                    ships: Some(true),
                },
            ],
        }
    }

    #[test]
    fn promote_needs_a_proposal() {
        let mut i = input(Direction::Promote);
        i.proposal = " ".into();
        assert!(plan_move(&i).unwrap_err().contains("proposal"));
    }

    #[test]
    fn promote_copies_the_uuid_and_records_the_move() {
        let plan = plan_move(&input(Direction::Promote)).unwrap();
        let Edit::AddFoundationRecord { record, file, .. } = &plan.edits[0] else {
            panic!("{:?}", plan.edits)
        };
        assert_eq!(file, "a.tokens.json");
        assert_eq!(record["uuid"], U);
        let mv = &record["lifecycle"]["moves"][0];
        assert_eq!(mv["direction"], "promote");
        assert_eq!(mv["proposal"], "docs/proposals/001.md");
        assert_eq!(mv["from"], json!({"platform": "ios"}));
        assert!(plan.edits.iter().any(
            |e| matches!(e, Edit::RemovePlatformRecord { platform, .. } if platform == "ios")
        ));
    }

    #[test]
    fn promote_folds_a_divergence_and_generates_basis_for_the_others() {
        let mut i = input(Direction::Promote);
        i.foundation_tokens[0].records.push(tok(U, "old"));
        i.platforms[0].tokens.clear();
        i.platforms[0].manifest = json!({"overrides": [{"target": U, "value": "new"}]});
        let plan = plan_move(&i).unwrap();
        let Edit::ReplaceFoundationRecord { record, .. } = &plan.edits[0] else {
            panic!("{:?}", plan.edits)
        };
        assert_eq!(record["value"], "new");
        let basis = plan
            .edits
            .iter()
            .find_map(|e| match e {
                Edit::AddOverride { platform, entry } if platform == "web" => Some(entry),
                _ => None,
            })
            .expect("a basis entry for web");
        assert_eq!(basis["value"], "old");
        assert_eq!(basis["basis"], json!({"value": "new"}));
        assert!(basis["reason"].as_str().is_some_and(|r| !r.is_empty()));
        assert_eq!(plan.report.generated_basis.len(), 1);
    }

    #[test]
    fn promote_of_a_rename_is_refused_naming_the_legacy_key() {
        let mut i = input(Direction::Promote);
        i.foundation_tokens[0].records.push(tok(U, "old"));
        i.platforms[0].tokens.clear();
        i.platforms[0].manifest = json!({"overrides": [{"target": U, "name": {"property": "y"}}]});
        let e = plan_move(&i).unwrap_err();
        assert!(e.contains("legacyKey") && e.contains("rename"), "{e}");
    }

    #[test]
    fn demote_leaves_a_stub_and_folds_the_override() {
        let mut i = input(Direction::Demote);
        i.foundation_tokens[0].records.push(tok(U, "old"));
        i.platforms[0].tokens.clear();
        i.platforms[0].manifest = json!({"overrides": [{"target": U, "value": "mine"}]});
        let plan = plan_move(&i).unwrap();
        let stub = plan
            .edits
            .iter()
            .find_map(|e| match e {
                Edit::ReplaceFoundationRecord { record, .. } => Some(record),
                _ => None,
            })
            .expect("a stub");
        assert_eq!(stub["uuid"], U);
        assert_eq!(stub["value"], "old");
        assert_eq!(stub["lifecycle"]["deprecatedIn"], "4.28.0");
        assert_eq!(stub["lifecycle"]["moves"][0]["direction"], "demote");
        let theirs = plan
            .edits
            .iter()
            .find_map(|e| match e {
                Edit::AddPlatformRecord { record, .. } => Some(record),
                _ => None,
            })
            .expect("a platform record");
        assert_eq!(theirs["uuid"], U);
        assert_eq!(theirs["value"], "mine");
        assert!(theirs["lifecycle"].get("deprecatedIn").is_none());
        assert!(plan
            .edits
            .iter()
            .any(|e| matches!(e, Edit::RemoveOverride { platform, .. } if platform == "ios")));
    }

    #[test]
    fn demote_leaves_foundation_only_fields_off_the_platform_copy() {
        let mut i = input(Direction::Demote);
        let mut t = tok(U, "old");
        t["conceptId"] = json!("c");
        t["set_schema"] = json!("s");
        i.foundation_tokens[0].records.push(t);
        i.platforms[0].tokens.clear();
        let plan = plan_move(&i).unwrap();
        let theirs = plan
            .edits
            .iter()
            .find_map(|e| match e {
                Edit::AddPlatformRecord { record, .. } => Some(record),
                _ => None,
            })
            .unwrap();
        assert!(theirs.get("conceptId").is_none() && theirs.get("set_schema").is_none());
        let stub = plan
            .edits
            .iter()
            .find_map(|e| match e {
                Edit::ReplaceFoundationRecord { record, .. } => Some(record),
                _ => None,
            })
            .unwrap();
        assert_eq!(stub["conceptId"], "c");
    }

    #[test]
    fn a_same_uuid_copy_elsewhere_is_info_when_equal_and_blocking_when_different() {
        let mut i = input(Direction::Promote);
        i.platforms[1].tokens = vec![Records {
            file: "x.tokens.json".into(),
            records: vec![tok(U, "2")],
        }];
        let plan = plan_move(&i).unwrap();
        assert_eq!(plan.report.conflicts[0].severity, Severity::Info);
        assert!(!plan.report.blocking());
        i.platforms[1].tokens[0].records[0] = tok(U, "other");
        let plan = plan_move(&i).unwrap();
        assert_eq!(plan.report.conflicts[0].severity, Severity::Blocking);
        assert!(plan.report.blocking());
    }

    #[test]
    fn a_dangling_alias_blocks() {
        let mut i = input(Direction::Promote);
        i.platforms[0].tokens[0].records[0] = json!({
            "name": {"property": "x"}, "$schema": "s", "uuid": U,
            "$ref": "33333333-3333-4333-8333-333333333333"
        });
        let plan = plan_move(&i).unwrap();
        assert!(plan.report.blocking());
    }
}

#[cfg(test)]
mod ref_tests {
    use super::*;

    #[test]
    fn demote_blocks_when_the_platform_does_not_hold_the_ref_target() {
        let rec = json!({"name": {"property": "x"}, "$schema": "s", "$ref": "t", "uuid": "11111111-1111-4111-8111-111111111111"});
        let i = MoveInput {
            direction: Direction::Demote,
            kind: Kind::Token,
            platform: "ios".into(),
            uuid: "11111111-1111-4111-8111-111111111111".into(),
            proposal: "p".into(),
            version: "1".into(),
            date: None,
            to_file: None,
            foundation_tokens: vec![Records {
                file: "a".into(),
                records: vec![rec],
            }],
            foundation_relationships: vec![],
            foundation_components: HashSet::new(),
            platform_holds_ref: Some(false),
            platforms: vec![PlatformDoc {
                id: "ios".into(),
                local: true,
                manifest: json!({}),
                tokens: vec![],
                relationships: vec![],
                ships: Some(true),
            }],
        };
        assert!(plan_move(&i).unwrap().report.blocking());
        let mut ok = i;
        ok.platform_holds_ref = Some(true);
        assert!(!plan_move(&ok).unwrap().report.blocking());
    }
}

#[cfg(test)]
mod platform_move_tests {
    use super::*;

    const U: &str = "11111111-1111-4111-8111-111111111111";

    fn tok(value: &str) -> Value {
        json!({"name": {"property": "x"}, "$schema": "s", "value": value, "uuid": U})
    }

    fn doc(id: &str, records: Vec<Value>) -> PlatformDoc {
        PlatformDoc {
            id: id.into(),
            local: true,
            manifest: json!({}),
            tokens: if records.is_empty() {
                vec![]
            } else {
                vec![Records {
                    file: "a.tokens.json".into(),
                    records,
                }]
            },
            relationships: vec![],
            ships: None,
        }
    }

    fn input(src: Vec<Value>, dst: Vec<Value>) -> PlatformMoveInput {
        PlatformMoveInput {
            kind: Kind::Token,
            from: "ios".into(),
            to: "web".into(),
            uuid: U.into(),
            proposal: "docs/proposals/1.md".into(),
            version: "1.0.0".into(),
            date: None,
            foundation_tokens: vec![],
            foundation_relationships: vec![],
            components: HashSet::new(),
            target_holds_ref: None,
            platforms: vec![doc("ios", src), doc("web", dst)],
        }
    }

    #[test]
    fn the_add_comes_before_the_removal_and_the_uuid_is_copied() {
        let plan = plan_platform_move(&input(vec![tok("1")], vec![])).unwrap();
        let Edit::AddPlatformRecord {
            platform, record, ..
        } = &plan.edits[0]
        else {
            panic!("{:?}", plan.edits)
        };
        assert_eq!(platform, "web");
        assert_eq!(record["uuid"], U);
        assert_eq!(record["lifecycle"]["moves"][0]["direction"], "move");
        assert!(
            matches!(&plan.edits[1], Edit::RemovePlatformRecord { platform, .. } if platform == "ios")
        );
        assert_eq!(plan.edits.len(), 2);
    }

    #[test]
    fn same_platform_and_missing_proposal_are_refused() {
        let mut i = input(vec![tok("1")], vec![]);
        i.to = "ios".into();
        assert!(plan_platform_move(&i).unwrap_err().contains("both ends"));
        let mut i = input(vec![tok("1")], vec![]);
        i.proposal = " ".into();
        assert!(plan_platform_move(&i).unwrap_err().contains("proposal"));
    }

    #[test]
    fn a_target_copy_is_info_when_equal_or_interrupted_and_blocking_when_different() {
        let plan = plan_platform_move(&input(vec![tok("1")], vec![tok("1")])).unwrap();
        assert!(!plan.report.blocking());
        assert_eq!(plan.edits.len(), 1, "only the removal");
        let mut done = tok("1");
        done["lifecycle"] = json!({"moves": [{
            "direction": "move", "from": {"platform": "ios"}, "to": {"platform": "web"},
            "version": "1.0.0", "proposal": "docs/proposals/1.md"
        }]});
        let plan = plan_platform_move(&input(vec![tok("1")], vec![done])).unwrap();
        assert!(!plan.report.blocking());
        let plan = plan_platform_move(&input(vec![tok("1")], vec![tok("2")])).unwrap();
        assert!(plan.report.blocking());
    }

    #[test]
    fn records_of_the_source_that_point_at_the_record_block_the_move() {
        // A token alias, a relationship and an `overrides` entry each count.
        let alias = json!({"name": {"property": "y"}, "$schema": "s", "$ref": U,
            "uuid": "33333333-3333-4333-8333-333333333333"});
        let plan = plan_platform_move(&input(vec![tok("1"), alias], vec![])).unwrap();
        assert!(plan.report.blocking());
        assert!(plan.report.dangling[0].message.contains("1 other record"));

        let mut i = input(vec![tok("1")], vec![]);
        i.platforms[0].relationships = vec![Records {
            file: "r.json".into(),
            records: vec![json!({"scope": {"component": "button"}, "$ref": U,
                "uuid": "44444444-4444-4444-8444-444444444444"})],
        }];
        assert!(plan_platform_move(&i).unwrap().report.blocking());

        let mut i = input(vec![tok("1")], vec![]);
        i.platforms[0].manifest = json!({"overrides": [{"target": "x", "$ref": U}]});
        assert!(plan_platform_move(&i).unwrap().report.blocking());

        assert!(!plan_platform_move(&input(vec![tok("1")], vec![]))
            .unwrap()
            .report
            .blocking());
    }

    #[test]
    fn a_relationship_scoped_to_a_component_the_target_cannot_see_blocks() {
        let rel = json!({"scope": {"component": "button"}, "$ref": "t", "uuid": U});
        let mut i = input(vec![], vec![]);
        i.kind = Kind::Relationship;
        i.platforms[0].relationships = vec![Records {
            file: "r.json".into(),
            records: vec![rel],
        }];
        let plan = plan_platform_move(&i).unwrap();
        assert!(plan.report.blocking());
        assert!(plan.report.dangling[0]
            .message
            .contains("scope.component `button`"));
        i.components.insert("button".into());
        assert!(!plan_platform_move(&i).unwrap().report.blocking());
    }

    #[test]
    fn a_target_copy_with_an_older_run_of_this_move_is_still_the_same_record() {
        let entry = |from: &str, to: &str, direction: &str, proposal: &str| {
            json!({"direction": direction, "from": {"platform": from},
                "to": {"platform": to}, "version": "0.1.0", "proposal": proposal,
                "date": "2020-01-01"})
        };
        let mut done = tok("1");
        done["lifecycle"] =
            json!({"moves": [entry("ios", "web", "move", "docs/proposals/old.md")]});
        let plan = plan_platform_move(&input(vec![tok("1")], vec![done])).unwrap();
        assert!(!plan.report.blocking());
        assert_eq!(plan.edits.len(), 1, "only the removal");
        // Another platform's move, or a different history, is a different record.
        let mut other = tok("1");
        other["lifecycle"] = json!({"moves": [entry("android", "web", "move", "p")]});
        assert!(plan_platform_move(&input(vec![tok("1")], vec![other]))
            .unwrap()
            .report
            .blocking());
        let mut promoted = tok("1");
        promoted["lifecycle"] = json!({"moves": [entry("ios", "web", "demote", "p")]});
        assert!(plan_platform_move(&input(vec![tok("1")], vec![promoted]))
            .unwrap()
            .report
            .blocking());
    }

    #[test]
    fn a_foundation_owned_uuid_and_a_finished_move_are_refused() {
        let mut i = input(vec![tok("1")], vec![]);
        i.foundation_tokens = vec![Records {
            file: "f.tokens.json".into(),
            records: vec![tok("1")],
        }];
        assert!(plan_platform_move(&i).unwrap_err().contains("foundation"));
        let e = plan_platform_move(&input(vec![], vec![tok("1")])).unwrap_err();
        assert!(e.contains("the move is done"), "{e}");
    }
}
