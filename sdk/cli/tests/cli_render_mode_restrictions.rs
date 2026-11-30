// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! `render` and `site` honor a platform manifest's `modeSetRestrictions`.

use std::fs;
use std::path::{Path, PathBuf};

use assert_cmd::assert::Assert;
use assert_cmd::Command;
use predicates::str::contains;

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

fn project() -> tempfile::TempDir {
    project_with(r#"{"colorScheme":{"allowed":["light"]}}"#)
}

fn project_with(restrictions: &str) -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("temp project dir");
    fs::write(
        dir.path().join("manifest.json"),
        format!(
            r#"{{"specVersion":"1.0.0-draft","foundationVersion":"1.0.0","platform":"fixture","modeSetRestrictions":{restrictions}}}"#
        ),
    )
    .unwrap();
    fs::write(
        dir.path().join(".design-data.toml"),
        format!(
            "manifest = \"manifest.json\"\n[source]\ntype = \"path\"\nroot = \"{}\"\n",
            repo_root().display()
        ),
    )
    .unwrap();
    let imp = dir.path().join("extensions/implementations");
    fs::create_dir_all(&imp).unwrap();
    fs::write(
        imp.join("action-button.json"),
        r#"{"component":"action-button","implementations":[{"platform":"web","componentName":"Button","package":"@x/y"}]}"#,
    )
    .unwrap();
    dir
}

fn run(dir: &Path, args: &[&str]) -> Assert {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(dir)
        .args(args)
        .assert()
}

#[test]
fn render_rejects_a_restricted_color_scheme() {
    let dir = project();
    run(
        dir.path(),
        &["render", "action-button", "--color-scheme", "dark"],
    )
    .failure()
    .stderr(contains("not allowed for mode set 'colorScheme'"));
    run(
        dir.path(),
        &["render", "action-button", "--color-scheme", "light"],
    )
    .success();
}

#[test]
fn site_narrows_variants_to_allowed_modes() {
    let dir = project();
    let out = dir.path().join("site");
    run(
        dir.path(),
        &[
            "site",
            "--data-only",
            "--components",
            "action-button",
            "--out",
            out.to_str().unwrap(),
        ],
    )
    .success();
    let names: Vec<String> = fs::read_dir(out.join("variants/action-button"))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert!(!names.is_empty());
    assert!(names.iter().all(|n| n.contains("-light-")), "{names:?}");
}

#[test]
fn render_defaults_to_the_first_allowed_mode() {
    for (restr, bad) in [
        (r#"{"colorScheme":{"allowed":["dark"]}}"#, "light"),
        (r#"{"scale":{"allowed":["mobile"]}}"#, "desktop"),
    ] {
        let dir = project_with(restr);
        let allowed_flag = if bad == "light" {
            "--color-scheme"
        } else {
            "--scale"
        };
        let allowed_val = if bad == "light" { "dark" } else { "mobile" };
        let bare = run(dir.path(), &["render", "action-button"]).success();
        let explicit = run(
            dir.path(),
            &["render", "action-button", allowed_flag, allowed_val],
        )
        .success();
        assert_eq!(
            bare.get_output().stdout,
            explicit.get_output().stdout,
            "bare render must use the allowed mode"
        );
        let batch = dir.path().join("b.json");
        fs::write(&batch, r#"[{"component":"action-button","id":"x"}]"#).unwrap();
        let out = dir.path().join("out");
        run(
            dir.path(),
            &[
                "render",
                "--batch",
                batch.to_str().unwrap(),
                "--out",
                out.to_str().unwrap(),
            ],
        )
        .success();
        let scene = fs::read_to_string(out.join("x.scene.json")).unwrap();
        assert!(scene.contains("\"component\""), "{bad}");
        let explicit = if bad == "light" {
            "--color-scheme"
        } else {
            "--scale"
        };
        run(dir.path(), &["render", "action-button", explicit, bad])
            .failure()
            .stderr(contains("not allowed"));
    }
}
