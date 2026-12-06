// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Mapping from a Figma file's mode names to design-data mode names, for files
//! whose modes are not named like the web file's (`Light`/`Dark`/`Wireframe`).

use std::collections::HashMap;

/// Figma mode name (case-insensitive) to a design-data mode name; modes the
/// map does not list keep their own name. Maps to
/// `None` for a mode the diff leaves out (for example iOS `dark elevated`).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ModeMap(HashMap<String, Option<String>>);

impl ModeMap {
    /// A preset by name: `web` (modes named as in the web file, no entries),
    /// `ios` or `android`. Mobile files keep light and dark; the high-contrast
    /// and elevated modes (and the iOS file's `iOS`/`Android` platform modes) are left out, and their single-mode collections
    /// (`Value`, `Mode 1`) are read as the mobile scale.
    pub fn preset(name: &str) -> Option<Self> {
        let mobile: &[(&str, Option<&str>)] = &[
            ("light", Some("light")),
            ("dark", Some("dark")),
            ("value", Some("mobile")),
            ("mode 1", Some("mobile")),
        ];
        let ios_only: &[(&str, Option<&str>)] = &[
            ("ios", None),
            ("android", None),
            ("dark elevated", None),
            ("ic - light", None),
            ("ic - dark", None),
            ("ic - dark elevated", None),
        ];
        let entries: Vec<_> = match name {
            "web" => vec![],
            "android" => mobile.to_vec(),
            "ios" => mobile.iter().chain(ios_only).copied().collect(),
            _ => return None,
        };
        Some(Self::from_entries(entries))
    }

    /// Parse a JSON object of `{ "figma mode": "design-data mode" | null }`.
    pub fn from_json(text: &str) -> Result<Self, String> {
        let raw: std::collections::BTreeMap<String, Option<String>> =
            serde_json::from_str(text).map_err(|e| e.to_string())?;
        let mut seen: HashMap<String, &str> = HashMap::new();
        for key in raw.keys() {
            if let Some(other) = seen.insert(key.to_lowercase(), key) {
                return Err(format!(
                    "keys `{other}` and `{key}` are the same mode (mode names are case-insensitive)"
                ));
            }
        }
        Ok(Self::from_entries(raw))
    }

    fn from_entries<K: AsRef<str>, V: AsRef<str>>(
        entries: impl IntoIterator<Item = (K, Option<V>)>,
    ) -> Self {
        Self(
            entries
                .into_iter()
                .map(|(k, v)| {
                    (
                        k.as_ref().to_lowercase(),
                        v.map(|v| v.as_ref().to_lowercase()),
                    )
                })
                .collect(),
        )
    }

    /// The design-data mode to compare `figma_mode` against, lowercased: the
    /// mapped name, the Figma name itself when the map does not list it, or
    /// `None` when the map excludes it.
    /// Whether the map names `figma_mode` itself (a mapping or an exclusion).
    pub fn lists(&self, figma_mode: &str) -> bool {
        self.0.contains_key(&figma_mode.to_lowercase())
    }

    /// Every design-data mode name the map points at, sorted and unique.
    pub fn targets(&self) -> Vec<&str> {
        let mut t: Vec<&str> = self.0.values().flatten().map(String::as_str).collect();
        t.sort_unstable();
        t.dedup();
        t
    }

    pub(super) fn resolve(&self, figma_mode: &str) -> Option<String> {
        let key = figma_mode.to_lowercase();
        match self.0.get(&key) {
            Some(mapped) => mapped.clone(),
            None => Some(key),
        }
    }
}
