// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `design-data platform promote` and `platform demote` on a scratch foundation and two
//! platforms (`fixture`, the mover, and `other`).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::assert::Assert;
use assert_cmd::Command;
use predicates::str::contains;
use serde_json::{json, Value};

const SCHEMA: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json";
const ALIAS: &str =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/alias.json";
const F_TOKEN: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const F_OTHER: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const M_TOKEN: &str = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const M_REL: &str = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const F_REL: &str = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for e in fs::read_dir(from).unwrap().flatten() {
        let t = to.join(e.file_name());
        if e.file_type().unwrap().is_dir() {
            copy_dir(&e.path(), &t);
        } else {
            fs::copy(e.path(), &t).unwrap();
        }
    }
}

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn token(uuid: &str, prop: &str, value: &str) -> Value {
    json!({"name": {"property": prop}, "$schema": SCHEMA, "value": value, "uuid": uuid})
}

/// The foundation (two tokens, one relationship, the real `button` component and the real
/// schemas, copied) and two platforms: `fixture` owns the token `M_TOKEN` and the relationship
/// `M_REL`; `other` owns nothing.
struct Scratch {
    _dir: tempfile::TempDir,
    root: PathBuf,
}

impl Scratch {
    fn new() -> Scratch {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let src = root.join("source");
        copy_dir(
            &repo_root().join("packages/design-data-spec/schemas"),
            &src.join("packages/design-data-spec/schemas"),
        );
        let dd = src.join("packages/design-data");
        fs::create_dir_all(dd.join("components")).unwrap();
        fs::copy(
            repo_root().join("packages/design-data/components/button.json"),
            dd.join("components/button.json"),
        )
        .unwrap();
        write(
            &dd.join("tokens/core.tokens.json"),
            &(serde_json::to_string_pretty(&json!([
                token(F_TOKEN, "gap", "4px"),
                token(F_OTHER, "gap", "8px")
            ]))
            .unwrap()
                + "\n"),
        );
        write(
            &dd.join("relationships/button.json"),
            &(serde_json::to_string_pretty(&json!([{
                "scope": {"component": "button", "property": "gap"},
                "context": "Gap", "$ref": F_TOKEN, "uuid": F_REL
            }]))
            .unwrap()
                + "\n"),
        );
        write(
            &dd.join("dataset.json"),
            "{\"specVersion\": \"1.0.0-draft\"}\n",
        );
        write(
            &root.join(".design-data.toml"),
            &format!(
                "[source]\ntype = \"path\"\nroot = \"{}\"\n\n[platforms]\nfixture = \
                 \"platforms/fixture/manifest.json\"\nother = \"platforms/other/manifest.json\"\n",
                src.display()
            ),
        );
        for id in ["fixture", "other"] {
            write(
                &root.join(format!("platforms/{id}/manifest.json")),
                &format!(
                    "{{\n  \"specVersion\": \"1.0.0-draft\",\n  \"foundationVersion\": \"1.0.0\",\n  \"platform\": \"{id}\"\n}}\n"
                ),
            );
        }
        write(
            &root.join("platforms/fixture/extensions/tokens/mine.tokens.json"),
            &(serde_json::to_string_pretty(&json!([
                token(M_TOKEN, "gap-mine", "6px"),
                token("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2", "gap-stays", "1px")
            ]))
            .unwrap()
                + "\n"),
        );
        write(
            &root.join("platforms/fixture/extensions/relationships/mine.json"),
            &(serde_json::to_string_pretty(&json!([{
                "scope": {"component": "button", "property": "gap"},
                "context": "Gap", "$ref": F_OTHER, "uuid": M_REL
            }]))
            .unwrap()
                + "\n"),
        );
        write(&root.join("docs/proposals/001-move.md"), "# proposal\n");
        Scratch { _dir: dir, root }
    }

    fn path(&self, rel: &str) -> PathBuf {
        self.root.join(rel)
    }

    fn read(&self, rel: &str) -> Value {
        serde_json::from_str(&fs::read_to_string(self.path(rel)).unwrap()).unwrap()
    }

    fn set_manifest(&self, id: &str, patch: Value) {
        let p = self.path(&format!("platforms/{id}/manifest.json"));
        let mut m: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        m.as_object_mut()
            .unwrap()
            .extend(patch.as_object().unwrap().clone());
        fs::write(p, serde_json::to_string_pretty(&m).unwrap() + "\n").unwrap();
    }

    fn run(&self, args: &[&str]) -> Assert {
        Command::cargo_bin("design-data")
            .unwrap()
            .current_dir(&self.root)
            .args(args)
            .assert()
    }

    fn mv(&self, verb: &str, platform: &str, entry: &str, extra: &[&str]) -> Assert {
        let mut args = vec![
            "platform",
            verb,
            platform,
            "--entry",
            entry,
            "--proposal",
            "docs/proposals/001-move.md",
            "--version",
            "4.28.0",
        ];
        args.extend_from_slice(extra);
        self.run(&args)
    }

    /// Every file under the project, by relative path.
    fn snapshot(&self) -> BTreeMap<String, Vec<u8>> {
        fn walk(dir: &Path, root: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
            for e in fs::read_dir(dir).unwrap().flatten() {
                let p = e.path();
                if e.file_type().unwrap().is_symlink() {
                    continue;
                }
                if e.file_type().unwrap().is_dir() {
                    walk(&p, root, out);
                } else {
                    out.insert(
                        p.strip_prefix(root).unwrap().display().to_string(),
                        fs::read(&p).unwrap(),
                    );
                }
            }
        }
        let mut out = BTreeMap::new();
        walk(&self.root, &self.root, &mut out);
        out
    }
}

const FOUNDATION_TOKENS: &str = "source/packages/design-data/tokens/core.tokens.json";
const FOUNDATION_RELS: &str = "source/packages/design-data/relationships/button.json";
const MINE: &str = "platforms/fixture/extensions/tokens/mine.tokens.json";

fn uuid_in(v: &Value, uuid: &str) -> Option<Value> {
    v.as_array()
        .unwrap()
        .iter()
        .find(|r| r["uuid"] == uuid)
        .cloned()
}

#[test]
fn promote_moves_a_manifest_token_with_its_uuid_and_records_the_move() {
    let s = Scratch::new();
    let before_core = fs::read_to_string(s.path(FOUNDATION_TOKENS)).unwrap();
    s.mv("promote", "fixture", M_TOKEN, &[]).success();
    let tokens = s.read(FOUNDATION_TOKENS);
    let moved = uuid_in(&tokens, M_TOKEN).expect("the token is in the foundation");
    assert_eq!(moved["value"], "6px");
    let mv = &moved["lifecycle"]["moves"][0];
    assert_eq!(mv["direction"], "promote");
    assert_eq!(mv["proposal"], "docs/proposals/001-move.md");
    assert_eq!(mv["version"], "4.28.0");
    assert_eq!(mv["from"], json!({"platform": "fixture"}));
    assert_eq!(mv["to"], json!({"foundation": true}));
    // The other foundation records keep their text.
    let after_core = fs::read_to_string(s.path(FOUNDATION_TOKENS)).unwrap();
    let head = before_core.trim_end().trim_end_matches(']').trim_end();
    assert!(after_core.starts_with(head), "{after_core}");
    // Gone from the manifest, its sibling stays.
    let mine = s.read(MINE);
    assert!(uuid_in(&mine, M_TOKEN).is_none());
    assert!(uuid_in(&mine, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2").is_some());
}

#[test]
fn promote_deletes_a_file_that_ends_up_empty() {
    let s = Scratch::new();
    write(
        &s.path(MINE),
        &(serde_json::to_string_pretty(&json!([token(M_TOKEN, "gap-mine", "6px")])).unwrap()
            + "\n"),
    );
    s.mv("promote", "fixture", M_TOKEN, &[]).success();
    assert!(!s.path(MINE).exists());
}

#[test]
fn promote_a_relationship_moves_the_record_into_its_component_file() {
    let s = Scratch::new();
    s.mv("promote", "fixture", M_REL, &[]).success();
    let rels = s.read(FOUNDATION_RELS);
    let moved = uuid_in(&rels, M_REL).expect("in the foundation");
    assert_eq!(moved["$ref"], F_OTHER);
    assert!(
        moved.get("lifecycle").is_none(),
        "a relationship has no moves"
    );
    assert!(!s
        .path("platforms/fixture/extensions/relationships/mine.json")
        .exists());
}

#[test]
fn promote_folds_a_divergence_and_generates_basis_entries_for_the_others() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_TOKEN, "value": "5px", "reason": "mine"}]}),
    );
    s.mv("promote", "fixture", F_TOKEN, &[])
        .success()
        .stdout(contains("Generated `basis` override entries"));
    let rec = uuid_in(&s.read(FOUNDATION_TOKENS), F_TOKEN).unwrap();
    assert_eq!(rec["value"], "5px");
    assert_eq!(rec["lifecycle"]["moves"][0]["direction"], "promote");
    // The mover's entry is gone.
    assert_eq!(
        s.read("platforms/fixture/manifest.json")["overrides"],
        json!([])
    );
    // `other` keeps the old value.
    let entry = &s.read("platforms/other/manifest.json")["overrides"][0];
    assert_eq!(entry["target"], F_TOKEN);
    assert_eq!(entry["value"], "4px");
    assert_eq!(entry["basis"], json!({"value": "5px"}));
    assert!(entry["reason"].as_str().is_some_and(|r| !r.is_empty()));
}

#[test]
fn promote_skips_a_platform_that_does_not_ship_the_token() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_TOKEN, "value": "5px"}]}),
    );
    s.set_manifest("other", json!({"exclude": ["property=gap"]}));
    s.mv("promote", "fixture", F_TOKEN, &[]).success();
    assert!(s
        .read("platforms/other/manifest.json")
        .get("overrides")
        .is_none());
}

#[test]
fn demote_leaves_a_deprecated_stub_and_copies_the_record() {
    let s = Scratch::new();
    s.mv("demote", "fixture", F_OTHER, &[]).success();
    let stub = uuid_in(&s.read(FOUNDATION_TOKENS), F_OTHER).expect("the stub stays");
    assert_eq!(stub["value"], "8px");
    assert_eq!(stub["lifecycle"]["deprecatedIn"], "4.28.0");
    assert!(stub["lifecycle"]["deprecatedComment"]
        .as_str()
        .unwrap()
        .contains("`fixture`"));
    assert_eq!(stub["lifecycle"]["moves"][0]["direction"], "demote");
    let mine = s.read("platforms/fixture/extensions/tokens/core.tokens.json");
    let theirs = uuid_in(&mine, F_OTHER).expect("the platform owns the record");
    assert_eq!(theirs["value"], "8px");
    assert!(theirs["lifecycle"].get("deprecatedIn").is_none());
    assert_eq!(
        theirs["lifecycle"]["moves"][0]["to"],
        json!({"platform": "fixture"})
    );
}

#[test]
fn demote_folds_the_platforms_override_into_its_new_record() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_OTHER, "value": "9px"}]}),
    );
    s.mv("demote", "fixture", F_OTHER, &[]).success();
    let mine = s.read("platforms/fixture/extensions/tokens/core.tokens.json");
    assert_eq!(uuid_in(&mine, F_OTHER).unwrap()["value"], "9px");
    assert_eq!(
        uuid_in(&s.read(FOUNDATION_TOKENS), F_OTHER).unwrap()["value"],
        "8px"
    );
    assert_eq!(
        s.read("platforms/fixture/manifest.json")["overrides"],
        json!([])
    );
}

#[test]
fn demote_a_relationship_leaves_a_stub_naming_the_platform() {
    let s = Scratch::new();
    s.mv("demote", "fixture", F_REL, &[]).success();
    let stub = uuid_in(&s.read(FOUNDATION_RELS), F_REL).unwrap();
    assert_eq!(stub["lifecycle"]["deprecatedIn"], "4.28.0");
    assert!(stub["lifecycle"]["deprecatedComment"]
        .as_str()
        .unwrap()
        .contains("`fixture`"));
    assert!(stub["lifecycle"].get("moves").is_none());
    let theirs = s.read("platforms/fixture/extensions/relationships/button.json");
    assert!(uuid_in(&theirs, F_REL).is_some());
}

#[test]
fn a_demoted_stub_does_not_trip_manifest_008_but_a_plain_copy_does() {
    let s = Scratch::new();
    s.mv("demote", "fixture", F_OTHER, &[]).success();
    s.run(&["validate-manifest", "--platform", "fixture"])
        .success()
        .stderr(predicates::str::contains("MANIFEST-008").not());
    // A live foundation record copied into the manifest is still an error.
    write(
        &s.path("platforms/fixture/extensions/tokens/copy.tokens.json"),
        &(serde_json::to_string_pretty(&json!([token(F_TOKEN, "gap", "4px")])).unwrap() + "\n"),
    );
    s.run(&["validate-manifest", "--platform", "fixture"])
        .failure()
        .stderr(contains("MANIFEST-008"));
}

use predicates::prelude::PredicateBooleanExt;

#[test]
fn a_proposal_is_required() {
    let s = Scratch::new();
    write(&s.path("elsewhere.md"), "x");
    let before = s.snapshot();
    s.run(&[
        "platform",
        "promote",
        "fixture",
        "--entry",
        M_TOKEN,
        "--version",
        "4.28.0",
    ])
    .failure()
    .stderr(contains("--proposal"));
    s.run(&[
        "platform",
        "promote",
        "fixture",
        "--entry",
        M_TOKEN,
        "--version",
        "4.28.0",
        "--proposal",
        "docs/proposals/missing.md",
    ])
    .failure()
    .stderr(contains("docs/proposals"));
    s.run(&[
        "platform",
        "promote",
        "fixture",
        "--entry",
        M_TOKEN,
        "--version",
        "4.28.0",
        "--proposal",
        "elsewhere.md",
    ])
    .failure()
    .stderr(contains("docs/proposals"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn a_dry_run_reports_and_writes_nothing() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_TOKEN, "value": "5px"}]}),
    );
    let before = s.snapshot();
    s.mv("promote", "fixture", F_TOKEN, &["--dry-run"])
        .success()
        .stdout(contains("dry run: nothing written"))
        .stdout(contains("Generated `basis` override entries"));
    s.mv("demote", "fixture", F_OTHER, &["--dry-run"]).success();
    s.mv("promote", "fixture", M_TOKEN, &["--dry-run", "--json"])
        .success();
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn components_mode_sets_fields_and_registry_terms_are_refused() {
    let s = Scratch::new();
    let before = s.snapshot();
    s.mv("promote", "fixture", "button", &[])
        .failure()
        .stderr(contains("is a component"));
    s.mv(
        "demote",
        "fixture",
        "0b67ab36-5674-4aea-95f6-953758d5d9d3",
        &[],
    )
    .failure()
    .stderr(contains("is a component"));
    write(
        &s.path("platforms/fixture/extensions/mode-sets/axis.json"),
        "{\"name\": \"axis\", \"modes\": [\"a\"], \"default\": \"a\"}\n",
    );
    s.mv("promote", "fixture", "axis", &[])
        .failure()
        .stderr(contains("is a mode set"));
    s.mv("promote", "fixture", "no-such-thing", &[])
        .failure()
        .stderr(contains("not a token or relationship"));
    let after = s.snapshot();
    let mut want = before;
    want.insert(
        "platforms/fixture/extensions/mode-sets/axis.json".into(),
        fs::read(s.path("platforms/fixture/extensions/mode-sets/axis.json")).unwrap(),
    );
    assert!(after == want, "files changed");
}

#[test]
fn promoting_a_rename_is_refused_naming_the_legacy_key() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_TOKEN, "name": {"property": "gap-new"}}]}),
    );
    let before = s.snapshot();
    s.mv("promote", "fixture", F_TOKEN, &[])
        .failure()
        .stderr(contains("legacyKey"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn a_blocking_conflict_refuses_and_writes_nothing() {
    let s = Scratch::new();
    write(
        &s.path("platforms/other/extensions/tokens/same.tokens.json"),
        &(serde_json::to_string_pretty(&json!([token(M_TOKEN, "gap-mine", "7px")])).unwrap()
            + "\n"),
    );
    let before = s.snapshot();
    s.mv("promote", "fixture", M_TOKEN, &[])
        .failure()
        .stdout(contains("different content"))
        .stderr(contains("blocked"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn an_equal_copy_in_another_manifest_is_removed_with_the_move() {
    let s = Scratch::new();
    write(
        &s.path("platforms/other/extensions/tokens/same.tokens.json"),
        &(serde_json::to_string_pretty(&json!([token(M_TOKEN, "gap-mine", "6px")])).unwrap()
            + "\n"),
    );
    s.mv("promote", "fixture", M_TOKEN, &[])
        .success()
        .stdout(contains("same content"));
    assert!(!s
        .path("platforms/other/extensions/tokens/same.tokens.json")
        .exists());
    assert!(uuid_in(&s.read(FOUNDATION_TOKENS), M_TOKEN).is_some());
}

#[test]
fn a_dangling_alias_blocks_the_promotion() {
    let s = Scratch::new();
    write(
        &s.path(MINE),
        &(serde_json::to_string_pretty(&json!([{
            "name": {"property": "gap-alias"}, "$schema": ALIAS,
            "$ref": "dddddddd-dddd-4ddd-8ddd-ddddddddddd1", "uuid": M_TOKEN
        }]))
        .unwrap()
            + "\n"),
    );
    let before = s.snapshot();
    s.mv("promote", "fixture", M_TOKEN, &[])
        .failure()
        .stdout(contains("does not resolve in the foundation"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn a_platform_directory_that_overlaps_the_foundation_is_refused() {
    // equal, contains, inside: the platform's manifest directory against the tokens directory.
    for place in ["equal", "contains", "inside"] {
        let s = Scratch::new();
        let tokens = s.path("source/packages/design-data/tokens");
        let manifest = match place {
            "equal" => tokens.join("manifest.json"),
            "contains" => s.path("source/packages/design-data/manifest.json"),
            _ => tokens.join("deep/manifest.json"),
        };
        let toml = fs::read_to_string(s.path(".design-data.toml")).unwrap();
        let toml = toml.replace(
            "platforms/fixture/manifest.json",
            &manifest.display().to_string(),
        );
        fs::write(s.path(".design-data.toml"), toml).unwrap();
        write(
            &manifest,
            "{\"specVersion\": \"1.0.0-draft\", \"foundationVersion\": \"1.0.0\", \"platform\": \"fixture\"}\n",
        );
        let before = s.snapshot();
        s.mv("promote", "fixture", F_TOKEN, &["--dry-run"])
            .failure()
            .stderr(contains("overlaps the foundation"));
        assert!(s.snapshot() == before, "files changed");
    }
}

#[test]
fn a_symlinked_platform_directory_into_the_foundation_is_refused() {
    let s = Scratch::new();
    let real = s.path("source/packages/design-data/tokens/linked");
    fs::create_dir_all(&real).unwrap();
    fs::copy(
        s.path("platforms/fixture/manifest.json"),
        real.join("manifest.json"),
    )
    .unwrap();
    fs::remove_dir_all(s.path("platforms/fixture")).unwrap();
    std::os::unix::fs::symlink(&real, s.path("platforms/fixture")).unwrap();
    s.mv("promote", "fixture", F_TOKEN, &["--dry-run"])
        .failure()
        .stderr(contains("overlaps the foundation"));
}

fn rename_platforms(s: &Scratch, to: &str) {
    fs::rename(s.path("platforms"), s.path(to)).unwrap();
    let toml = fs::read_to_string(s.path(".design-data.toml")).unwrap();
    fs::write(
        s.path(".design-data.toml"),
        toml.replace("platforms/", &format!("{to}/")),
    )
    .unwrap();
}

fn set_mode(p: &Path, mode: u32) {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(p, fs::Permissions::from_mode(mode)).unwrap();
}

#[test]
fn a_failed_promote_write_never_loses_the_record() {
    // The manifest sorts before the foundation: the old order deleted its copy first.
    let s = Scratch::new();
    rename_platforms(&s, "aplatforms");
    let dir = s.path("source/packages/design-data/tokens");
    set_mode(&dir, 0o555);
    let r = s.mv("promote", "fixture", M_TOKEN, &[]);
    set_mode(&dir, 0o755);
    r.failure().stderr(contains("failed to write"));
    let mine = s.read("aplatforms/fixture/extensions/tokens/mine.tokens.json");
    assert!(uuid_in(&mine, M_TOKEN).is_some(), "the uuid is in no tree");
    assert!(uuid_in(&s.read(FOUNDATION_TOKENS), M_TOKEN).is_none());
}

#[test]
fn a_failing_second_write_leaves_the_override_and_reports_what_was_written() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_TOKEN, "value": "5px"}]}),
    );
    rename_platforms(&s, "zplatforms");
    let other = s.path("zplatforms/other");
    set_mode(&other, 0o555);
    let r = s.mv("promote", "fixture", F_TOKEN, &[]);
    set_mode(&other, 0o755);
    r.failure()
        .stderr(contains("written before the failure"))
        .stderr(contains("core.tokens.json"));
    // The foundation took the new value, and the mover's override is still there.
    assert_eq!(
        uuid_in(&s.read(FOUNDATION_TOKENS), F_TOKEN).unwrap()["value"],
        "5px"
    );
    assert_eq!(
        s.read("zplatforms/fixture/manifest.json")["overrides"][0]["target"],
        F_TOKEN
    );
}

#[test]
fn a_failed_demote_write_keeps_the_override_and_the_foundation_record() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_OTHER, "value": "9px"}]}),
    );
    rename_platforms(&s, "zplatforms");
    let dir = s.path("zplatforms/fixture/extensions/tokens");
    set_mode(&dir, 0o555);
    let r = s.mv("demote", "fixture", F_OTHER, &[]);
    set_mode(&dir, 0o755);
    r.failure().stderr(contains("not written"));
    assert_eq!(
        s.read("zplatforms/fixture/manifest.json")["overrides"][0]["target"],
        F_OTHER
    );
    assert!(uuid_in(&s.read(FOUNDATION_TOKENS), F_OTHER).is_some());
}

#[test]
fn a_move_in_its_demotion_window_says_so() {
    let s = Scratch::new();
    s.mv("demote", "fixture", F_OTHER, &[]).success();
    s.mv("demote", "fixture", F_OTHER, &["--dry-run"])
        .failure()
        .stderr(contains("demotion window"));
    s.mv("promote", "fixture", F_OTHER, &["--dry-run"])
        .failure()
        .stderr(contains("demotion window"));
}

#[test]
fn the_demote_report_says_to_the_platform_and_leaves_an_empty_overrides_array() {
    let s = Scratch::new();
    s.set_manifest(
        "fixture",
        json!({"overrides": [{"target": F_OTHER, "value": "9px"}]}),
    );
    s.mv("demote", "fixture", F_OTHER, &[])
        .success()
        .stdout(contains("demoted to `fixture`"));
    assert_eq!(
        s.read("platforms/fixture/manifest.json")["overrides"],
        json!([])
    );
}

// ---------------------------------------------------------------------------------------------
// `platform move`: manifest to manifest.
// ---------------------------------------------------------------------------------------------

const OTHER_TOKENS: &str = "platforms/other/extensions/tokens/mine.tokens.json";
const OTHER_RELS: &str = "platforms/other/extensions/relationships/mine.json";

impl Scratch {
    fn pm(&self, from: &str, to: &str, entry: &str, extra: &[&str]) -> Assert {
        let mut args = vec![
            "platform",
            "move",
            from,
            to,
            "--entry",
            entry,
            "--proposal",
            "docs/proposals/001-move.md",
        ];
        args.extend_from_slice(extra);
        self.run(&args)
    }

    fn add_platform(&self, id: &str, manifest_rel: &str) {
        let toml = fs::read_to_string(self.path(".design-data.toml")).unwrap();
        fs::write(
            self.path(".design-data.toml"),
            format!("{toml}{id} = \"{manifest_rel}\"\n"),
        )
        .unwrap();
        write(
            &self.path(manifest_rel),
            &format!(
                "{{\n  \"specVersion\": \"1.0.0-draft\",\n  \"foundationVersion\": \"1.0.0\",\n  \"platform\": \"{id}\"\n}}\n"
            ),
        );
    }
}

#[test]
fn move_carries_a_token_with_its_uuid_and_records_the_move() {
    let s = Scratch::new();
    s.add_platform("third", "platforms/third/manifest.json");
    s.set_manifest(
        "third",
        json!({"overrides": [{"target": F_TOKEN, "value": "9px", "reason": "mine"}]}),
    );
    let third_before = fs::read(s.path("platforms/third/manifest.json")).unwrap();
    let other_before = fs::read(s.path("platforms/other/manifest.json")).unwrap();
    s.pm("fixture", "other", M_TOKEN, &["--date", "2026-12-15"])
        .success()
        .stdout(contains("moved from `fixture` to `other`"));
    let moved = uuid_in(&s.read(OTHER_TOKENS), M_TOKEN).expect("the target owns it");
    assert_eq!(moved["value"], "6px");
    let mv = &moved["lifecycle"]["moves"][0];
    assert_eq!(mv["direction"], "move");
    assert_eq!(mv["from"], json!({"platform": "fixture"}));
    assert_eq!(mv["to"], json!({"platform": "other"}));
    assert_eq!(mv["proposal"], "docs/proposals/001-move.md");
    assert_eq!(mv["version"], "1.0.0");
    assert_eq!(mv["date"], "2026-12-15");
    let mine = s.read(MINE);
    assert!(uuid_in(&mine, M_TOKEN).is_none());
    assert!(uuid_in(&mine, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2").is_some());
    // Nobody else's manifest changed: overrides stay, the target's manifest.json is untouched.
    assert_eq!(
        fs::read(s.path("platforms/third/manifest.json")).unwrap(),
        third_before
    );
    assert_eq!(
        fs::read(s.path("platforms/other/manifest.json")).unwrap(),
        other_before
    );
    // The foundation is untouched.
    assert!(uuid_in(&s.read(FOUNDATION_TOKENS), M_TOKEN).is_none());
    s.run(&[
        "validate-manifest",
        "--manifest",
        "platforms/other/manifest.json",
    ])
    .success();
}

#[test]
fn move_deletes_a_source_file_that_ends_up_empty_and_carries_a_relationship() {
    let s = Scratch::new();
    s.pm("fixture", "other", M_REL, &[]).success();
    let moved = uuid_in(&s.read(OTHER_RELS), M_REL).expect("the target owns it");
    assert_eq!(moved["$ref"], F_OTHER);
    assert!(moved.get("lifecycle").is_none());
    assert!(!s
        .path("platforms/fixture/extensions/relationships/mine.json")
        .exists());
}

#[test]
fn move_dry_run_writes_nothing() {
    let s = Scratch::new();
    let before = s.snapshot();
    s.pm("fixture", "other", M_TOKEN, &["--dry-run"])
        .success()
        .stdout(contains("dry run: nothing written"));
    s.pm("fixture", "other", M_REL, &["--dry-run", "--json"])
        .success();
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_needs_a_proposal_under_docs_proposals() {
    let s = Scratch::new();
    write(&s.path("elsewhere.md"), "x");
    let before = s.snapshot();
    s.run(&["platform", "move", "fixture", "other", "--entry", M_TOKEN])
        .failure()
        .stderr(contains("--proposal"));
    for p in ["docs/proposals/missing.md", "elsewhere.md"] {
        s.run(&[
            "platform",
            "move",
            "fixture",
            "other",
            "--entry",
            M_TOKEN,
            "--proposal",
            p,
        ])
        .failure()
        .stderr(contains("docs/proposals"));
    }
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_refuses_components_mode_sets_and_unknown_entries() {
    let s = Scratch::new();
    write(
        &s.path("platforms/fixture/extensions/mode-sets/axis.json"),
        "{\"name\": \"axis\", \"modes\": [\"a\"], \"default\": \"a\"}\n",
    );
    let before = s.snapshot();
    s.pm("fixture", "other", "button", &[])
        .failure()
        .stderr(contains("is a component"));
    s.pm("fixture", "other", "axis", &[])
        .failure()
        .stderr(contains("is a mode set"));
    s.pm("fixture", "other", "no-such-thing", &[])
        .failure()
        .stderr(contains("not a token or relationship"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_points_at_promote_and_demote_when_the_foundation_is_an_end() {
    let s = Scratch::new();
    let before = s.snapshot();
    s.pm("fixture", "foundation", M_TOKEN, &[])
        .failure()
        .stderr(contains("platform promote"))
        .stderr(contains("platform demote"));
    s.pm("foundation", "other", F_TOKEN, &[])
        .failure()
        .stderr(contains("platform demote"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_refuses_the_same_platform_and_the_same_manifest() {
    let s = Scratch::new();
    s.add_platform("twin", "platforms/fixture/manifest.json");
    let before = s.snapshot();
    s.pm("fixture", "fixture", M_TOKEN, &[])
        .failure()
        .stderr(contains("both ends"));
    s.pm("fixture", "twin", M_TOKEN, &[])
        .failure()
        .stderr(contains("overlap"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_refuses_manifest_trees_that_contain_or_sit_inside_each_other() {
    for place in ["contains", "inside", "symlink"] {
        let s = Scratch::new();
        match place {
            "contains" => s.add_platform("deep", "platforms/fixture/deep/manifest.json"),
            "inside" => s.add_platform("deep", "platforms/manifest.json"),
            _ => {
                fs::create_dir_all(s.path("links")).unwrap();
                std::os::unix::fs::symlink(s.path("platforms/fixture"), s.path("links/deep"))
                    .unwrap();
                s.add_platform("deep", "links/deep/manifest.json");
            }
        }
        let before = s.snapshot();
        let (from, to) = if place == "inside" {
            ("deep", "fixture")
        } else {
            ("fixture", "deep")
        };
        s.pm(from, to, M_TOKEN, &[])
            .failure()
            .stderr(contains("overlap"));
        assert!(s.snapshot() == before, "{place}: files changed");
    }
}

#[test]
fn move_refuses_a_foundation_record_and_a_remote_target() {
    let s = Scratch::new();
    let before = s.snapshot();
    s.pm("fixture", "other", F_TOKEN, &[])
        .failure()
        .stderr(contains("owned by the foundation"));
    let toml = fs::read_to_string(s.path(".design-data.toml")).unwrap();
    fs::write(
        s.path(".design-data.toml"),
        format!("{toml}remote = {{ repo = \"a/b\", tag = \"v1\" }}\n"),
    )
    .unwrap();
    let before_remote = s.snapshot();
    s.pm("fixture", "remote", M_TOKEN, &[])
        .failure()
        .stderr(contains("another repository"));
    s.pm("remote", "other", M_TOKEN, &[])
        .failure()
        .stderr(contains("another repository"));
    assert!(s.snapshot() == before_remote, "files changed");
    drop(before);
}

#[test]
fn move_refuses_a_target_copy_that_differs_and_writes_nothing() {
    let s = Scratch::new();
    write(
        &s.path(OTHER_TOKENS),
        &(serde_json::to_string_pretty(&json!([token(M_TOKEN, "gap-mine", "7px")])).unwrap()
            + "\n"),
    );
    let before = s.snapshot();
    s.pm("fixture", "other", M_TOKEN, &[])
        .failure()
        .stdout(contains("different content"))
        .stderr(contains("blocked"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn move_refuses_a_record_the_source_still_points_at_or_the_target_cannot_resolve() {
    let s = Scratch::new();
    // The relationship in `fixture` aliases the moving token.
    write(
        &s.path("platforms/fixture/extensions/relationships/mine.json"),
        &(serde_json::to_string_pretty(&json!([{
            "scope": {"component": "button", "property": "gap"},
            "context": "Gap", "$ref": M_TOKEN, "uuid": M_REL
        }]))
        .unwrap()
            + "\n"),
    );
    let before = s.snapshot();
    s.pm("fixture", "other", M_TOKEN, &[])
        .failure()
        .stdout(contains("no longer resolve"));
    assert!(s.snapshot() == before, "files changed");

    // A token that aliases another record of the source does not resolve in the target.
    let s = Scratch::new();
    write(
        &s.path(MINE),
        &(serde_json::to_string_pretty(&json!([
            token(M_TOKEN, "gap-mine", "6px"),
            {"name": {"property": "gap-alias"}, "$schema": ALIAS,
             "$ref": M_TOKEN, "uuid": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3"}
        ]))
        .unwrap()
            + "\n"),
    );
    let before = s.snapshot();
    s.pm(
        "fixture",
        "other",
        "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
        &[],
    )
    .failure()
    .stdout(contains("applied graph"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn a_failed_add_leaves_the_record_in_the_source() {
    let s = Scratch::new();
    rename_platforms(&s, "aplatforms");
    // `aplatforms/fixture` sorts before `aplatforms/other`: the old order removed first.
    let dir = s.path("aplatforms/other");
    set_mode(&dir, 0o555);
    let r = s.pm("fixture", "other", M_TOKEN, &[]);
    set_mode(&dir, 0o755);
    r.failure().stderr(contains("failed to write"));
    let mine = s.read("aplatforms/fixture/extensions/tokens/mine.tokens.json");
    assert!(uuid_in(&mine, M_TOKEN).is_some(), "the uuid is in no tree");
    assert!(!s.path("aplatforms/other/extensions").exists());
}

#[test]
fn an_interrupted_move_is_completed_by_running_it_again() {
    let s = Scratch::new();
    rename_platforms(&s, "zplatforms");
    // The add lands, the removal fails: the record is in both manifests.
    let src_dir = s.path("zplatforms/fixture/extensions/tokens");
    set_mode(&src_dir, 0o555);
    let r = s.pm("fixture", "other", M_TOKEN, &["--date", "2026-12-15"]);
    set_mode(&src_dir, 0o755);
    r.failure()
        .stderr(contains("written before the failure"))
        .stderr(contains("every record is still in at least one tree"));
    let both = [
        "zplatforms/fixture/extensions/tokens/mine.tokens.json",
        "zplatforms/other/extensions/tokens/mine.tokens.json",
    ];
    for f in both {
        assert!(uuid_in(&s.read(f), M_TOKEN).is_some(), "{f}");
    }
    let target_after_first = fs::read(s.path(both[1])).unwrap();
    // The rerun reports the half-done state and only removes the source copy.
    s.pm(
        "fixture",
        "other",
        M_TOKEN,
        &["--dry-run", "--date", "2026-12-15"],
    )
    .success()
    .stdout(contains("already holds the same token"));
    s.pm("fixture", "other", M_TOKEN, &["--date", "2026-12-15"])
        .success();
    assert!(uuid_in(&s.read(both[0]), M_TOKEN).is_none());
    assert_eq!(fs::read(s.path(both[1])).unwrap(), target_after_first);
    let moves = &uuid_in(&s.read(both[1]), M_TOKEN).unwrap()["lifecycle"]["moves"];
    assert_eq!(moves.as_array().unwrap().len(), 1, "no second entry");
    // A third run says the move is done and writes nothing.
    let before = s.snapshot();
    s.pm("fixture", "other", M_TOKEN, &[])
        .failure()
        .stderr(contains("the move is done"));
    assert!(s.snapshot() == before, "files changed");
}

#[test]
fn an_equal_record_in_the_target_is_only_removed_from_the_source() {
    let s = Scratch::new();
    write(
        &s.path(OTHER_RELS),
        &fs::read_to_string(s.path("platforms/fixture/extensions/relationships/mine.json"))
            .unwrap(),
    );
    s.pm("fixture", "other", M_REL, &[])
        .success()
        .stdout(contains("same content"));
    assert!(uuid_in(&s.read(OTHER_RELS), M_REL).is_some());
    assert!(!s
        .path("platforms/fixture/extensions/relationships/mine.json")
        .exists());
}

#[test]
fn the_default_version_comes_from_the_target_manifest() {
    let s = Scratch::new();
    s.set_manifest("other", json!({"foundationVersion": "7.7.7"}));
    s.set_manifest("fixture", json!({"foundationVersion": "2.2.2"}));
    s.pm("fixture", "other", M_TOKEN, &[]).success();
    let moved = uuid_in(&s.read(OTHER_TOKENS), M_TOKEN).unwrap();
    assert_eq!(moved["lifecycle"]["moves"][0]["version"], "7.7.7");
    // --version wins.
    let s = Scratch::new();
    s.pm("fixture", "other", M_TOKEN, &["--version", "9.9.9"])
        .success();
    let moved = uuid_in(&s.read(OTHER_TOKENS), M_TOKEN).unwrap();
    assert_eq!(moved["lifecycle"]["moves"][0]["version"], "9.9.9");
}

#[test]
fn rerunning_an_interrupted_move_with_other_arguments_completes_it() {
    for changed in ["version", "proposal", "date"] {
        let s = Scratch::new();
        write(&s.path("docs/proposals/002-other.md"), "# other\n");
        rename_platforms(&s, "zplatforms");
        let src_dir = s.path("zplatforms/fixture/extensions/tokens");
        set_mode(&src_dir, 0o555);
        s.pm("fixture", "other", M_TOKEN, &["--date", "2026-12-15"])
            .failure();
        set_mode(&src_dir, 0o755);
        let again: Vec<&str> = match changed {
            "version" => vec!["--version", "3.0.0", "--date", "2026-12-15"],
            "date" => vec!["--date", "2027-01-01"],
            _ => vec!["--date", "2026-12-15"],
        };
        let r = if changed == "proposal" {
            s.run(&[
                "platform",
                "move",
                "fixture",
                "other",
                "--entry",
                M_TOKEN,
                "--proposal",
                "docs/proposals/002-other.md",
                "--date",
                "2026-12-15",
            ])
        } else {
            s.pm("fixture", "other", M_TOKEN, &again)
        };
        r.success();
        let mine = s.read("zplatforms/fixture/extensions/tokens/mine.tokens.json");
        assert!(uuid_in(&mine, M_TOKEN).is_none(), "{changed}");
        let moved = uuid_in(
            &s.read("zplatforms/other/extensions/tokens/mine.tokens.json"),
            M_TOKEN,
        )
        .unwrap();
        assert_eq!(
            moved["lifecycle"]["moves"].as_array().unwrap().len(),
            1,
            "{changed}"
        );
    }
}

#[test]
fn a_real_run_with_json_prints_only_json() {
    let s = Scratch::new();
    for verb in ["promote", "demote"] {
        let (entry, platform) = if verb == "promote" {
            (M_TOKEN, "fixture")
        } else {
            (F_OTHER, "fixture")
        };
        let out = s.mv(verb, platform, entry, &["--json"]).success();
        let text = String::from_utf8(out.get_output().stdout.clone()).unwrap();
        serde_json::from_str::<Value>(&text).unwrap_or_else(|e| panic!("{verb}: {e}: {text}"));
    }
    let out = s.pm("fixture", "other", M_REL, &["--json"]).success();
    let text = String::from_utf8(out.get_output().stdout.clone()).unwrap();
    let v: Value = serde_json::from_str(&text).unwrap_or_else(|e| panic!("move: {e}: {text}"));
    assert_eq!(v["dryRun"], false);
    assert!(uuid_in(&s.read(OTHER_RELS), M_REL).is_some());
}
