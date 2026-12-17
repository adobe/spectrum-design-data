// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `query` output detail and limit: compact by default, `--detail full` is the full record
//! output, and a truncation note appears when matches exceed the limit.

use std::path::PathBuf;

use assert_cmd::Command;

fn tokens_dir() -> PathBuf {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/tokens");
    assert!(dir.is_dir(), "expected tokens at {}", dir.display());
    dir
}

fn query(extra: &[&str]) -> (String, String) {
    let out = Command::cargo_bin("design-data")
        .expect("binary design-data")
        .arg("query")
        .arg(tokens_dir())
        .args(extra)
        .assert()
        .success()
        .get_output()
        .clone();
    (
        String::from_utf8(out.stdout).unwrap(),
        String::from_utf8(out.stderr).unwrap(),
    )
}

#[test]
fn default_output_is_compact() {
    let (out, _) = query(&["--filter", "component=button"]);
    assert!(out.contains("3 token(s) matched"));
    assert!(out.contains("= 12px"), "resolved value: {out}");
    assert!(out.contains("uuid: 6c0a6608-4b6b-4f40-b24d-f1d121165638"));
    assert!(out.contains("component: button  property: corner-radius"));
    for old in ["Schema:", "File:", "Tier:", "Purpose:"] {
        assert!(!out.contains(old), "compact output has {old}");
    }
}

#[test]
fn compact_json_has_only_the_caller_fields() {
    let (out, _) = query(&["--filter", "component=button", "--format", "json"]);
    let v: serde_json::Value = serde_json::from_str(&out).unwrap();
    let first = v[0].as_object().unwrap();
    let mut keys: Vec<_> = first.keys().cloned().collect();
    keys.sort();
    assert_eq!(keys, ["component", "name", "property", "uuid", "value"]);
    assert_eq!(first["value"], "12px");
}

#[test]
fn detail_full_restores_the_record_output() {
    let (pretty, _) = query(&["--filter", "component=button", "--detail", "full"]);
    for line in [
        "    UUID:    ",
        "    Schema:  ",
        "    Tier:    ",
        "    Purpose: ",
        "    File:    ",
    ] {
        assert_eq!(pretty.matches(line).count(), 3, "{line}");
    }
    let (json, _) = query(&[
        "--filter",
        "component=button",
        "--format",
        "json",
        "--detail",
        "full",
    ]);
    let v: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(v.as_array().unwrap().len(), 3);
    assert!(v[0].get("$schema").is_some() && v[0].get("name").unwrap().is_object());
}

#[test]
fn full_detail_is_unlimited_by_default() {
    let (out, err) = query(&[
        "--filter",
        "property=*",
        "--detail",
        "full",
        "--format",
        "json",
    ]);
    let n = serde_json::from_str::<serde_json::Value>(&out)
        .unwrap()
        .as_array()
        .unwrap()
        .len();
    assert!(n > 25, "{n}");
    assert!(err.is_empty());
}

#[test]
fn compact_limits_to_25_and_notes_truncation() {
    let (out, _) = query(&["--filter", "property=*"]);
    assert_eq!(out.matches("    uuid: ").count(), 25);
    assert!(out.contains("Showing 25 of "), "{out}");
    let (out, _) = query(&["--filter", "property=*", "--limit", "3"]);
    assert_eq!(out.matches("    uuid: ").count(), 3);
    assert!(out.contains("Showing 3 of "));
    let (json, err) = query(&["--filter", "property=*", "--format", "json", "--limit", "2"]);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&json)
            .unwrap()
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert!(err.contains("Showing 2 of "), "{err}");
}

fn fixture(tokens: serde_json::Value) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("t.tokens.json"), tokens.to_string()).unwrap();
    dir
}

fn query_values(dir: &std::path::Path, filter: &str) -> serde_json::Value {
    let out = Command::cargo_bin("design-data")
        .expect("binary design-data")
        .timeout(std::time::Duration::from_secs(30))
        .args(["query"])
        .arg(dir)
        .args(["--filter", filter, "--format", "json"])
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn compact_value_follows_an_alias_to_its_terminal_value() {
    let dir = fixture(serde_json::json!([
        {"name": {"property": "plain-alias"}, "uuid": "d", "$ref": "e"},
        {"name": {"property": "target"}, "uuid": "e", "value": "5px"}
    ]));
    let v = query_values(dir.path(), "property=plain-alias");
    assert_eq!(v[0]["value"], "5px");
}

#[test]
fn compact_value_resolves_a_set_alias_in_the_tokens_own_mode() {
    let dir = fixture(serde_json::json!([
        {"name": {"property": "bg", "colorScheme": "light"}, "uuid": "a-light",
         "conceptId": "set-1", "value": "white"},
        {"name": {"property": "bg", "colorScheme": "dark"}, "uuid": "a-dark",
         "conceptId": "set-1", "value": "black"},
        {"name": {"property": "fill", "colorScheme": "dark"}, "uuid": "c", "$ref": "set-1"},
        {"name": {"property": "fill", "colorScheme": "light"}, "uuid": "c2", "$ref": "set-1"}
    ]));
    let dark = query_values(dir.path(), "property=fill,colorScheme=dark");
    assert_eq!(dark[0]["value"], "black");
    let light = query_values(dir.path(), "property=fill,colorScheme=light");
    assert_eq!(light[0]["value"], "white");
}

#[test]
fn compact_value_stops_on_an_alias_cycle() {
    let dir = fixture(serde_json::json!([
        {"name": {"property": "loop-a"}, "uuid": "f", "$ref": "g"},
        {"name": {"property": "loop-b"}, "uuid": "g", "$ref": "f"}
    ]));
    let v = query_values(dir.path(), "property=loop-a");
    assert_eq!(v[0]["value"], serde_json::Value::Null);
}

#[test]
fn limit_zero_is_rejected() {
    Command::cargo_bin("design-data")
        .expect("binary design-data")
        .arg("query")
        .arg(tokens_dir())
        .args(["--filter", "property=*", "--limit", "0"])
        .assert()
        .failure();
}
