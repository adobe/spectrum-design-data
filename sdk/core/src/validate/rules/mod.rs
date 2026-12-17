// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

mod spec001;
mod spec002;
mod spec003;
mod spec004;
mod spec005;
mod spec006;
mod spec007;
mod spec008;
mod spec009;
mod spec010;
mod spec011;
mod spec012;
mod spec013;
mod spec014;
mod spec015;
mod spec016;
mod spec017;
mod spec018;
mod spec019;
mod spec020;
mod spec022;
mod spec023;
mod spec024;
mod spec025;
mod spec026;
mod spec028;
mod spec029;
mod spec030;
mod spec031;
mod spec032;
// SPEC-033 is a meta-rule (registry-id-cross-namespace-allowed) documented in rules.yaml
// but has no SDK implementation — it constrains validator behavior via spec prose, not data.
mod spec034;
mod spec035;
mod spec036;
mod spec037;
mod spec038;
mod spec039;
pub(crate) mod spec040;
mod spec041;
mod spec042;
mod spec043;
// SPEC-044 (dataset-structure) is a filesystem pre-pass, not a graph rule — it
// inspects the on-disk directory layout before the graph is built. See
// `crate::validate::dataset_structure` and `validate::validate_dataset`.
mod behavior_util;
pub(crate) mod color_util;
mod deviation_util;
pub mod manifest_bindings;
pub mod manifest_canonical;
pub mod manifest_extensions;
mod spec045;
mod spec046;
mod spec047;
mod spec048;
mod spec049;
mod spec050;
mod spec051;
mod spec052;
mod spec053;
mod spec054;
mod spec055;
mod spec056;
mod spec057;
mod spec058;
mod spec059;
mod spec060;
mod spec061;
mod spec062;
mod spec063;
mod spec064;
mod spec065;
mod spec066;
mod spec067;
mod spec068;
mod spec069;
mod spec070;
mod spec071;
mod spec072;
mod spec073;
mod spec074;
mod spec076;
mod spec079;
mod spec080;
mod spec081;
mod spec082;
mod spec083;
mod spec084;
mod spec085;
mod spec086;
mod spec087;
mod spec088;
mod spec089;
mod spec090;
mod spec091;
pub mod spec092;
mod spec093;
mod spec094;
mod spec095;
mod spec096;
mod spec097;
mod spec098;
mod spec099;
mod spec100;
mod spec101;
mod spec102;
mod spec103;
mod spec104;
mod spec105;
mod spec106;
mod spec107;
mod spec108;
mod spec109;
mod spec110;
mod spec111;
mod spec112;
mod spec113;
mod spec114;
mod spec115;
mod spec116;
mod spec117;
mod spec118;
mod spec119;
mod spec120;
mod spec121;
mod spec122;
mod spec123;
mod spec124;
mod spec125;
mod spec126;
mod spec127;
mod spec128;
mod spec129;
mod spec130;
mod spec131;
mod spec132;
mod spec133;
mod spec134;
mod spec135;
mod spec136;
mod spec137;
mod spec138;
mod spec139;
mod spec140;
mod visual_util;

use std::collections::HashSet;

/// Domain → `$schema` URL suffix mapping shared by SPEC-042, SPEC-043, and the
/// authoring classification validator.
/// Update this list when new token-type schemas are introduced; all consumers
/// pick up the change automatically.
pub(crate) const DOMAIN_SCHEMAS: &[(&str, &[&str])] = &[
    (
        "color",
        &["color.json", "color-set.json", "gradient-stop.json"],
    ),
    (
        "typography",
        &[
            "font-family.json",
            "font-weight.json",
            "font-style.json",
            "font-size.json",
            "typography.json",
            "multiplier.json",
        ],
    ),
    (
        "motion",
        &[
            "duration.json",
            "easing.json",
            "motion.json",
            "motion-set.json",
        ],
    ),
];

/// Returns the domain name for a token's `$schema` URL, or `None` if not a known domain type.
pub(crate) fn schema_domain(schema_url: &str) -> Option<&'static str> {
    DOMAIN_SCHEMAS
        .iter()
        .find(|(_, suffixes)| suffixes.iter().any(|s| schema_url.ends_with(s)))
        .map(|(domain, _)| *domain)
}

/// Component lookup by `name`, built once per rule invocation. Shared by
/// SPEC-019, SPEC-040, SPEC-051, SPEC-052, SPEC-053, and SPEC-054 — all of
/// which resolve a `scope.component`/`name.component` string against the
/// loaded component catalog before checking anatomy, states, or options.
pub(crate) fn component_map(
    graph: &TokenGraph,
) -> std::collections::HashMap<&str, &crate::graph::ComponentRecord> {
    graph
        .components
        .iter()
        .map(|c| (c.name.as_str(), c))
        .collect()
}

/// Declared values for `component.options.<key>.values[]`, as the set of each
/// entry's `value` string. Shared by SPEC-019 (`variant`), SPEC-040 (any option
/// key), and SPEC-053 (CTR `context.options.<key>`) — all three check that a
/// scoped value belongs to this set. Returns `None` when the option or its
/// `values[]` list is not declared (caller treats that as "no constraint").
pub(crate) fn component_option_values<'a>(
    comp: &'a crate::graph::ComponentRecord,
    key: &str,
) -> Option<std::collections::HashSet<&'a str>> {
    let declared_values = comp
        .raw
        .get("options")
        .and_then(|o| o.get(key))
        .and_then(|opt| opt.get("values"))
        .and_then(|v| v.as_array())?;

    Some(
        declared_values
            .iter()
            .filter_map(|entry| entry.get("value").and_then(|v| v.as_str()))
            .collect(),
    )
}

use crate::graph::TokenGraph;
use crate::registry::RegistryData;
use crate::report::Diagnostic;
use crate::validate::rule::{ValidationContext, ValidationRule};

/// The embedded registry data, for tests that build a context by hand.
#[cfg(test)]
fn embedded_registry() -> &'static RegistryData {
    RegistryData::embedded()
}

/// Rules that only produce findings when `--components-path` is loaded (they
/// short-circuit to a no-op otherwise). Used to downgrade component-rule errors
/// to warnings under `--components-report-only` during backlog burn-down; see
/// `ValidationReport::downgrade_rules` and bead spectrum-design-data-0jm.
pub const COMPONENT_RULE_IDS: &[&str] = &[
    "SPEC-018", "SPEC-020", "SPEC-022", "SPEC-026", "SPEC-031", "SPEC-035", "SPEC-040", "SPEC-051",
    "SPEC-052", "SPEC-053", "SPEC-054", "SPEC-064",
];

/// All default catalog rules. See packages/design-data-spec/rules/rules.yaml for the full catalog.
pub fn default_rules() -> Vec<Box<dyn ValidationRule>> {
    vec![
        Box::new(spec001::Rule),
        Box::new(spec002::Rule),
        Box::new(spec003::Rule),
        Box::new(spec004::Rule),
        Box::new(spec005::Rule),
        Box::new(spec006::Rule),
        Box::new(spec007::Rule),
        Box::new(spec008::Rule),
        Box::new(spec009::Rule),
        Box::new(spec010::Rule),
        Box::new(spec011::Rule),
        Box::new(spec012::Rule),
        Box::new(spec013::Rule),
        Box::new(spec014::Rule),
        Box::new(spec015::Rule),
        Box::new(spec016::Rule),
        Box::new(spec017::Rule),
        Box::new(spec018::Rule),
        Box::new(spec019::Rule),
        Box::new(spec020::Rule),
        Box::new(spec022::Rule),
        Box::new(spec023::Rule),
        Box::new(spec024::Rule),
        Box::new(spec025::Rule),
        Box::new(spec026::Rule),
        Box::new(spec028::Rule),
        Box::new(spec029::Rule),
        Box::new(spec030::Rule),
        Box::new(spec031::Rule),
        Box::new(spec032::Rule),
        Box::new(spec034::Rule),
        Box::new(spec035::Rule),
        Box::new(spec036::Rule),
        Box::new(spec037::Rule),
        Box::new(spec038::Rule),
        Box::new(spec039::Rule),
        Box::new(spec040::Rule),
        Box::new(spec041::Rule),
        Box::new(spec042::Rule),
        Box::new(spec043::Rule),
        Box::new(spec045::Rule),
        Box::new(spec046::Rule),
        Box::new(spec047::Rule),
        Box::new(spec048::Rule),
        Box::new(spec049::Rule),
        Box::new(spec050::Rule),
        Box::new(spec051::Rule),
        Box::new(spec052::Rule),
        Box::new(spec053::Rule),
        Box::new(spec054::Rule),
        Box::new(spec055::Rule),
        Box::new(spec056::Rule),
        Box::new(spec057::Rule),
        Box::new(spec058::Rule),
        Box::new(spec059::Rule),
        Box::new(spec060::Rule),
        Box::new(spec061::Rule),
        Box::new(spec062::Rule),
        Box::new(spec063::Rule),
        Box::new(spec064::Rule),
        Box::new(spec065::Rule),
        Box::new(spec066::Rule),
        Box::new(spec067::Rule),
        Box::new(spec068::Rule),
        Box::new(spec069::Rule),
        Box::new(spec070::Rule),
        Box::new(spec071::Rule),
        Box::new(spec072::Rule),
        Box::new(spec073::Rule),
        Box::new(spec074::Rule),
        Box::new(spec076::Rule),
        Box::new(spec079::Rule),
        Box::new(spec080::Rule),
        Box::new(spec081::Rule),
        Box::new(spec082::Rule),
        Box::new(spec083::Rule),
        Box::new(spec084::Rule),
        Box::new(spec085::Rule),
        Box::new(spec086::Rule),
        Box::new(spec087::Rule),
        Box::new(spec088::Rule),
        Box::new(spec089::Rule),
        Box::new(spec090::Rule),
        Box::new(spec091::Rule),
        Box::new(spec092::Rule),
        Box::new(spec093::Rule),
        Box::new(spec094::Rule),
        Box::new(spec095::Rule),
        Box::new(spec096::Rule),
        Box::new(spec097::Rule),
        Box::new(spec098::Rule),
        Box::new(spec099::Rule),
        Box::new(spec100::Rule),
        Box::new(spec101::Rule),
        Box::new(spec102::Rule),
        Box::new(spec103::Rule),
        Box::new(spec104::Rule),
        Box::new(spec105::Rule),
        Box::new(spec106::Rule),
        Box::new(spec107::Rule),
        Box::new(spec108::Rule),
        Box::new(spec109::Rule),
        Box::new(spec110::Rule),
        Box::new(spec111::Rule),
        Box::new(spec112::Rule),
        Box::new(spec113::Rule),
        Box::new(spec114::Rule),
        Box::new(spec115::Rule),
        Box::new(spec116::Rule),
        Box::new(spec117::Rule),
        Box::new(spec118::Rule),
        Box::new(spec119::Rule),
        Box::new(spec120::Rule),
        Box::new(spec121::Rule),
        Box::new(spec122::Rule),
        Box::new(spec123::Rule),
        Box::new(spec124::Rule),
        Box::new(spec125::Rule),
        Box::new(spec126::Rule),
        Box::new(spec127::Rule),
        Box::new(spec128::Rule),
        Box::new(spec129::Rule),
        Box::new(spec130::Rule),
        Box::new(spec131::Rule),
        Box::new(spec132::Rule),
        Box::new(spec133::Rule),
        Box::new(manifest_canonical::Rule008),
        Box::new(manifest_canonical::Rule010),
        Box::new(manifest_canonical::Rule011),
        Box::new(manifest_canonical::Rule009),
        Box::new(manifest_canonical::Rule012),
        Box::new(manifest_canonical::Rule013),
        Box::new(manifest_canonical::Rule014),
        Box::new(manifest_canonical::Rule015),
        Box::new(manifest_canonical::Rule016),
        Box::new(manifest_canonical::Rule017),
        Box::new(manifest_canonical::Rule019),
        Box::new(manifest_canonical::Rule020),
        Box::new(spec134::Rule),
        Box::new(spec135::Rule),
        Box::new(spec136::Rule),
        Box::new(spec137::Rule),
        Box::new(spec138::Rule),
        Box::new(spec139::Rule),
        Box::new(spec140::Rule),
    ]
}

/// Run every rule and collect diagnostics.
///
/// Pass `manifest` when a platform manifest document is available; rules such
/// as SPEC-039 read manifest fields and are silently no-ops when it is `None`.
pub fn run_rules(
    graph: &TokenGraph,
    naming_exceptions: &HashSet<String>,
    manifest: Option<&serde_json::Value>,
) -> Vec<Diagnostic> {
    let registry = graph.registry();
    let ctx = ValidationContext {
        graph,
        naming_exceptions,
        registry,
        manifest,
    };
    let mut out = Vec::new();
    for r in default_rules() {
        out.extend(r.validate(&ctx));
    }
    out.extend(platform_recipe_pass(
        graph,
        naming_exceptions,
        registry,
        manifest,
    ));
    out
}

/// Recipe rules that read `graph.visuals`; the second pass runs them over platform-owned recipes.
const RECIPE_RULE_IDS: &[&str] = &[
    "SPEC-060", "SPEC-061", "SPEC-062", "SPEC-063", "SPEC-066", "SPEC-067", "SPEC-068", "SPEC-069",
    "SPEC-070", "SPEC-071", "SPEC-083",
];

/// Runs the recipe rules over the platform-owned recipes against the platform-merged graph.
/// Foundation recipes were checked in the first pass, so only `Layer::Platform` records remain.
/// A no-op unless the manifest ships `extensions.visuals`.
fn platform_recipe_pass(
    graph: &TokenGraph,
    naming_exceptions: &HashSet<String>,
    registry: &RegistryData,
    manifest: Option<&serde_json::Value>,
) -> Vec<Diagnostic> {
    let Some(manifest) = manifest else {
        return vec![];
    };
    let Some(mut platform) = visual_util::platform_graph(graph, manifest) else {
        return vec![];
    };
    platform
        .visuals
        .retain(|v| v.layer == crate::graph::Layer::Platform);
    let ctx = ValidationContext {
        graph: &platform,
        naming_exceptions,
        registry,
        manifest: None,
    };
    default_rules()
        .into_iter()
        .filter(|r| RECIPE_RULE_IDS.contains(&r.id()))
        .flat_map(|r| r.validate(&ctx))
        .collect()
}

#[cfg(test)]
mod platform_recipe_pass_tests {
    use std::collections::HashSet;

    use serde_json::{json, Value};

    use super::{
        run_rules,
        visual_util::test_util::{graph, token},
    };
    use crate::graph::TokenGraph;

    fn recipe(component: &str, part: &str) -> Value {
        json!({ "component": component, "root": part, "sizeScale": { "m": 100 },
            "parts": { part: { "kind": "box", "props": {
                "height": { "token": { "property": "component-height-100" } } } } } })
    }

    fn fixture() -> TokenGraph {
        graph(
            json!({ "name": "button", "anatomy": [{ "name": "container" }],
                "options": { "size": { "type": "string", "default": "m",
                    "values": [{ "value": "m" }] } } }),
            vec![],
            vec![token(
                "h",
                json!({ "property": "component-height-100" }),
                None,
            )],
            vec![("button", recipe("button", "container"))],
        )
    }

    fn ids(manifest: Option<&Value>) -> Vec<String> {
        run_rules(&fixture(), &HashSet::new(), manifest)
            .into_iter()
            .filter_map(|d| d.rule_id)
            .filter(|id| matches!(id.as_str(), "SPEC-060" | "SPEC-079" | "SPEC-080"))
            .collect()
    }

    fn manifest(recipe: Value) -> Value {
        json!({ "platform": "fixture", "extensions": { "visuals": [
            { "file": "extensions/visuals/button.json", "recipe": recipe } ] } })
    }

    #[test]
    fn a_run_with_no_platform_recipe_reports_none_of_the_new_rules() {
        assert!(ids(None).is_empty());
        assert!(ids(Some(&json!({ "platform": "fixture" }))).is_empty());
    }

    #[test]
    fn a_replacing_recipe_is_reported_once_per_recipe() {
        assert_eq!(
            ids(Some(&manifest(recipe("button", "container")))),
            vec!["SPEC-080"]
        );
        // The foundation recipe is fine, so only the platform recipe is reported. A flaw shared by
        // both recipes is reported once per recipe (two files), which is intended.
        // A bad root and part give two distinct SPEC-060 messages, each reported once.
        let m = manifest(recipe("button", "missing"));
        let msgs: Vec<String> = run_rules(&fixture(), &HashSet::new(), Some(&m))
            .into_iter()
            .filter(|d| d.rule_id.as_deref() == Some("SPEC-060"))
            .map(|d| d.message)
            .collect();
        let unique: HashSet<&String> = msgs.iter().collect();
        assert_eq!(msgs.len(), 2, "{msgs:?}");
        assert_eq!(unique.len(), 2, "{msgs:?}");
    }
}

#[cfg(test)]
mod rules_yaml_completeness_tests {
    use std::collections::BTreeSet;

    use super::default_rules;

    const RULES_YAML: &str = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/design-data-spec/rules/rules.yaml"
    ));

    /// Ids documented in rules.yaml with no registered rule.
    const DOCUMENTED_UNREGISTERED: &[&str] = &[
        // Meta-rule for external validators; the SDK never emits it (see its note in rules.yaml).
        "SPEC-033",
        // Raised by `dataset_structure.rs` before rules run, not by a registered rule.
        "SPEC-044",
    ];

    /// No YAML crate is a direct dependency, so read the entries line by line.
    /// Each entry starts with `  - id: SPEC-NNN` and carries `    key: value` fields.
    fn parse_entries(yaml: &str) -> Vec<(String, Vec<String>)> {
        let mut out: Vec<(String, Vec<String>)> = Vec::new();
        for line in yaml.lines() {
            if let Some(id) = line.strip_prefix("  - id:") {
                out.push((id.trim().trim_matches('"').to_string(), vec!["id".into()]));
            } else if let Some(rest) = line.strip_prefix("    ") {
                if let (Some(cur), Some((key, _))) = (out.last_mut(), rest.split_once(':')) {
                    if !key.contains(' ') {
                        cur.1.push(key.to_string());
                    }
                }
            }
        }
        out
    }

    fn id_line_count(yaml: &str) -> usize {
        yaml.lines()
            .filter(|l| l.trim().starts_with("- id:"))
            .count()
    }

    fn entries() -> Vec<(String, Vec<String>)> {
        let entries = parse_entries(RULES_YAML);
        assert_eq!(
            entries.len(),
            id_line_count(RULES_YAML),
            "parser dropped rules.yaml entries (indent changed?)"
        );
        entries
    }

    #[test]
    fn parser_detects_a_dropped_entry() {
        let yaml = "rules:\n  - id: SPEC-001\n    name: a\n    - id: SPEC-002\n      name: b\n";
        assert_eq!(id_line_count(yaml), 2);
        assert_eq!(parse_entries(yaml).len(), 1);
    }

    #[test]
    fn registered_rules_and_rules_yaml_agree() {
        let registered: BTreeSet<String> =
            default_rules().iter().map(|r| r.id().to_string()).collect();
        let documented: BTreeSet<String> = entries().into_iter().map(|(id, _)| id).collect();
        let allowed: BTreeSet<String> = DOCUMENTED_UNREGISTERED
            .iter()
            .map(|s| s.to_string())
            .collect();

        let missing_entry: Vec<_> = registered.difference(&documented).collect();
        let missing_rule: Vec<_> = documented
            .difference(&registered)
            .filter(|id| !allowed.contains(*id))
            .collect();
        let stale_allow: Vec<_> = allowed.intersection(&registered).collect();
        assert!(
            missing_entry.is_empty() && missing_rule.is_empty() && stale_allow.is_empty(),
            "registered but missing from rules.yaml: {missing_entry:?}; \
             in rules.yaml but not registered (and not allow-listed): {missing_rule:?}; \
             allow-listed but now registered: {stale_allow:?}"
        );
    }

    #[test]
    fn rules_yaml_entries_have_required_fields() {
        let entries = entries();
        assert!(!entries.is_empty(), "no entries parsed from rules.yaml");
        for (id, keys) in entries {
            for required in ["name", "severity", "introduced_in"] {
                assert!(
                    keys.iter().any(|k| k == required),
                    "rules.yaml entry {id} lacks `{required}`"
                );
            }
        }
    }
}
