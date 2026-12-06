// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! A recipe part of kind `component` draws another component's recipe (the accordion item's
//! direct actions), and a cycle is refused by `render` and reported by `validate`.

use std::path::PathBuf;

use assert_cmd::Command;
use predicates::str::contains;
use serde_json::Value;

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("repo root canonicalizes")
}

fn dd(args: &[&str]) -> assert_cmd::assert::Assert {
    Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(repo_root())
        .args(args)
        .assert()
}

fn scene(args: &[&str]) -> Value {
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(repo_root())
        .args(["render", "accordion", "--format", "scene"])
        .args(args)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    serde_json::from_slice(&out.stdout).unwrap()
}

fn parts(scene: &Value) -> Vec<&str> {
    scene["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["part"].as_str().unwrap())
        .collect()
}

#[test]
fn actions_draw_a_nested_button_and_switch() {
    let on = scene(&[
        "--slots",
        r#"{"actions":[{"component":"action-button"},{"component":"switch"}]}"#,
    ]);
    let p = parts(&on);
    for want in [
        "actions",
        "actions-1",
        "actions-1.icon",
        "actions-2",
        "actions-2.track",
        "actions-2.handle",
    ] {
        assert!(p.contains(&want), "{want} in {p:?}");
    }
    assert_eq!(on["diagnostics"].as_array().unwrap().len(), 0);
    // The nested root is the host part: 32 high at the default size.
    let button = on["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["part"] == "actions-1")
        .unwrap();
    assert_eq!(button["h"], 32.0);

    // Without the options the item is what it was: no nested parts.
    let off = scene(&[]);
    assert!(parts(&off)
        .iter()
        .all(|p| !p.contains('.') && *p != "actions"));
}

#[test]
fn a_recipe_that_nests_itself_is_reported() {
    let dir = tempfile::tempdir().unwrap();
    let copy = |name: &str| {
        let out = dir.path().join(name);
        std::fs::create_dir(&out).unwrap();
        let from = repo_root().join("packages/design-data").join(name);
        for e in std::fs::read_dir(&from).unwrap() {
            let p = e.unwrap().path();
            std::fs::copy(&p, out.join(p.file_name().unwrap())).unwrap();
        }
        out
    };
    let visuals = copy("visuals");
    let components = copy("components");
    let edit = |path: std::path::PathBuf, f: &dyn Fn(&mut Value)| {
        let mut v: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        f(&mut v);
        std::fs::write(&path, v.to_string()).unwrap();
    };
    edit(visuals.join("switch.json"), &|switch| {
        switch["parts"]["container"]["children"] = serde_json::json!(["track", "label", "again"]);
        switch["parts"]["again"] = serde_json::json!({
            "kind": "component",
            "sizeMap": { "s": "s", "m": "m", "l": "l", "xl": "xl" }
        });
    });
    edit(components.join("switch.json"), &|switch| {
        switch["anatomy"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({ "name": "again", "component": "switch" }));
    });

    dd(&[
        "validate",
        "--visuals-path",
        visuals.to_str().unwrap(),
        "--components-path",
        components.to_str().unwrap(),
    ])
    .failure()
    .stderr(contains("SPEC-089"));
}

#[test]
fn an_expanded_item_draws_its_content_and_a_collapsed_one_does_not() {
    let items = r#"[
        {"label": "A", "content": "Body text", "isExpanded": true},
        {"label": "B", "content": "Hidden"},
        {"label": "C", "isExpanded": true}
    ]"#;
    let s = scene(&["--option", &format!("items={items}")]);
    let text = |part: &str| {
        s["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|n| n["part"] == part)
            .map(|n| n["text"].as_str().unwrap().to_string())
    };
    assert_eq!(
        text("accordion-item-1.content").as_deref(),
        Some("Body text")
    );
    assert_eq!(text("accordion-item-2.content"), None);
    assert_eq!(text("accordion-item-3.content"), None);
}

#[test]
fn a_slot_fills_string_icon_option_draws_the_default_icon() {
    let render = |options: &str| {
        let slots =
            format!(r#"{{"default":[{{"component":"action-button","options":{options}}}]}}"#);
        let out = Command::cargo_bin("design-data")
            .unwrap()
            .current_dir(repo_root())
            .args([
                "render",
                "action-group",
                "--format",
                "scene",
                "--slots",
                &slots,
            ])
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8(out.stdout).unwrap()
    };
    let with_icon = render(r#"{"icon":"calendar"}"#);
    assert_eq!(with_icon, render("{}"));
    assert!(!with_icon.contains("calendar"));
}

fn date_picker_with(with: Value) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let visuals = dir.path().join("visuals");
    std::fs::create_dir(&visuals).unwrap();
    for e in std::fs::read_dir(repo_root().join("packages/design-data/visuals")).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), visuals.join(e.file_name())).unwrap();
    }
    let file = visuals.join("date-picker.json");
    let mut recipe: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
    recipe["parts"]["in-field-button"]["with"] = with;
    std::fs::write(&file, recipe.to_string()).unwrap();
    dir
}

fn render_date_picker(dir: &tempfile::TempDir, format: &str) -> String {
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(repo_root())
        .args([
            "render",
            "date-picker",
            "--format",
            format,
            "--visuals-path",
        ])
        .arg(dir.path().join("visuals"))
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout).unwrap()
}

#[test]
fn a_nested_icon_rotation_turns_only_the_chevron() {
    let draw = |rotation: i64| {
        let dir =
            date_picker_with(serde_json::json!({"icon": "chevron", "iconRotation": rotation}));
        let scene: Value = serde_json::from_str(&render_date_picker(&dir, "scene")).unwrap();
        (scene, render_date_picker(&dir, "svg"))
    };
    let (right, right_svg) = draw(0);
    let (left, left_svg) = draw(180);
    let rotation = |s: &Value| {
        let n = s["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|n| n["part"] == "in-field-button.icon")
            .unwrap();
        (n["rotation"].as_f64(), n["icon"]["name"].clone())
    };
    assert_eq!(rotation(&right), (Some(0.0), "chevron".into()));
    assert_eq!(rotation(&left), (Some(180.0), "chevron".into()));
    // The two scenes differ in that one number and nothing else.
    let strip = |mut s: Value| {
        for n in s["nodes"].as_array_mut().unwrap() {
            if n["part"] == "in-field-button.icon" {
                n["rotation"] = Value::Null;
            }
        }
        s
    };
    assert_ne!(right, left);
    assert_eq!(strip(right), strip(left));
    assert!(!right_svg.contains("rotate("), "0 draws upright");
    let turn = left_svg
        .split("rotate(180 ")
        .nth(1)
        .expect("180 turns the icon");
    // The rotation is about the center of the icon box, so the right-pointing chevron faces left.
    let center: Vec<f64> = turn
        .split(')')
        .next()
        .unwrap()
        .split(' ')
        .map(|v| v.parse().unwrap())
        .collect();
    assert_eq!(center.len(), 2);
    assert_eq!(
        left_svg.replace(
            &format!(" transform=\"rotate(180 {} {})\"", center[0], center[1]),
            ""
        ),
        right_svg
    );
}

#[test]
fn a_nested_icon_rotation_is_not_added_to_the_part_rotation() {
    let dir = date_picker_with(serde_json::json!({"icon": true, "iconRotation": 90}));
    let plain = date_picker_with(serde_json::json!({"icon": true}));
    // The in-field button's own chevron is 90 already: 90 changes nothing, 270 does.
    assert_eq!(
        render_date_picker(&dir, "svg"),
        render_date_picker(&plain, "svg")
    );
    let up = date_picker_with(serde_json::json!({"icon": true, "iconRotation": 270}));
    assert!(render_date_picker(&up, "svg").contains("rotate(270 "));
}

#[test]
fn a_slot_fills_icon_rotation_option_changes_nothing() {
    let render = |options: &str| {
        let slots =
            format!(r#"{{"default":[{{"component":"action-button","options":{options}}}]}}"#);
        let out = Command::cargo_bin("design-data")
            .unwrap()
            .current_dir(repo_root())
            .args([
                "render",
                "action-group",
                "--format",
                "scene",
                "--slots",
                &slots,
            ])
            .output()
            .unwrap();
        assert!(out.status.success());
        String::from_utf8(out.stdout).unwrap()
    };
    let base = render("{}");
    for options in [
        r#"{"iconRotation":180}"#,
        r#"{"icon":true,"iconRotation":90}"#,
    ] {
        assert_eq!(render(options), base, "{options}");
    }
}
