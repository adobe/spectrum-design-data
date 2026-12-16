// Copyright 2026 Adobe. All rights reserved.

use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;

use design_data_core::graph::{
    unsupported_scope_shape, BehaviorPatternRecord, BehaviorRecord, ComponentRecord, IconSetRecord,
    Layer, ModeSetRecord, RelationshipRecord, TokenGraph, VisualRecord,
};
use design_data_core::registry::{FieldCatalog, RegistryData};
use serde::Deserialize;
use serde_json::Value;
use tsify_next::Tsify;

/// Canonical-shaped, caller-owned inputs for an independent rendering dataset.
#[derive(Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
#[tsify(from_wasm_abi, hashmap_as_object)]
pub struct DatasetSourceInput {
    #[tsify(type = "Record<string, unknown>[]")]
    tokens: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    mode_sets: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    components: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    relationships: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    visuals: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    icons: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    behaviors: Vec<Value>,
    #[serde(default)]
    #[tsify(type = "Record<string, unknown>[]")]
    behavior_patterns: Vec<Value>,
    /// Field declarations (the shape of `packages/design-data/fields/*.json`). When present the
    /// list is the whole field catalog: it replaces the embedded one, and `[]` means no fields.
    /// When omitted the embedded catalog is kept.
    #[serde(default)]
    #[tsify(optional, type = "Record<string, unknown>[]")]
    fields: Option<Value>,
    /// Registry documents (`{ values: [{ id, ... }] }`, the shape of
    /// `packages/design-data/registry/*.json`) keyed by registry file stem, for example
    /// `states`. Each one replaces the embedded registry of that name whole; registries not
    /// named keep the embedded copy.
    #[serde(default)]
    #[tsify(
        optional,
        type = "Record<string, { values: Record<string, unknown>[] }>"
    )]
    registries: Option<Value>,
}

fn string_field(raw: &Value, key: &str, location: &str) -> Result<String, String> {
    raw.get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .map(String::from)
        .ok_or_else(|| format!("{location}.{key}: expected a nonempty string"))
}

fn catalog<T>(
    entries: Vec<Value>,
    collection: &str,
    key: &str,
    make: impl Fn(String, PathBuf, Value) -> Result<T, String>,
) -> Result<Vec<T>, String> {
    let mut identities = HashSet::new();
    entries
        .into_iter()
        .enumerate()
        .map(|(index, raw)| {
            let location = format!("{collection}[{index}]");
            let identity = string_field(&raw, key, &location)?;
            if !identities.insert(identity.clone()) {
                return Err(format!("{location}.{key}: duplicate identity '{identity}'"));
            }
            make(
                identity,
                PathBuf::from(format!("input/{collection}.json")),
                raw,
            )
            .map_err(|why| format!("{location}: {why}"))
        })
        .collect()
}

impl DatasetSourceInput {
    pub(crate) fn into_graph(self) -> Result<TokenGraph, String> {
        let mut token_ids = HashSet::new();
        let mut tokens = Vec::with_capacity(self.tokens.len());
        for (index, raw) in self.tokens.into_iter().enumerate() {
            let location = format!("tokens[{index}]");
            if !raw.is_object() {
                return Err(format!("{location}: expected a token object"));
            }
            let id = if raw.get("uuid").is_some() {
                string_field(&raw, "uuid", &location)?
            } else {
                format!("token-{index}")
            };
            if !token_ids.insert(id.clone()) {
                return Err(format!("{location}: duplicate token identity '{id}'"));
            }
            tokens.push((id, PathBuf::from("input/tokens.json"), raw));
        }

        let field_docs = match self.fields {
            None | Some(Value::Null) => None,
            Some(Value::Array(docs)) => Some(docs),
            Some(_) => return Err("fields: expected an array of field records".to_string()),
        };
        let registry_docs: Option<BTreeMap<String, Value>> = match self.registries {
            None | Some(Value::Null) => None,
            Some(Value::Object(docs)) => Some(docs.into_iter().collect()),
            Some(_) => {
                return Err("registries: expected an object keyed by registry name".to_string())
            }
        };
        let field_catalog = field_docs
            .as_deref()
            .map(FieldCatalog::from_records)
            .transpose()?;
        let mode_set_docs = self.mode_sets.clone();
        let mode_sets = catalog(self.mode_sets, "modeSets", "name", |name, file, raw| {
            let items = raw
                .get("modes")
                .and_then(Value::as_array)
                .ok_or_else(|| "modes: expected an array of mode names".to_string())?;
            let modes = design_data_core::identity::mode_names(items)
                .map_err(|why| format!("modes: {why}"))?;
            let mut names = HashSet::new();
            if modes.is_empty()
                || modes
                    .iter()
                    .any(|mode| mode.trim().is_empty() || !names.insert(mode))
            {
                return Err("modes: expected distinct nonempty mode names".to_string());
            }
            let default_mode = string_field(&raw, "default", "modeSet")?;
            if !modes.contains(&default_mode) {
                return Err(format!("default: '{default_mode}' is not a declared mode"));
            }
            Ok(ModeSetRecord {
                file,
                name,
                modes,
                default_mode,
            })
        })?;
        let components = catalog(self.components, "components", "name", |name, file, raw| {
            Ok(ComponentRecord {
                name,
                file,
                raw,
                layer: Layer::Foundation,
            })
        })?;
        let mut relationship_ids = HashSet::new();
        let relationships = self
            .relationships
            .into_iter()
            .enumerate()
            .map(|(index, raw)| {
                let location = format!("relationships[{index}]");
                if !raw.get("scope").is_some_and(Value::is_object) {
                    return Err(format!("{location}.scope: expected an object"));
                }
                if let Some(why) = unsupported_scope_shape(&raw) {
                    return Err(format!("{location}: {why}"));
                }
                let uuid = raw
                    .get("uuid")
                    .map(|_| string_field(&raw, "uuid", &location))
                    .transpose()?;
                if let Some(id) = &uuid {
                    if !relationship_ids.insert(id.clone()) {
                        return Err(format!("{location}.uuid: duplicate identity '{id}'"));
                    }
                }
                Ok(RelationshipRecord {
                    file: PathBuf::from("input/relationships.json"),
                    index,
                    uuid,
                    raw,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let visuals = catalog(
            self.visuals,
            "visuals",
            "component",
            |component, file, raw| {
                Ok(VisualRecord {
                    component,
                    file,
                    raw,
                    layer: Layer::Foundation,
                })
            },
        )?;
        let icons = catalog(self.icons, "icons", "set", |set, file, raw| {
            Ok(IconSetRecord { set, file, raw })
        })?;
        let behaviors = catalog(
            self.behaviors,
            "behaviors",
            "component",
            |component, file, raw| {
                Ok(BehaviorRecord {
                    component,
                    file,
                    raw,
                })
            },
        )?;
        let patterns = catalog(
            self.behavior_patterns,
            "behaviorPatterns",
            "pattern",
            |pattern, file, raw| Ok(BehaviorPatternRecord { pattern, file, raw }),
        )?;

        let mut identity = design_data_core::identity::IdentitySide::default();
        for doc in mode_set_docs.iter().filter_map(Value::as_object) {
            identity.record_mode_set(doc);
        }
        if let Some(docs) = &field_docs {
            for doc in docs.iter().filter_map(Value::as_object) {
                identity.record_field(doc);
            }
        }
        let registry = match (registry_docs, field_catalog) {
            (None, None) => None,
            (registries, fields) => {
                let base = match registries {
                    Some(documents) => RegistryData::from_documents(&documents)?,
                    None => RegistryData::embedded().clone(),
                };
                Some(match fields {
                    Some(fields) => base.with_fields(fields),
                    None => base,
                })
            }
        };

        let mut graph = TokenGraph::from_pairs(tokens)
            .with_mode_sets(mode_sets)
            .with_components(components)
            .with_relationships(relationships)
            .with_visuals(visuals)
            .with_icons(icons)
            .with_behaviors(behaviors)
            .with_behavior_patterns(patterns);
        graph.identity.merge(identity);
        if let Some(registry) = registry {
            graph.set_registry(std::sync::Arc::new(registry));
        }
        Ok(graph)
    }
}
