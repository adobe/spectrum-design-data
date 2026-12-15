// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Optional `uuid` identity on name-keyed records (mode sets, modes, fields).
//!
//! `ModeSetRecord` and `FieldRecord` are msgpack-cached, so a uuid is not a field on them.
//! The loader records each uuid in an [`IdentitySide`] map on the graph instead, and the
//! cache stores that map in its own table. Components keep their uuid in `raw`.
//!
//! A mode-set `modes` item is a string (legacy) or an object `{ "name", "uuid", .. }`.
//! [`mode_item_name`] turns either into the mode name every consumer reads.

use std::collections::BTreeMap;

use serde_json::Value;

/// The mode name of one `modes` item: the string itself, or an object's `name`.
pub fn mode_item_name(item: &Value) -> Option<&str> {
    match item {
        Value::String(s) => Some(s.as_str()),
        Value::Object(o) => o.get("name").and_then(Value::as_str),
        _ => None,
    }
}

/// The uuid of one `modes` item (object form only).
pub fn mode_item_uuid(item: &Value) -> Option<&str> {
    item.as_object()?.get("uuid")?.as_str()
}

/// Mode names of a `modes` array, in order. An item that is neither a string nor an object
/// with a string `name` is an error naming its position, never a silent skip: dropping it
/// would hide a mode (a loader can run without Layer 1 schema validation).
pub fn mode_names(modes: &[Value]) -> Result<Vec<String>, String> {
    modes
        .iter()
        .enumerate()
        .map(|(i, m)| {
            mode_item_name(m).map(str::to_string).ok_or_else(|| {
                format!("modes[{i}] must be a string or an object with a string name, got: {m}")
            })
        })
        .collect()
}

/// Build a `modes` array for `names`, keeping each mode's original item (object form, uuid
/// and any other keys) when `original` has one of that name. A mode with no original item
/// is written as a plain string, or as `{ name, uuid }` when `known` holds a uuid for it.
/// Writers use this so a rewrite never reduces an object-form mode to a string.
pub fn rebuild_modes(
    original: &[Value],
    names: &[String],
    known: Option<&ModeSetIdentity>,
) -> Value {
    Value::Array(
        names
            .iter()
            .map(|n| {
                if let Some(item) = original.iter().find(|m| mode_item_name(m) == Some(n)) {
                    return item.clone();
                }
                match known.and_then(|k| k.modes.get(n)) {
                    Some(u) => serde_json::json!({ "name": n, "uuid": u }),
                    None => Value::String(n.clone()),
                }
            })
            .collect(),
    )
}

/// Uuids recorded for one mode set.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct ModeSetIdentity {
    /// The mode set's own `uuid`.
    pub uuid: Option<String>,
    /// Mode name to `uuid`, for modes written in object form with a uuid.
    pub modes: BTreeMap<String, String>,
}

/// Side map of uuids for records cached without a uuid field.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct IdentitySide {
    /// Mode set name to its identity.
    pub mode_sets: BTreeMap<String, ModeSetIdentity>,
    /// Field name to `uuid`.
    pub fields: BTreeMap<String, String>,
}

impl IdentitySide {
    pub fn is_empty(&self) -> bool {
        self.mode_sets.is_empty() && self.fields.is_empty()
    }

    /// Record the identity found on a mode-set document (a file, a manifest entry or a
    /// dataset entry). Records nothing when the document carries no uuid.
    pub fn record_mode_set(&mut self, doc: &serde_json::Map<String, Value>) {
        let Some(name) = doc.get("name").and_then(Value::as_str) else {
            return;
        };
        self.mode_sets.remove(name);
        let mut id = ModeSetIdentity {
            uuid: doc.get("uuid").and_then(Value::as_str).map(str::to_string),
            modes: BTreeMap::new(),
        };
        if let Some(items) = doc.get("modes").and_then(Value::as_array) {
            for item in items {
                if let (Some(n), Some(u)) = (mode_item_name(item), mode_item_uuid(item)) {
                    id.modes.insert(n.to_string(), u.to_string());
                }
            }
        }
        if id.uuid.is_some() || !id.modes.is_empty() {
            self.mode_sets.insert(name.to_string(), id);
        }
    }

    /// Record the `uuid` of a field declaration document.
    pub fn record_field(&mut self, doc: &serde_json::Map<String, Value>) {
        let Some(name) = doc.get("name").and_then(Value::as_str) else {
            return;
        };
        match doc.get("uuid").and_then(Value::as_str) {
            Some(uuid) => self.fields.insert(name.to_string(), uuid.to_string()),
            None => self.fields.remove(name),
        };
    }

    /// Forget the uuid of one removed mode, so a mode added later under the same name does
    /// not inherit it.
    pub fn forget_mode(&mut self, mode_set: &str, mode: &str) {
        if let Some(id) = self.mode_sets.get_mut(mode_set) {
            id.modes.remove(mode);
        }
    }

    /// Forget everything recorded for a removed mode set.
    pub fn forget_mode_set(&mut self, mode_set: &str) {
        self.mode_sets.remove(mode_set);
    }

    /// The name of the mode set holding `uuid`.
    pub fn mode_set_name_by_uuid(&self, uuid: &str) -> Option<&str> {
        self.mode_sets
            .iter()
            .find(|(_, id)| id.uuid.as_deref() == Some(uuid))
            .map(|(n, _)| n.as_str())
    }

    /// Move everything recorded under each mode set in `renames` (`old -> new`) to its new name.
    /// Two-phase (remove every old key, then insert every new one), so a swap or a chain of
    /// renames keeps each set's uuid and mode uuids under its own new name.
    pub fn rename_mode_sets(&mut self, renames: &std::collections::HashMap<String, String>) {
        let moved: Vec<(String, ModeSetIdentity)> = renames
            .iter()
            .filter_map(|(old, new)| self.mode_sets.remove(old).map(|id| (new.clone(), id)))
            .collect();
        self.mode_sets.extend(moved);
    }

    pub fn mode_set_uuid(&self, mode_set: &str) -> Option<&str> {
        self.mode_sets.get(mode_set)?.uuid.as_deref()
    }

    pub fn mode_uuid(&self, mode_set: &str, mode: &str) -> Option<&str> {
        self.mode_sets
            .get(mode_set)?
            .modes
            .get(mode)
            .map(String::as_str)
    }

    pub fn field_uuid(&self, field: &str) -> Option<&str> {
        self.fields.get(field).map(String::as_str)
    }

    /// Fold `other` in; its entries replace same-named ones here.
    pub fn merge(&mut self, other: IdentitySide) {
        self.mode_sets.extend(other.mode_sets);
        self.fields.extend(other.fields);
    }
}
