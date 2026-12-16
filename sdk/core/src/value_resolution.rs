// Copyright 2026 Adobe. All rights reserved.
use crate::cascade::{self, ResolutionContext};
use crate::graph::{ModeSetRecord, TokenGraph, TokenRecord};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

#[derive(Deserialize)]
pub struct Record {
    pub id: String,
    pub source: String,
    pub raw: Value,
}

#[derive(Deserialize)]
pub struct Query {
    pub id: String,
    pub context: HashMap<String, String>,
    #[serde(default, rename = "selectConcept")]
    pub select_concept: bool,
}

#[derive(Deserialize)]
pub struct Request {
    pub records: Vec<Record>,
    pub queries: Vec<Query>,
    #[serde(default, rename = "modeSets")]
    pub mode_sets: Vec<ModeDeclaration>,
}

#[derive(Deserialize)]
pub struct ModeDeclaration {
    pub name: String,
    #[serde(deserialize_with = "mode_list")]
    pub modes: Vec<String>,
    pub default: String,
}

/// Accepts modes as strings or `{ name, uuid }` objects, like dataset mode sets.
fn mode_list<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Vec<String>, D::Error> {
    let items = Vec::<Value>::deserialize(deserializer)?;
    crate::identity::mode_names(&items).map_err(serde::de::Error::custom)
}

/// A record matches a context the same way the cascade matches it.
fn fits(raw: &Value, ctx: &ResolutionContext) -> bool {
    raw.get("name")
        .and_then(Value::as_object)
        .is_none_or(|name| cascade::matches_context(name, ctx))
}

/// When mode sets are declared, every context axis and mode must be declared too.
fn undeclared_context(
    mode_sets: &[ModeSetRecord],
    context: &HashMap<String, String>,
) -> Option<&'static str> {
    if mode_sets.is_empty() {
        return None;
    }
    let mut axes: Vec<_> = context.iter().collect();
    axes.sort();
    for (axis, mode) in axes {
        match mode_sets.iter().find(|set| &set.name == axis) {
            None => return Some("Context names a mode axis that is not declared."),
            Some(set) if !set.modes.contains(mode) => {
                return Some("Context names a mode that its mode set does not declare.")
            }
            Some(_) => {}
        }
    }
    None
}

fn ambiguous(group: &TokenGraph, chosen: &Value, ctx: &ResolutionContext) -> bool {
    let score = |raw: &Value| {
        raw.get("name")
            .and_then(Value::as_object)
            .map(|name| cascade::specificity(name, &group.mode_sets))
            .unwrap_or(0)
    };
    group
        .tokens
        .values()
        .filter(|candidate| fits(&candidate.raw, ctx) && score(&candidate.raw) == score(chosen))
        .count()
        > 1
}

fn missing_axis(group: &TokenGraph, context: &HashMap<String, String>) -> bool {
    group.mode_sets.iter().any(|axis| {
        !context.contains_key(&axis.name)
            && group.tokens.values().any(|token| {
                token
                    .raw
                    .get("name")
                    .and_then(|name| name.get(&axis.name))
                    .is_some()
            })
    })
}

pub struct ValueResolver {
    graph: TokenGraph,
    identities: HashMap<String, usize>,
    duplicate_ids: HashSet<String>,
    concepts: HashMap<String, TokenGraph>,
}

impl ValueResolver {
    pub fn new(records: Vec<Record>, mode_sets: Vec<ModeDeclaration>) -> Self {
        let mut identities = HashMap::<String, usize>::new();
        let mut ids = HashSet::new();
        let mut duplicate_ids = HashSet::new();
        for record in &records {
            if let Some(id) = record.raw.get("uuid").and_then(Value::as_str) {
                *identities.entry(id.to_owned()).or_default() += 1;
            }
            if !ids.insert(record.id.clone()) {
                duplicate_ids.insert(record.id.clone());
            }
        }
        let mut graph = TokenGraph::from_pairs(
            records
                .into_iter()
                .map(|record| (record.id, PathBuf::from(record.source), record.raw))
                .collect(),
        );
        graph.mode_sets = mode_sets
            .into_iter()
            .map(|mode| ModeSetRecord {
                file: PathBuf::from("comparison-mode-sets"),
                name: mode.name,
                modes: mode.modes,
                default_mode: mode.default,
            })
            .collect();
        let mut siblings = HashMap::<String, Vec<TokenRecord>>::new();
        for token in graph.tokens.values() {
            if let Some(concept) = token.raw.get("conceptId").and_then(Value::as_str) {
                siblings
                    .entry(concept.to_owned())
                    .or_default()
                    .push(token.clone());
            }
        }
        let concepts: HashMap<String, TokenGraph> = siblings
            .into_iter()
            .map(|(concept, tokens)| {
                let mut group = TokenGraph::from_records(tokens);
                group.mode_sets = graph.mode_sets.clone();
                (concept, group)
            })
            .collect();
        Self {
            graph,
            identities,
            duplicate_ids,
            concepts,
        }
    }

    pub fn resolve(&self, queries: Vec<Query>) -> Vec<Value> {
        let Self {
            graph,
            identities,
            duplicate_ids,
            concepts,
        } = self;
        queries
        .into_iter()
        .map(|query| {
            let mut chain = Vec::<String>::new();
            let mut seen = HashSet::new();
            let mut issue = undeclared_context(&graph.mode_sets, &query.context);
            let mut value = None;
            let initial = graph.tokens.get(&query.id);
            let mut ctx = ResolutionContext::new();
            for (axis, mode) in &query.context { ctx = ctx.with(axis.clone(), mode.clone()); }
            let mut current = initial.and_then(|token| {
                if !query.select_concept { return Some(token); }
                token.raw.get("conceptId").and_then(Value::as_str)
                    .and_then(|concept| concepts.get(concept))
                    .and_then(|group| cascade::resolve(group, &ctx))
                    .or(Some(token))
            });
            if query.select_concept && issue.is_none() {
                if let Some(chosen) = current {
                    if let Some(concept) = chosen.raw.get("conceptId").and_then(Value::as_str) {
                        if concepts.get(concept).is_some_and(|group| missing_axis(group, &query.context)) {
                            issue = Some("Context is missing a required mode axis.");
                        } else if concepts.get(concept).is_some_and(|group| ambiguous(group, &chosen.raw, &ctx)) {
                            issue = Some("Token concept has ambiguous context siblings.");
                        }
                    }
                }
            }
            // A selection made under an issue may be arbitrary, so it is not reported.
            let selected = current.filter(|_| issue.is_none());
            let selected_id = selected.map(|token| token.name.clone());
            let label = selected
                .and_then(|token| token.raw.get("name"))
                .and_then(crate::naming::extract_legacy_key);
            loop {
                if issue.is_some() { break; }
                let Some(token) = current else {
                    issue = Some("Reference target is unavailable.");
                    break;
                };
                if !seen.insert(token.name.clone()) {
                    issue = Some("Alias chain contains a cycle.");
                    break;
                }
                chain.push(token.name.clone());
                if duplicate_ids.contains(&token.name) {
                    issue = Some("Token id is duplicated.");
                    break;
                }
                if token.uuid.as_ref().is_some_and(|id| identities.get(id) != Some(&1)) {
                    issue = Some("Token UUID is duplicated.");
                    break;
                }
                if !fits(&token.raw, &ctx) {
                    issue = Some("Resolved token does not support the requested context.");
                    break;
                }
                if let Some(target) = token.alias_target.as_deref() {
                    current = if let Some(group) = concepts.get(target) {
                        cascade::resolve(group, &ctx)
                    } else {
                        graph.resolve_alias_key(target)
                    };
                    if let Some(chosen) = current {
                        if concepts.get(target).is_some_and(|group| missing_axis(group, &query.context)) {
                            issue = Some("Context is missing a required mode axis.");
                            break;
                        } else if concepts.get(target).is_some_and(|group| ambiguous(group, &chosen.raw, &ctx)) {
                            issue = Some("Alias concept has ambiguous context siblings.");
                            break;
                        }

                    }
                } else {
                    value = token.raw.get("value").filter(|value| !value.is_null()).cloned();
                    if value.is_none() {
                        issue = Some("Resolved token has no concrete value.");
                    }
                    break;
                }
            }
            json!({ "id": query.id, "selectedId": selected_id, "label": label, "context": query.context, "value": value, "chain": chain, "issue": issue })
        })
        .collect()
    }
}

pub fn evaluate(request: Request) -> Vec<Value> {
    ValueResolver::new(request.records, request.mode_sets).resolve(request.queries)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_incompatible_siblings_before_ranking_and_requires_complete_context() {
        let result = evaluate(serde_json::from_value(json!({
            "modeSets": [
                {"name":"colorScheme","modes":["light","dark"],"default":"light"},
                {"name":"contrast","modes":["regular","high"],"default":"regular"}
            ],
            "records": [
                {"id":"base","source":"test","raw":{"uuid":"base","conceptId":"c","name":{"property":"color"},"value":"base"}},
                {"id":"high","source":"test","raw":{"uuid":"high","conceptId":"c","name":{"property":"color","contrast":"high"},"value":"high"}},
                {"id":"dark","source":"test","raw":{"uuid":"dark","conceptId":"c","name":{"property":"color","colorScheme":"dark"},"value":"dark"}},
                {"id":"dark-high","source":"test","raw":{"uuid":"dark-high","conceptId":"c","name":{"property":"color","colorScheme":"dark","contrast":"high"},"value":"dark-high"}}
            ],
            "queries": [
                {"id":"base","selectConcept":true,"context":{"colorScheme":"light","contrast":"regular"}},
                {"id":"base","selectConcept":true,"context":{"colorScheme":"dark","contrast":"regular"}},
                {"id":"base","selectConcept":true,"context":{"colorScheme":"dark","contrast":"high"}},
                {"id":"base","selectConcept":true,"context":{}}
            ]
        })).unwrap());
        assert_eq!(result[0]["value"], "base");
        assert_eq!(result[1]["value"], "dark");
        assert_eq!(result[2]["value"], "dark-high");
        assert!(result[3]["value"].is_null());
        assert!(result[3]["issue"].is_string());
    }

    #[test]
    fn follows_concepts_in_context_and_reports_cycles_and_duplicates() {
        let result = evaluate(serde_json::from_value(json!({
            "records": [
                {"id":"alias","source":"test","raw":{"uuid":"a","name":{"property":"color"},"$ref":"concept"}},
                {"id":"light","source":"test","raw":{"uuid":"l","conceptId":"concept","name":{"colorScheme":"light"},"value":"white"}},
                {"id":"dark","source":"test","raw":{"uuid":"d","conceptId":"concept","name":{"colorScheme":"dark"},"value":"black"}},
                {"id":"cycle","source":"test","raw":{"uuid":"c","$ref":"c"}},
                {"id":"dup1","source":"test","raw":{"uuid":"duplicate","value":1}},
                {"id":"dup2","source":"test","raw":{"uuid":"duplicate","value":2}},
                {"id":"missing","source":"test","raw":{"uuid":"m","$ref":"absent"}}
            ],
            "queries": [
                {"id":"alias","context":{"colorScheme":"dark"}},
                {"id":"alias","context":{"colorScheme":"light"}},
                {"id":"dark","context":{"colorScheme":"light"},"selectConcept":true},
                {"id":"cycle","context":{}},
                {"id":"dup1","context":{}},
                {"id":"missing","context":{}},
                {"id":"dark","context":{"colorScheme":"light"}},
                {"id":"alias","context":{}}
            ]
        })).unwrap());
        assert_eq!(result[0]["value"], "black");
        assert_eq!(result[1]["value"], "white");
        assert_eq!(result[2]["value"], "white");
        assert_eq!(result[2]["selectedId"], "light");
        assert_eq!(result[0]["chain"], json!(["alias", "dark"]));
        for row in &result[3..] {
            assert!(row["value"].is_null());
            assert!(row["issue"].is_string());
        }
    }

    #[test]
    fn accepts_object_form_modes_and_rejects_nameless_modes() {
        let request: Request = serde_json::from_value(json!({
            "modeSets": [{"name":"colorScheme","modes":["light",{"name":"dark","uuid":"u"}],"default":"light"}],
            "records": [
                {"id":"light","source":"test","raw":{"uuid":"l","conceptId":"c","name":{"property":"color"},"value":"white"}},
                {"id":"dark","source":"test","raw":{"uuid":"d","conceptId":"c","name":{"property":"color","colorScheme":"dark"},"value":"black"}}
            ],
            "queries": [{"id":"light","selectConcept":true,"context":{"colorScheme":"dark"}}]
        }))
        .unwrap();
        assert_eq!(evaluate(request)[0]["value"], "black");
        let nameless = serde_json::from_value::<Request>(json!({
            "modeSets": [{"name":"colorScheme","modes":[{"uuid":"u"}],"default":"light"}],
            "records": [], "queries": []
        }));
        assert!(nameless.is_err());
    }

    fn color_scheme() -> Value {
        json!([{"name":"colorScheme","modes":["light","dark"],"default":"light"}])
    }

    #[test]
    fn tied_siblings_report_no_selection_on_every_run() {
        let records: Vec<Value> = ["a","b","c","d"].iter().map(|id| json!({"id":id,"source":"test","raw":{"uuid":id,"conceptId":"c","name":{"property":"color"},"value":id}})).collect();
        let request = || -> Request {
            serde_json::from_value(json!({
                "modeSets": color_scheme(),
                "records": records,
                "queries": [{"id":"a","selectConcept":true,"context":{"colorScheme":"light"}}]
            }))
            .unwrap()
        };
        for _ in 0..16 {
            let row = &evaluate(request())[0];
            assert!(row["selectedId"].is_null());
            assert!(row["label"].is_null());
            assert!(row["value"].is_null());
            assert_eq!(
                row["issue"],
                "Token concept has ambiguous context siblings."
            );
        }
    }

    #[test]
    fn reports_selection_and_label_when_unambiguous() {
        let row = &evaluate(serde_json::from_value(json!({
            "modeSets": color_scheme(),
            "records": [
                {"id":"light","source":"test","raw":{"uuid":"l","conceptId":"c","name":{"property":"color","legacyKey":"light-label"},"value":"white"}},
                {"id":"dark","source":"test","raw":{"uuid":"d","conceptId":"c","name":{"property":"color","colorScheme":"dark","legacyKey":"dark-label"},"value":"black"}}
            ],
            "queries": [{"id":"light","selectConcept":true,"context":{"colorScheme":"dark"}}]
        })).unwrap())[0];
        assert_eq!(row["selectedId"], "dark");
        assert_eq!(row["label"], "dark-label");
        assert!(row["issue"].is_null());
    }

    #[test]
    fn reports_undeclared_axes_and_modes_when_mode_sets_are_declared() {
        let rows = evaluate(serde_json::from_value(json!({
            "modeSets": color_scheme(),
            "records": [{"id":"t","source":"test","raw":{"uuid":"t","name":{"property":"color"},"value":1}}],
            "queries": [
                {"id":"t","context":{"colorScheme":"bogus"}},
                {"id":"t","context":{"colorScheme":"light","density":"compact"}},
                {"id":"t","context":{"colorScheme":"dark"}}
            ]
        })).unwrap());
        assert_eq!(
            rows[0]["issue"],
            "Context names a mode that its mode set does not declare."
        );
        assert_eq!(
            rows[1]["issue"],
            "Context names a mode axis that is not declared."
        );
        assert!(rows[0]["value"].is_null() && rows[1]["value"].is_null());
        assert_eq!(rows[2]["value"], 1);
    }

    #[test]
    fn reports_duplicate_ids_and_null_values() {
        let rows = evaluate(
            serde_json::from_value(json!({
                "records": [
                    {"id":"same","source":"test","raw":{"uuid":"s1","value":1}},
                    {"id":"same","source":"test","raw":{"uuid":"s2","value":2}},
                    {"id":"empty","source":"test","raw":{"uuid":"e","value":null}}
                ],
                "queries": [{"id":"same","context":{}}, {"id":"empty","context":{}}]
            }))
            .unwrap(),
        );
        assert_eq!(rows[0]["issue"], "Token id is duplicated.");
        assert!(rows[0]["value"].is_null());
        assert_eq!(rows[1]["issue"], "Resolved token has no concrete value.");
    }

    #[test]
    fn alias_to_concept_needs_every_axis_and_matches_like_the_cascade() {
        let rows = evaluate(serde_json::from_value(json!({
            "modeSets": color_scheme(),
            "records": [
                {"id":"alias","source":"test","raw":{"uuid":"a","$ref":"c"}},
                {"id":"light","source":"test","raw":{"uuid":"l","conceptId":"c","name":{"property":"color"},"value":"white"}},
                {"id":"dark","source":"test","raw":{"uuid":"d","conceptId":"c","name":{"property":"color","colorScheme":"dark"},"value":"black"}},
                {"id":"any","source":"test","raw":{"uuid":"y","name":{"property":"color","colorScheme":["light","dark"]},"value":"any"}}
            ],
            "queries": [
                {"id":"alias","context":{}},
                {"id":"alias","context":{"colorScheme":"dark"}},
                {"id":"any","context":{"colorScheme":"dark"}}
            ]
        })).unwrap());
        assert_eq!(rows[0]["issue"], "Context is missing a required mode axis.");
        assert_eq!(rows[1]["value"], "black");
        // A non-string axis value is a wildcard, as in `cascade::matches_context`.
        assert_eq!(rows[2]["value"], "any");
    }
}
