// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Per-component ratchet baselines.
//!
//! Each component's baselines live in `tests/fixtures/components/<name>/baselines.json`, one
//! section per ratchet, so PRs for different components touch different files:
//!
//! ```json
//! { "contextSelector": 7, "lint": { "SPEC-067": 2 }, "samePinSet": 1, "status": 3 }
//! ```
//!
//! A ratchet reads its section from every component with [`read_section`] and, when its
//! update variable is set, rewrites only its own section with [`write_section`], leaving the
//! other sections alone. A file whose last section is removed is deleted.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde_json::Value;

/// Section names.
pub const STATUS: &str = "status";
pub const LINT: &str = "lint";
pub const SAME_PIN_SET: &str = "samePinSet";
pub const CONTEXT_SELECTOR: &str = "contextSelector";
pub const STRUCTURED_TIES: &str = "structuredTies";

/// Every section a `baselines.json` may hold. Any other name is an error, so a typo cannot
/// leave a baseline silently unread.
const SECTIONS: &[&str] = &[
    STATUS,
    LINT,
    SAME_PIN_SET,
    CONTEXT_SELECTOR,
    STRUCTURED_TIES,
];

pub fn components_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/components")
}

fn file(name: &str) -> PathBuf {
    components_dir().join(name).join("baselines.json")
}

/// A component name used as a directory: lowercase letters, digits and hyphens.
fn check_name(name: &str) {
    let ok = !name.is_empty()
        && !name.starts_with('-')
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    assert!(
        ok,
        "baseline key {name:?} is not a component name (lowercase letters, digits and hyphens): it cannot be a directory under tests/fixtures/components"
    );
}

fn read_file(name: &str) -> BTreeMap<String, Value> {
    let path = file(name);
    match std::fs::read_to_string(&path) {
        Ok(text) => parse_sections(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => BTreeMap::new(),
        Err(e) => panic!("read {}: {e}", path.display()),
    }
}

/// Parses a `baselines.json` and rejects section names outside [`SECTIONS`].
fn parse_sections(text: &str) -> Result<BTreeMap<String, Value>, String> {
    let sections: BTreeMap<String, Value> =
        serde_json::from_str(text).map_err(|e| format!("parse: {e}"))?;
    match sections.keys().find(|k| !SECTIONS.contains(&k.as_str())) {
        Some(unknown) => Err(format!(
            "unknown section {unknown:?} (known: {})",
            SECTIONS.join(", ")
        )),
        None => Ok(sections),
    }
}

/// Component directories that have a `baselines.json`.
fn names_with_baselines() -> BTreeSet<String> {
    let Ok(entries) = std::fs::read_dir(components_dir()) else {
        return BTreeSet::new();
    };
    entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().join("baselines.json").is_file())
        .filter_map(|e| e.file_name().to_str().map(String::from))
        .collect()
}

/// The section from every component that has it: component name -> value.
pub fn read_section(section: &str) -> BTreeMap<String, Value> {
    names_with_baselines()
        .into_iter()
        .filter_map(|name| {
            let value = read_file(&name).remove(section)?;
            Some((name, value))
        })
        .collect()
}

/// Rewrites one section for every component: components in `values` get it set, all others
/// lose it. Other sections are kept. Serialized under a lock file, because several ratchets
/// may update in the same run.
pub fn write_section(section: &str, values: &BTreeMap<String, Value>) {
    for name in values.keys() {
        check_name(name);
    }
    let _lock = Lock::acquire();
    let names: BTreeSet<String> = names_with_baselines()
        .into_iter()
        .chain(values.keys().cloned())
        .collect();
    for name in names {
        let mut sections = read_file(&name);
        match values.get(&name) {
            Some(value) => {
                sections.insert(section.to_string(), value.clone());
            }
            None => {
                if sections.remove(section).is_none() {
                    continue;
                }
            }
        }
        let path = file(&name);
        if sections.is_empty() {
            std::fs::remove_file(&path)
                .unwrap_or_else(|e| panic!("remove {}: {e}", path.display()));
            // Drop the directory too if nothing else (snapshots, goldens) is left in it.
            let _ = std::fs::remove_dir(path.parent().expect("component dir"));
        } else {
            std::fs::create_dir_all(path.parent().expect("component dir"))
                .unwrap_or_else(|e| panic!("create {}: {e}", path.display()));
            let json = serde_json::to_string_pretty(&sections).unwrap() + "\n";
            std::fs::write(&path, json).unwrap_or_else(|e| panic!("write {}: {e}", path.display()));
        }
    }
}

/// An exclusive lock: a file created with `create_new`, removed on drop.
struct Lock(PathBuf);

impl Lock {
    fn acquire() -> Self {
        let path = components_dir().join(".baselines.lock");
        let start = Instant::now();
        loop {
            match std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
            {
                Ok(_) => return Lock(path),
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                    assert!(
                        start.elapsed() < Duration::from_secs(120),
                        "{} has existed for 2 minutes: another update is stuck, or a killed run left it. Delete it and retry.",
                        path.display()
                    );
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(e) => panic!("create {}: {e}", path.display()),
            }
        }
    }
}

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::parse_sections;

    #[test]
    fn known_sections_parse() {
        let parsed = parse_sections(
            r#"{ "contextSelector": 7, "lint": { "SPEC-067": 2 }, "samePinSet": 1, "status": 3, "structuredTies": 1 }"#,
        )
        .unwrap();
        assert_eq!(parsed.len(), 5);
    }

    #[test]
    fn an_unknown_section_is_an_error() {
        let err = parse_sections(r#"{ "status": 3, "bogus": 1 }"#).unwrap_err();
        assert!(err.contains("unknown section \"bogus\""), "{err}");
    }
}
