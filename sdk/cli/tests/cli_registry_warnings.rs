// Copyright 2026 Adobe. All rights reserved.
//! Every command that loads a dataset reports a registry fallback once on stderr, and leaves
//! stdout alone: a dataset missing `registry/sizes.json` falls back to the embedded copy of that
//! one registry with one warning.

use assert_cmd::Command;
use std::fs;
use std::path::{Path, PathBuf};

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for e in fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        if e.file_type().unwrap().is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            fs::copy(e.path(), to.join(e.file_name())).unwrap();
        }
    }
}

/// A copy of the repo dataset, without `registry/sizes.json` when `drop_sizes`.
fn dataset(drop_sizes: bool) -> tempfile::TempDir {
    let root = tempfile::tempdir().unwrap();
    let src = repo().join("packages/design-data");
    for d in [
        "tokens",
        "components",
        "mode-sets",
        "relationships",
        "visuals",
        "behaviors",
        "fields",
        "guidelines",
        "icons",
        "registry",
    ] {
        copy_dir(&src.join(d), &root.path().join(d));
    }
    fs::copy(src.join("dataset.json"), root.path().join("dataset.json")).unwrap();
    if drop_sizes {
        fs::remove_file(root.path().join("registry/sizes.json")).unwrap();
    }
    root
}

const WARNING: &str = "warning: registry `sizes` is not in the dataset";

fn run(root: &Path, args: &[&str]) -> (String, String) {
    let suites = repo().join("packages/design-data-spec/conformance/behavior");
    let out = Command::cargo_bin("design-data")
        .unwrap()
        .current_dir(root)
        .args(args)
        .args(if args[..2] == ["behavior", "test"] {
            vec!["--suites-path", suites.to_str().unwrap()]
        } else {
            vec![]
        })
        .assert()
        .success()
        .get_output()
        .clone();
    (
        String::from_utf8(out.stdout).unwrap(),
        String::from_utf8(out.stderr).unwrap(),
    )
}

const COMMANDS: &[&[&str]] = &[
    &["status", "--path", "tokens"],
    &["status", "--path", "tokens", "--format", "json"],
    &["dump-legacy-keys", "tokens"],
    &["spec-sheet", "button", "--path", "tokens"],
    &["behavior", "test", "--all", "--behaviors-path", "behaviors"],
    &[
        "behavior",
        "graph",
        "button",
        "--behaviors-path",
        "behaviors",
    ],
    &[
        "migrate",
        "legacy-output",
        "tokens",
        "--output",
        "legacy-out",
    ],
    &["validate", "tokens"],
];

#[test]
fn each_command_prints_the_fallback_warning_once_on_stderr() {
    let root = dataset(true);
    for args in COMMANDS {
        let (stdout, stderr) = run(root.path(), args);
        assert_eq!(
            stderr.matches(WARNING).count(),
            1,
            "{args:?}: stderr was {stderr}"
        );
        assert!(!stdout.contains(WARNING), "{args:?}: warning on stdout");
    }
}

#[test]
fn json_stdout_stays_valid_json() {
    let root = dataset(true);
    for args in [
        &["status", "--path", "tokens", "--format", "json"][..],
        &["dump-legacy-keys", "tokens"],
        &["spec-sheet", "button", "--path", "tokens"],
    ] {
        let (stdout, _) = run(root.path(), args);
        serde_json::from_str::<serde_json::Value>(&stdout)
            .unwrap_or_else(|e| panic!("{args:?}: stdout is not JSON: {e}"));
    }
}

#[test]
fn a_complete_dataset_prints_no_registry_warning() {
    let root = dataset(false);
    for args in COMMANDS {
        let (_, stderr) = run(root.path(), args);
        assert!(!stderr.contains("registry `"), "{args:?}: {stderr}");
    }
}
