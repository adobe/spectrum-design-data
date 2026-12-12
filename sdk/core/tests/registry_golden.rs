// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Golden for `RegistryData`: a sorted dump of all 11 fields must equal the checked-in
//! fixture, and building from the repo's own `registry/*.json` must equal `embedded()`.
//! Regenerate the fixture with `UPDATE_REGISTRY_GOLDEN=1 cargo test -p design-data-core --test registry_golden`.

use design_data_core::registry::RegistryData;
use std::path::PathBuf;

fn registry_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/registry")
}

fn from_dir(dir: PathBuf) -> impl Fn(&str) -> Option<String> {
    move |stem| std::fs::read_to_string(dir.join(format!("{stem}.json"))).ok()
}

#[test]
fn embedded_matches_golden_fixture() {
    let dump = RegistryData::embedded().golden_dump();
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/registry_golden.txt");
    if std::env::var_os("UPDATE_REGISTRY_GOLDEN").is_some() {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &dump).unwrap();
    }
    let expected = std::fs::read_to_string(&path).expect("fixture missing");
    assert!(
        dump == expected,
        "registry dump drifted from {}",
        path.display()
    );
}

#[test]
fn from_sources_over_repo_registry_equals_embedded() {
    let src = from_dir(registry_dir());
    let supplied = RegistryData::supplied_sources(&src);
    assert_eq!(
        supplied.len(),
        RegistryData::source_names().len(),
        "every stem has a repo file"
    );
    let built = RegistryData::from_sources(&src);
    assert!(built.golden_dump() == RegistryData::embedded().golden_dump());
}

#[test]
fn missing_source_falls_back_to_embedded() {
    let built = RegistryData::from_sources(&|_| None);
    assert!(built.golden_dump() == RegistryData::embedded().golden_dump());
}

#[test]
fn changed_source_changes_the_dump() {
    let dir = registry_dir();
    let base = from_dir(dir);
    let mutated = RegistryData::from_sources(&|stem| {
        let t = base(stem)?;
        (stem == "states")
            .then(|| t.replacen("\"id\": \"hover\"", "\"id\": \"hovr\"", 1))
            .or(Some(t))
    });
    assert!(mutated.golden_dump() != RegistryData::embedded().golden_dump());
}

#[test]
fn from_sources_asks_each_stem_once() {
    let calls = std::cell::Cell::new(0usize);
    let seen = std::cell::RefCell::new(std::collections::HashSet::new());
    let built = RegistryData::from_sources(&|stem| {
        calls.set(calls.get() + 1);
        seen.borrow_mut().insert(stem.to_string());
        None
    });
    assert!(calls.get() <= seen.borrow().len());
    assert_eq!(built.golden_dump(), RegistryData::embedded().golden_dump());
}
