// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! Legacy name generation and parsing for the name-object ↔ kebab-case roundtrip.
//!
//! The **canonical generation order** for a legacy token name is driven by the field
//! catalog (`packages/design-data/fields/*.json`, `serialization.position` order).
//! For tokens with decomposed taxonomy fields the effective order is:
//!
//! ```text
//! {variant?}-{component?}-{structure?}-{substructure?}-{anatomy?}-{object?}
//! -{script?}-{family?}-{emphasis?}-{property}-{orientation?}-{position?}-{size?}
//! -{density?}-{shape?}-{state?}-{alignment?}-{qualifier?}-{role?}
//! ```
//!
//! Registry ids are expanded to their `tokenName` long-forms before joining
//! (e.g. `size: "xl"` → `"extra-large"`), mirroring the JS `serialize()` in
//! `tools/token-mapping-analyzer/src/decomposer.js`.
//!
//! Mode-set fields (`colorScheme`, `scale`, `contrast`), the color-domain field
//! (`colorFamily`, `colorRole`), and `scaleIndex` are excluded from the general key.
//! Color-palette tokens have their own path: `{variant?}-{colorFamily}-{scaleIndex?}`.
//! `weight`/`style` (CSS font-weight/font-style values) remain excluded pending their
//! own decomposition pass — only `script`/`family`/`emphasis` are enabled so far.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::LazyLock;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// Well-known interactive / semantic state words that may appear as the
/// trailing segment(s) of a legacy token name.
static STATE_WORDS: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    [
        "default",
        "hover",
        "down",
        "focus",
        "selected",
        "disabled",
        "key-focus",
        "emphasized",
        "error",
        "invalid",
        "active",
        "open",
        "closed",
        "indeterminate",
        "keyboard-focus",
    ]
    .into_iter()
    .collect()
});

/// Context variant words (`category: "context"` in `variants.json`) that may appear
/// as the leading segment of a legacy key, ahead of `component` — e.g.
/// `inverse-icon-color`. These are the only variants naming-aware since they're the
/// only ones observed to precede `component` in a flat legacy key; other variant
/// categories (emphasis, semantic, color) don't currently appear in this position.
static VARIANT_WORDS: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    ["inverse", "static", "over-background"]
        .into_iter()
        .collect()
});

/// Structured identity extracted from (or mapped to) a legacy kebab-case key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NameObject {
    pub property: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub component: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub variant: Option<String>,
    /// Ordered array of atomic state ids (Proposal 006). A compound state lists
    /// the mode-state before the interaction-state, e.g. `["selected", "hover"]`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<Vec<String>>,
}

/// Generate the canonical legacy name from a [`NameObject`].
///
/// Rules:
/// 1. If `variant` is present, emit `{variant}-` first (leads `component`, mirroring
///    the field-catalog serialization order in `extract_legacy_key`).
/// 2. If `component` is present, emit `{component}-`.
/// 3. Always emit `{property}`.
/// 4. If `state` is present, append each ordered element as `-{state}`.
pub fn generate_legacy_name(obj: &NameObject) -> String {
    let mut parts: Vec<&str> = Vec::new();
    if let Some(v) = &obj.variant {
        parts.push(v);
    }
    if let Some(c) = &obj.component {
        parts.push(c);
    }
    parts.push(&obj.property);
    if let Some(states) = &obj.state {
        parts.extend(states.iter().map(String::as_str));
    }
    parts.join("-")
}

/// Attempt to decompose a legacy key into a [`NameObject`].
///
/// `component_hint` comes from the legacy JSON body's `"component"` field when
/// present and is trusted for stripping the prefix.
///
/// A known context-variant word (see [`VARIANT_WORDS`]) leading the key is stripped
/// first, since it's ordered before `component` in the legacy key. The component
/// prefix is then stripped from what remains. Finally the trailing segment is
/// checked for a known state word; everything else becomes `property`.
pub fn parse_legacy_name(key: &str, component_hint: Option<&str>) -> NameObject {
    let (variant, rest) = strip_leading_variant(key);

    let remainder = match component_hint {
        Some(c) if rest.starts_with(c) && rest.get(c.len()..c.len() + 1) == Some("-") => {
            &rest[c.len() + 1..]
        }
        _ => rest,
    };

    let (property, state) = split_trailing_state(remainder);

    NameObject {
        property: property.to_string(),
        component: component_hint.map(str::to_string),
        variant: variant.map(str::to_string),
        state: state.map(|s| vec![s.to_string()]),
    }
}

/// Strip a known leading context-variant segment (e.g. `"inverse-"`) from `key`.
///
/// Returns `(Some(variant), remainder)` when found, else `(None, key)` unchanged.
fn strip_leading_variant(key: &str) -> (Option<&str>, &str) {
    for &v in VARIANT_WORDS.iter() {
        if let Some(rest) = key.strip_prefix(v) {
            if let Some(rest) = rest.strip_prefix('-') {
                return (Some(v), rest);
            }
        }
    }
    (None, key)
}

/// Split a remainder string into `(property, Option<state>)` by checking
/// whether the last hyphen-delimited segment is a known state word.
///
/// Compound states like `key-focus` are two raw segments that form a single
/// state token; we try the two-segment suffix first.
fn split_trailing_state(s: &str) -> (&str, Option<&str>) {
    // Try two-segment compound states first (e.g., "key-focus", "keyboard-focus").
    if let Some(pos) = s.rmatch_indices('-').nth(1) {
        let candidate = &s[pos.0 + 1..];
        if STATE_WORDS.contains(candidate) {
            let prop = &s[..pos.0];
            if !prop.is_empty() {
                return (prop, Some(candidate));
            }
        }
    }

    // Try single-segment state.
    if let Some(pos) = s.rfind('-') {
        let candidate = &s[pos + 1..];
        if STATE_WORDS.contains(candidate) {
            let prop = &s[..pos];
            if !prop.is_empty() {
                return (prop, Some(candidate));
            }
        }
    }

    (s, None)
}

/// Resolve the legacy `component` metadata value for a name object.
///
/// Legacy output hoists `name.component` to an outer `component` field (see
/// `legacy::build_flat_entry` / `legacy::convert_set`). Icon-family tokens carry
/// `icon` instead of `component`; this expands the short registry id through
/// `tokenName` (e.g. `"add"` → `"add-icon"`) so published legacy output is
/// unaffected by the field rename. Returns `None` when neither field is present.
///
/// This duplicates the "prefer `component`, else expand `icon` via `tokenName`"
/// logic in the owner computation inside [`extract_legacy_key`]'s color-domain
/// branch — the two aren't wired together because one produces key *segments*
/// and the other an outer metadata *field*. Keep them in sync if either's
/// fallback behavior changes.
pub fn resolve_owner_component(name: &Map<String, Value>) -> Option<String> {
    resolve_owner_component_in(crate::registry::RegistryData::embedded(), name)
}

/// [`resolve_owner_component`] reading the icon long forms from `registry`.
pub fn resolve_owner_component_in(
    registry: &crate::registry::RegistryData,
    name: &Map<String, Value>,
) -> Option<String> {
    if let Some(c) = name.get("component").and_then(|v| v.as_str()) {
        return Some(c.to_string());
    }
    let icon = name.get("icon").and_then(|v| v.as_str())?;
    Some(
        registry
            .token_name("icon", icon)
            .unwrap_or(icon)
            .to_string(),
    )
}

/// Extract the canonical legacy kebab-case key from a cascade `name` value.
///
/// Handles two name forms:
///
/// * **String** (SPEC-017 escape hatch): the string *is* the legacy key.
/// * **Object**: reconstructed by domain-aware rules:
///   - *Color-domain* (name has `colorFamily`):
///     `{variant?}-{colorFamily}-{scaleIndex?}` — `property` is implicit ("color") and not
///     serialized in the legacy key.
///   - *General* (all other tokens): uses [`generate_legacy_name`] which produces
///     `{component?}-{property}-{state?}`. For thin-format cascade tokens where
///     `property` already contains the full legacy key (possibly with component prefix),
///     the result equals `property` directly.
///
/// Returns `None` only when the name is not a recognized shape (neither string nor object
/// with a `property` field).
pub fn extract_legacy_key(name_val: &Value) -> Option<String> {
    extract_legacy_key_in(crate::registry::RegistryData::embedded(), name_val)
}

/// [`extract_legacy_key`] reading registry long forms from `registry`.
pub fn extract_legacy_key_in(
    registry: &crate::registry::RegistryData,
    name_val: &Value,
) -> Option<String> {
    // String escape hatch: the string IS the legacy key.
    if let Some(s) = name_val.as_str() {
        return Some(s.to_string());
    }

    let name: &Map<String, Value> = name_val.as_object()?;

    // `legacyKey` escape hatch: pins the exact flat key written to legacy output,
    // independent of the rest of the (fully decomposed) `name` object. Use this when
    // correcting/extending a token's cascade decomposition (e.g. adding `variant`) would
    // otherwise change the key in the published legacy package.
    if let Some(lk) = name.get("legacyKey").and_then(|v| v.as_str()) {
        return Some(lk.to_string());
    }

    // Color-domain serialization — two sub-cases distinguished by owner presence.
    // `owner` is `component`, or `icon` for icon-family tokens (the two are
    // mutually exclusive — a name object never carries both).
    //
    //   Palette ramp (no owner): {variant?}-{colorFamily}-{scaleIndex?}
    //   `property` ("color") is implicit and omitted from the key.
    //   e.g. {colorFamily:"blue", scaleIndex:100} → "blue-100"
    //
    //   Semantic ramp (no owner, colorRole not colorFamily): unlike the hue ramp
    //   above, `property` ("color") is NOT implicit — the legacy key spells it out
    //   (e.g. "accent-color-100", not "accent-100") because these role names
    //   ("accent", "informative", …) collide with plain words elsewhere, so the
    //   literal "color" segment disambiguates. {colorRole}-color-{scaleIndex?}
    //   e.g. {colorRole:"accent", property:"color", scaleIndex:100} → "accent-color-100"
    //
    //   Owner color (owner + colorFamily and/or colorRole):
    //   {owner}-{property}-{colorFamily?}-{colorRole?}-{state?}
    //   `property` is always "color". Explicit ordering avoids the position-walk trap
    //   where state@12 < colorFamily@17 would produce the wrong segment order.
    //   `icon` is expanded through its registry `tokenName` (e.g. "checkmark" →
    //   "checkmark-icon") the same way the general position-walk path expands ids.
    //   e.g. {icon:"icon", property:"color", colorFamily:"blue", colorRole:"primary",
    //         state:"default"} → "icon-color-blue-primary-default"
    let color_family = name.get("colorFamily").and_then(|v| v.as_str());
    let color_role = name.get("colorRole").and_then(|v| v.as_str());
    let component = name.get("component").and_then(|v| v.as_str());
    let icon = name.get("icon").and_then(|v| v.as_str());
    let owner = component.or(icon).map(|v| {
        if component.is_some() {
            v.to_string()
        } else {
            registry.token_name("icon", v).unwrap_or(v).to_string()
        }
    });

    if let Some(cf) = color_family {
        // Guarded on color_role.is_none() too: a hue (color-families.json) and a
        // role (color-roles.json) are disjoint registries today, so a name object
        // never carries both — but if that ever changed, falling through to the
        // more specific semantic-ramp branch below is safer than silently
        // dropping colorRole.
        if owner.is_none() && color_role.is_none() {
            // Palette ramp: no owner, property implicit.
            let mut parts: Vec<String> = Vec::new();
            if let Some(v) = name.get("variant").and_then(|v| v.as_str()) {
                parts.push(v.to_string());
            }
            parts.push(cf.to_string());
            if let Some(i) = name.get("scaleIndex").and_then(|v| v.as_i64()) {
                parts.push(i.to_string());
            }
            return Some(parts.join("-"));
        }
    }

    if let Some(cr) = color_role {
        if owner.is_none() && name.get("property").and_then(|v| v.as_str()) == Some("color") {
            // Semantic ramp: no owner, property explicit (see comment above).
            let mut parts: Vec<String> = vec![cr.to_string(), "color".to_string()];
            if let Some(i) = name.get("scaleIndex").and_then(|v| v.as_i64()) {
                parts.push(i.to_string());
            }
            return Some(parts.join("-"));
        }
    }

    // Owner color: owner present AND at least one of colorFamily/colorRole.
    if owner.is_some() && (color_family.is_some() || color_role.is_some()) {
        let property = name.get("property").and_then(|v| v.as_str())?;
        let mut parts: Vec<String> = Vec::new();
        parts.push(owner.unwrap());
        parts.push(property.to_string());
        if let Some(cf) = color_family {
            parts.push(cf.to_string());
        }
        if let Some(cr) = color_role {
            parts.push(cr.to_string());
        }
        if let Some(states) = name.get("state").and_then(|v| v.as_array()) {
            parts.extend(states.iter().filter_map(|s| s.as_str()).map(str::to_string));
        }
        return Some(parts.join("-"));
    }

    let property = name.get("property").and_then(|v| v.as_str())?;

    // Icon (non-color) domain: an icon-family token without colorFamily/colorRole
    // (the owner-color branch above didn't apply). Unlike `component`, whose legacy
    // values already match the registry id, `icon` registry ids are the short form
    // (e.g. "add") and expand through `tokenName` to the long form used in legacy
    // keys ("add-icon"). Explicit branch — like the color and space-between cases
    // above — since `icon`'s position (100) sits after `property` in the catalog,
    // so the generic position-walk below can't express the required leading order.
    // e.g. {icon:"add", property:"size-100"} → "add-icon-size-100"
    // (equivalently, once scaleIndex is split out: {icon:"add", property:"size",
    // scaleIndex:100} → "add-icon-size-100")
    //
    // Thin-format check mirrors the `component` case just below: some tokens store
    // the full legacy key in `property` already (e.g. property:"icon-color-disabled-
    // primary", icon:"icon"), with `icon` duplicated as a metadata annotation only.
    // Prepending the owner there would double the prefix.
    //
    // Excluded when property is "space-between": an icon-family space-between
    // endpoint (e.g. {property:"space-between", to:"icon", icon:"alert"}) is
    // handled by the space-between branch below, which folds `icon` into the
    // `from`/`to` connective instead of prefixing it as an owner.
    if let Some(ic) = icon.filter(|_| property != "space-between") {
        let ic_expanded = registry.token_name("icon", ic).unwrap_or(ic);
        let is_thin =
            property.starts_with(ic_expanded) && property[ic_expanded.len()..].starts_with('-');
        if is_thin {
            return Some(property.to_string());
        }
        let mut parts: Vec<String> = vec![ic_expanded.to_string(), property.to_string()];
        if let Some(i) = name.get("scaleIndex").and_then(|v| v.as_i64()) {
            parts.push(i.to_string());
        }
        if let Some(states) = name.get("state").and_then(|v| v.as_array()) {
            parts.extend(states.iter().filter_map(|s| s.as_str()).map(str::to_string));
        }
        return Some(parts.join("-"));
    }

    // Thin-format detection: `property` already begins with `{component}-`.
    // In the thin cascade format the full legacy key is stored in `property`; component is
    // duplicated as a metadata annotation only. Using `generate_legacy_name` would double
    // the prefix, so we return `property` directly.
    // `property[c.len()..].starts_with('-')` is idiomatic and avoids the byte-boundary
    // concern of a range index when `c` contains a multibyte character.
    let is_thin =
        component.is_some_and(|c| property.starts_with(c) && property[c.len()..].starts_with('-'));

    if is_thin {
        return Some(property.to_string());
    }

    // Space-between (gap) domain: property is the literal term "space-between" and the
    // real endpoints live in the paired `from`/`to` fields (both excludeFromLegacyKey).
    // The legacy key reconstructs the connective form `{from}-to-{to}` in property's slot
    // (position 6) — an explicit branch, like the color branches above, because the
    // generic position-walk below can't express a joining `-to-` between two field values.
    // e.g. {component:"accordion", property:"space-between", from:"bottom", to:"handle",
    //       size:"xl", state:"hover"} → "accordion-bottom-to-handle-extra-large-hover"
    //
    // An icon-family endpoint is stored as the generic anatomy term "icon" plus a
    // separate `icon` field (e.g. {from:"field-top", to:"icon", icon:"alert"}) rather
    // than a literal endpoint of its own — expand it via the `icon` field instead of
    // the (nonexistent) "to"/"from" registry, mirroring JS decomposer.js's serialize().
    if property == "space-between" {
        let from = name.get("from").and_then(|v| v.as_str());
        let to = name.get("to").and_then(|v| v.as_str());
        if let (Some(f), Some(t)) = (from, to) {
            let catalog = crate::registry::FieldCatalog::embedded();
            let mut parts: Vec<String> = Vec::new();

            for entry in catalog.entries_by_position() {
                if entry.exclude_from_legacy_key {
                    continue;
                }
                if entry.name == "icon" && (f == "icon" || t == "icon") {
                    continue; // already folded into the from/to connective below
                }
                if entry.name == "property" {
                    let f_expanded = if f == "icon" {
                        icon.and_then(|i| registry.token_name("icon", i))
                            .unwrap_or(f)
                    } else {
                        registry.token_name("from", f).unwrap_or(f)
                    };
                    let t_expanded = if t == "icon" {
                        icon.and_then(|i| registry.token_name("icon", i))
                            .unwrap_or(t)
                    } else {
                        registry.token_name("to", t).unwrap_or(t)
                    };
                    parts.push(format!("{f_expanded}-to-{t_expanded}"));
                    continue;
                }
                // `state` (Proposal 006) is an ordered array of atomic ids, not a
                // single string like every other catalog field.
                if entry.name == "state" {
                    if let Some(states) = name.get("state").and_then(|v| v.as_array()) {
                        for s in states.iter().filter_map(|v| v.as_str()) {
                            let expanded = registry.token_name("state", s).unwrap_or(s);
                            parts.push(expanded.to_string());
                        }
                    }
                    continue;
                }
                if let Some(v) = name.get(entry.name).and_then(|v| v.as_str()) {
                    let expanded = registry.token_name(entry.name, v).unwrap_or(v);
                    parts.push(expanded.to_string());
                }
            }

            // dsi.6: scaleIndex can be split out of a space-between token's fused
            // property (e.g. "field-edge-to-disclosure-icon-100"); scaleIndex is
            // excludeFromLegacyKey so the loop above skips it like every other
            // branch — append it explicitly, mirroring the general-domain append
            // below and JS decomposer.js's space-between serialize branch.
            if let Some(i) = name.get("scaleIndex").and_then(|v| v.as_i64()) {
                parts.push(i.to_string());
            }

            if parts.is_empty() {
                return None;
            }
            return Some(parts.join("-"));
        }
    }

    // Decomposed/general format: walk the field catalog in serialization-position order,
    // expanding registry ids to their tokenName long-forms (e.g. size:"xl" → "extra-large").
    // Mirrors the JS serialize() in tools/token-mapping-analyzer/src/decomposer.js.
    //
    // Fields marked `excludeFromLegacyKey: true` in their packages/design-data/fields/*.json
    // declaration are skipped. Exclusion is opt-in — a new catalog field is NOT emitted into
    // the legacy key unless it explicitly opts in by omitting the flag (default false). This
    // replaced the prior opt-out SKIP const (ye1.9).
    //
    // Currently excluded fields, grouped by reason (see each field's JSON for per-field notes):
    //   Mode-set selectors (not part of the legacy name): colorScheme, scale, contrast
    //   Color-domain (handled by color-domain branch above): colorFamily, colorRole
    //   Integer scale (walked positionally would double-emit vs. the explicit append
    //     below, since scaleIndex has no fixed catalog position of its own): scaleIndex
    //
    // `structure` used to be excluded on the (mistaken) assumption that its value was
    // always already embedded in `property`. An audit found 138/138 tokens carrying both
    // `structure` and a pinned `legacyKey` include the structure word in that key — the
    // exclusion silently dropped it for the handful of tokens (banner/list gap+padding
    // in layout.tokens.json) that had no pinned `legacyKey` to mask the bug. Re-enabled
    // (dsi.structure-legacy-key); see packages/design-data/fields/structure.json.
    //
    // `weight` and `style` (dsi.2.7) joined Phase D decomposition like `size`: their
    // qualifier segment (e.g. "bold" in `bold-font-weight`) no longer sorts adjacent to
    // `property` in serialization order, so the stripped `property` alone won't
    // roundtrip — each affected token pins an explicit `legacyKey` (naming.rs escape
    // hatch above) rather than leaving the qualifier fused into `property`.
    //
    // `family` and `emphasis` (typography-scoped, positions 6/7 — before `property` so
    // e.g. cjk-strong-font-weight serializes as family:"cjk" + emphasis:"strong" +
    // property:"font-weight") were enabled for the pur/typography decomposition pass.

    general_domain_key(registry, name, None)
}

/// Mode-set selector fields: they pick the context (color scheme, platform scale,
/// contrast) a token value belongs to, not the token's name.
const MODE_SET_FIELDS: [&str; 3] = ["colorScheme", "scale", "contrast"];

/// Format the structured name object as a kebab string: every populated name field,
/// in field-catalog `serialization.position` order, joined with `-`.
///
/// Unlike [`extract_legacy_key`] this has no legacy special cases: a pinned
/// `legacyKey`, `excludeFromLegacyKey`, thin-format `property` and the color and
/// space-between branches are all ignored, so `colorFamily`, `colorRole`, `from`,
/// `to`, `scaleIndex` and `referenceScaleIndex` all appear. Registry ids expand to
/// their `tokenName` long form (`xl` -> `extra-large`). Mode-set selectors
/// (`colorScheme`, `scale`, `contrast`) are the token's context, not its name, and are
/// left out; two tokens may differ only by them.
///
/// `referenceScaleIndex` (a step in another scale) is written `reference-{n}` so it cannot
/// read as the token's own `scaleIndex`.
///
/// The one omission is lossless: a `scaleIndex` already spelled as the trailing
/// segment of `property` (`font-size-100` with `scaleIndex: 100`) is not repeated.
///
/// A string name is returned as is. Returns `None` for an object with no usable field.
pub fn format_structured_name(name_val: &Value) -> Option<String> {
    format_structured_name_in(crate::registry::RegistryData::embedded(), name_val)
}

/// [`format_structured_name`] reading registry long forms from `registry`.
pub fn format_structured_name_in(
    registry: &crate::registry::RegistryData,
    name_val: &Value,
) -> Option<String> {
    if let Some(s) = name_val.as_str() {
        return Some(s.to_string());
    }
    let name = name_val.as_object()?;
    let catalog = crate::registry::FieldCatalog::embedded();
    let property = name.get("property").and_then(Value::as_str);
    let mut segments: Vec<String> = Vec::new();
    for entry in catalog.entries_by_position() {
        if MODE_SET_FIELDS.contains(&entry.name) {
            continue;
        }
        match name.get(entry.name) {
            Some(Value::String(v)) => {
                segments.push(registry.token_name(entry.name, v).unwrap_or(v).to_string());
            }
            Some(Value::Array(items)) => {
                for v in items.iter().filter_map(Value::as_str) {
                    segments.push(registry.token_name(entry.name, v).unwrap_or(v).to_string());
                }
            }
            Some(Value::Number(n)) => {
                let digits = n.to_string();
                let repeated = entry.name == "scaleIndex"
                    && property.is_some_and(|p| {
                        p.strip_suffix(digits.as_str())
                            .is_some_and(|rest| rest.ends_with('-'))
                    });
                if entry.name == "referenceScaleIndex" {
                    // An index into ANOTHER scale: the bare number would read as this
                    // token's own `scaleIndex` (`line-height` + 100 vs `line-height-100`).
                    segments.push("reference".to_string());
                }
                if !repeated {
                    segments.push(digits);
                }
            }
            _ => {}
        }
    }
    if segments.is_empty() {
        None
    } else {
        Some(segments.join("-"))
    }
}

/// Manifest `formatting` config (`manifest.schema.json#/properties/formatting`) —
/// rules for serializing a structured name object into a platform-specific token
/// name string. `None` fields fall back to the legacy-key defaults (catalog
/// position order, kebab-case, `-` delimiter, no abbreviations).
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct FormattingConfig {
    #[serde(
        default,
        rename = "conceptOrder",
        skip_serializing_if = "Option::is_none"
    )]
    pub concept_order: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub casing: Option<Casing>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delimiter: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub abbreviations: Option<HashMap<String, String>>,
    /// Literal string prepended to the fully-formatted name, after casing/
    /// delimiter are applied and unaffected by either (e.g. CSS custom
    /// property conventions like `--spectrum-`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prefix: Option<String>,
}

/// Casing style for a manifest-formatted token name (`manifest.schema.json`
/// `formatting.casing` enum — values match the schema strings verbatim).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub enum Casing {
    #[serde(rename = "kebab-case")]
    KebabCase,
    #[serde(rename = "snake_case")]
    SnakeCase,
    #[serde(rename = "camelCase")]
    CamelCase,
    #[serde(rename = "PascalCase")]
    PascalCase,
    #[serde(rename = "SCREAMING_SNAKE_CASE")]
    ScreamingSnakeCase,
}

/// Format a name object into a platform-specific token name string per a manifest
/// `formatting` config (SPEC formatting; `packages/design-data-spec/spec/manifest.md`).
///
/// ponytail: only reformats the general/decomposed domain (the same branch
/// `extract_legacy_key` falls through to below) — a token whose name hits an
/// earlier special-cased branch (color-domain, icon, space-between, thin-format,
/// or an explicit `legacyKey` pin) has no defined per-platform reformatting and is
/// returned via its ordinary legacy key unchanged. Upgrade path: give those
/// branches conceptOrder-aware handling if a platform needs it.
pub fn format_name(name_val: &Value, config: &FormattingConfig) -> Option<String> {
    format_name_in(crate::registry::RegistryData::embedded(), name_val, config)
}

/// [`format_name`] reading registry long forms from `registry`.
pub fn format_name_in(
    registry: &crate::registry::RegistryData,
    name_val: &Value,
    config: &FormattingConfig,
) -> Option<String> {
    let Value::Object(name) = name_val else {
        return extract_legacy_key_in(registry, name_val);
    };
    // Re-run the same early special-case detection extract_legacy_key uses: if it
    // wouldn't fall through to the general-domain branch for this name, formatting
    // has no defined behavior here — reuse its unformatted result.
    let general = general_domain_key(registry, name, None);
    let legacy = extract_legacy_key_in(registry, name_val);
    if general != legacy {
        return legacy;
    }
    general_domain_key(registry, name, Some(config))
}

/// The decomposed/general-domain legacy-key walk, optionally reformatted per a
/// manifest `formatting` config. `config: None` reproduces `extract_legacy_key`'s
/// exact historical output (catalog position order, kebab-case, `-` delimiter).
fn general_domain_key(
    registry: &crate::registry::RegistryData,
    name: &Map<String, Value>,
    config: Option<&FormattingConfig>,
) -> Option<String> {
    let catalog = crate::registry::FieldCatalog::embedded();
    let abbreviations = config.and_then(|c| c.abbreviations.as_ref());
    let abbreviate = |value: &str| -> String {
        abbreviations
            .and_then(|m| m.get(value))
            .cloned()
            .unwrap_or_else(|| value.to_string())
    };

    let mut segments: Vec<String> = Vec::new();
    for field in ordered_field_names(catalog, config) {
        // `state` (Proposal 006) is an ordered array of atomic ids, not a single
        // string like every other catalog field — walk its elements in order.
        if field == "state" {
            if let Some(states) = name.get("state").and_then(|v| v.as_array()) {
                for s in states.iter().filter_map(|v| v.as_str()) {
                    let expanded = registry.token_name("state", s).unwrap_or(s);
                    segments.push(abbreviate(expanded));
                }
            }
            continue;
        }
        // dsi.6: general-domain tokens (e.g. avatar-group-size-100, spacing-100,
        // border-width-100) can also have scaleIndex split out of `property`.
        // scaleIndex has no catalog position of its own — `ordered_field_names`
        // appends it last unless a `formatting.conceptOrder` places it explicitly.
        if field == "scaleIndex" {
            if let Some(i) = name.get("scaleIndex").and_then(|v| v.as_i64()) {
                segments.push(i.to_string());
            }
            continue;
        }
        if let Some(v) = name.get(field.as_str()).and_then(|v| v.as_str()) {
            // Expand short id to long-form tokenName (e.g. "xl" → "extra-large");
            // fall back to the raw value when no expansion is defined.
            let expanded = registry.token_name(&field, v).unwrap_or(v);
            segments.push(abbreviate(expanded));
        }
    }

    if segments.is_empty() {
        return None;
    }

    match config {
        None => Some(segments.join("-")),
        Some(cfg) => {
            let casing = cfg.casing.unwrap_or(Casing::KebabCase);
            let default_delimiter = if casing == Casing::SnakeCase {
                "_"
            } else {
                "-"
            };
            let delimiter = cfg.delimiter.as_deref().unwrap_or(default_delimiter);
            // Abbreviations and registry expansions can themselves be multi-word
            // (e.g. "extra-large"); flatten to individual words before casing so
            // camelCase/PascalCase capitalize every word, not just each segment.
            let words: Vec<String> = segments
                .iter()
                .flat_map(|s| s.split('-').map(str::to_string))
                .collect();
            let formatted = apply_casing(&words, casing, delimiter);
            Some(match &cfg.prefix {
                Some(prefix) => format!("{prefix}{formatted}"),
                None => formatted,
            })
        }
    }
}

/// Build the field-name walk order: `conceptOrder` first (deduplicated), then any
/// remaining non-excluded catalog fields in `serialization.position` order, then
/// `scaleIndex` last unless `conceptOrder` already placed it.
fn ordered_field_names(
    catalog: &crate::registry::FieldCatalog,
    config: Option<&FormattingConfig>,
) -> Vec<String> {
    let mut order: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    if let Some(concept_order) = config.and_then(|c| c.concept_order.as_ref()) {
        for field in concept_order {
            // A manifest can't reintroduce a field the catalog marks
            // `excludeFromLegacyKey` (e.g. `colorFamily`, `scale`) — same
            // exclusion the fallback loop below and the `space-between` branch
            // in `extract_legacy_key` already honor. `scaleIndex` is exempt: it
            // carries that flag too, but has no catalog position of its own and
            // is deliberately placeable via `conceptOrder` (see the
            // `field == "scaleIndex"` special case in `general_domain_key`).
            if field != "scaleIndex"
                && catalog
                    .get(field)
                    .is_some_and(|e| e.exclude_from_legacy_key)
            {
                continue;
            }
            if seen.insert(field.clone()) {
                order.push(field.clone());
            }
        }
    }

    for entry in catalog.entries_by_position() {
        if entry.exclude_from_legacy_key {
            continue;
        }
        if seen.insert(entry.name.to_string()) {
            order.push(entry.name.to_string());
        }
    }

    if seen.insert("scaleIndex".to_string()) {
        order.push("scaleIndex".to_string());
    }

    order
}

/// Apply a casing style to an already-tokenized word list.
fn apply_casing(words: &[String], casing: Casing, delimiter: &str) -> String {
    match casing {
        Casing::KebabCase | Casing::SnakeCase => words.join(delimiter),
        Casing::ScreamingSnakeCase => words
            .iter()
            .map(|w| w.to_uppercase())
            .collect::<Vec<_>>()
            .join(delimiter),
        Casing::CamelCase => words
            .iter()
            .enumerate()
            .map(|(i, w)| {
                if i == 0 {
                    w.to_lowercase()
                } else {
                    capitalize(w)
                }
            })
            .collect(),
        Casing::PascalCase => words.iter().map(|w| capitalize(w)).collect(),
    }
}

/// Uppercase a word's first character, lowercase the rest.
fn capitalize(word: &str) -> String {
    let mut chars = word.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + &chars.as_str().to_lowercase(),
        None => String::new(),
    }
}

/// An entry in the naming-exceptions.json allowlist.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NamingException {
    pub token: String,
    pub file: String,
    pub category: String,
    pub reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub suggested: Option<String>,
}

/// Top-level shape of the exceptions file.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NamingExceptionsFile {
    #[serde(rename = "$schema", skip_serializing_if = "Option::is_none")]
    pub schema: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub exceptions: Vec<NamingException>,
}

impl NamingExceptionsFile {
    pub fn load(path: &Path) -> Result<Self, crate::CoreError> {
        let text = std::fs::read_to_string(path)?;
        let file: Self = serde_json::from_str(&text)?;
        Ok(file)
    }

    pub fn token_set(&self) -> HashSet<String> {
        self.exceptions.iter().map(|e| e.token.clone()).collect()
    }
}

/// Overlay a platform manifest's `extensions.namingExceptions.{add,remove}` onto
/// a base naming-exceptions set, returning a new owned set. `remove` is applied
/// before `add`, so a manifest that lists the same name in both ends up with it
/// present (add wins) rather than silently dropped.
///
/// A no-op clone of `base` when `manifest` is absent or carries no
/// `extensions.namingExceptions` key.
pub fn apply_naming_exceptions_overlay(
    base: &HashSet<String>,
    manifest: Option<&serde_json::Value>,
) -> HashSet<String> {
    let mut set = base.clone();
    let Some(overlay) = manifest
        .and_then(|m| m.get("extensions"))
        .and_then(|e| e.get("namingExceptions"))
    else {
        return set;
    };
    if let Some(remove) = overlay.get("remove").and_then(|v| v.as_array()) {
        for name in remove.iter().filter_map(|v| v.as_str()) {
            set.remove(name);
        }
    }
    if let Some(add) = overlay.get("add").and_then(|v| v.as_array()) {
        for name in add.iter().filter_map(|v| v.as_str()) {
            set.insert(name.to_string());
        }
    }
    set
}

/// Check whether `key` roundtrips through parse → generate **and** that no
/// state word is embedded inside the `property` portion (which would indicate
/// the legacy name has state in a non-canonical position).
pub fn roundtrips(key: &str, component_hint: Option<&str>) -> bool {
    let obj = parse_legacy_name(key, component_hint);
    if generate_legacy_name(&obj) != key {
        return false;
    }
    !has_embedded_state(&obj.property)
}

/// Returns `true` when the property string contains a known state word as a
/// hyphen-delimited segment in a non-trailing position, indicating the
/// legacy name encoded state before property.
fn has_embedded_state(property: &str) -> bool {
    let segments: Vec<&str> = property.split('-').collect();
    if segments.len() <= 1 {
        return false;
    }
    // Check every segment except the last (the last is already handled by
    // split_trailing_state during parse).
    for (i, seg) in segments.iter().enumerate() {
        if i == segments.len() - 1 {
            continue;
        }
        if STATE_WORDS.contains(seg) {
            return true;
        }
        // Two-segment compounds: check "{seg}-{next}". The outer loop already
        // excludes the last segment, so segments[i+1] always exists here.
        let compound = format!("{}-{}", seg, segments[i + 1]);
        if STATE_WORDS.contains(compound.as_str()) {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simple_component_property() {
        let obj = parse_legacy_name("checkbox-control-size", Some("checkbox"));
        assert_eq!(obj.component.as_deref(), Some("checkbox"));
        assert_eq!(obj.property, "control-size");
        assert_eq!(obj.state, None);
        assert!(roundtrips("checkbox-control-size", Some("checkbox")));
    }

    #[test]
    fn component_property_state() {
        let obj = parse_legacy_name("menu-item-background-color-hover", Some("menu-item"));
        assert_eq!(obj.component.as_deref(), Some("menu-item"));
        assert_eq!(obj.property, "background-color");
        assert_eq!(obj.state.as_deref(), Some(&["hover".to_string()][..]));
        assert!(roundtrips(
            "menu-item-background-color-hover",
            Some("menu-item")
        ));
    }

    #[test]
    fn foundation_no_component() {
        let obj = parse_legacy_name("corner-radius-100", None);
        assert_eq!(obj.component, None);
        assert_eq!(obj.property, "corner-radius-100");
        assert_eq!(obj.state, None);
        assert!(roundtrips("corner-radius-100", None));
    }

    #[test]
    fn compound_state_key_focus() {
        let obj = parse_legacy_name(
            "menu-item-background-color-keyboard-focus",
            Some("menu-item"),
        );
        assert_eq!(
            obj.state.as_deref(),
            Some(&["keyboard-focus".to_string()][..])
        );
        assert_eq!(obj.property, "background-color");
        assert!(roundtrips(
            "menu-item-background-color-keyboard-focus",
            Some("menu-item")
        ));
    }

    #[test]
    fn state_first_does_not_roundtrip() {
        // "swatch-disabled-icon-border-color" has "disabled" before property.
        // parse_legacy_name will treat trailing "color" as property (not a state),
        // so the generated name won't match.
        assert!(!roundtrips(
            "swatch-disabled-icon-border-color",
            Some("swatch")
        ));
    }

    #[test]
    fn non_decomposable() {
        let obj = parse_legacy_name("white", None);
        assert_eq!(obj.property, "white");
        assert_eq!(obj.state, None);
        assert!(roundtrips("white", None));
    }

    #[test]
    fn foundation_with_trailing_state() {
        let obj = parse_legacy_name("accent-background-color-default", None);
        assert_eq!(obj.property, "accent-background-color");
        assert_eq!(obj.state.as_deref(), Some(&["default".to_string()][..]));
        assert!(roundtrips("accent-background-color-default", None));
    }

    // ── extract_legacy_key ────────────────────────────────────────────────────

    use serde_json::json;

    #[test]
    fn extract_key_string_escape_hatch() {
        // String names (SPEC-017 escape hatch) are returned verbatim.
        let name = json!("drop-shadow-emphasized-default-color");
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("drop-shadow-emphasized-default-color")
        );
    }

    #[test]
    fn extract_key_color_family_with_scale_index() {
        // Color-domain: {colorFamily}-{scaleIndex}, property ("color") is implicit.
        let name = json!({"property": "color", "colorFamily": "blue", "scaleIndex": 100});
        assert_eq!(extract_legacy_key(&name).as_deref(), Some("blue-100"));
    }

    #[test]
    fn extract_key_color_family_no_scale_index() {
        let name = json!({"property": "color", "colorFamily": "black"});
        assert_eq!(extract_legacy_key(&name).as_deref(), Some("black"));
    }

    #[test]
    fn extract_key_color_family_with_variant() {
        let name = json!({"property": "color", "colorFamily": "cinnamon", "variant": "primary"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("primary-cinnamon")
        );
    }

    #[test]
    fn extract_key_decomposed_component_property_state() {
        // General / decomposed format: generate_legacy_name path.
        let name =
            json!({"component": "button", "property": "background-color", "state": ["hover"]});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("button-background-color-hover")
        );
    }

    #[test]
    fn extract_key_general_domain_scale_index_appended() {
        // dsi.6: non-color, non-icon tokens (avatar-group-size-100, spacing-100,
        // border-width-100, …) can also have scaleIndex split out of `property`.
        let name = json!({"component": "avatar-group", "property": "size", "scaleIndex": 100});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("avatar-group-size-100")
        );

        let name = json!({"property": "spacing", "scaleIndex": 200});
        assert_eq!(extract_legacy_key(&name).as_deref(), Some("spacing-200"));
    }

    #[test]
    fn format_name_default_config_matches_legacy_key() {
        let name =
            json!({"component": "button", "property": "background-color", "state": ["hover"]});
        let config = FormattingConfig::default();
        assert_eq!(
            format_name(&name, &config).as_deref(),
            extract_legacy_key(&name).as_deref()
        );
    }

    #[test]
    fn format_name_camel_case_reorders_and_capitalizes() {
        let name =
            json!({"component": "button", "property": "background-color", "state": ["hover"]});
        let config = FormattingConfig {
            concept_order: Some(vec![
                "property".to_string(),
                "component".to_string(),
                "state".to_string(),
            ]),
            casing: Some(Casing::CamelCase),
            ..Default::default()
        };
        assert_eq!(
            format_name(&name, &config).as_deref(),
            Some("backgroundColorButtonHover")
        );
    }

    #[test]
    fn format_name_screaming_snake_case_with_delimiter_and_abbreviation() {
        let name = json!({"component": "avatar-group", "property": "size", "scaleIndex": 100});
        let config = FormattingConfig {
            casing: Some(Casing::ScreamingSnakeCase),
            delimiter: Some("_".to_string()),
            abbreviations: Some(HashMap::from([(
                "avatar-group".to_string(),
                "ag".to_string(),
            )])),
            ..Default::default()
        };
        assert_eq!(format_name(&name, &config).as_deref(), Some("AG_SIZE_100"));
    }

    #[test]
    fn format_name_prefix_is_prepended_after_casing_unaffected_by_it() {
        // SWC's `--spectrum-` CSS custom-property convention (h890.27.9): the
        // prefix is a literal wrapper, not itself subject to `casing`.
        let name = json!({"component": "button", "property": "background-color"});
        let config = FormattingConfig {
            prefix: Some("--spectrum-".to_string()),
            ..Default::default()
        };
        assert_eq!(
            format_name(&name, &config).as_deref(),
            Some("--spectrum-button-background-color")
        );
    }

    #[test]
    fn format_name_snake_case_matches_kebab_with_underscore_delimiter() {
        let names = [
            json!({"component": "button", "property": "background-color"}),
            json!({"component": "avatar-group", "property": "size", "scaleIndex": 100}),
            json!({"component": "button", "property": "border-width", "state": ["hover"]}),
            json!({"component": "text-field", "property": "min-width-2x"}),
            json!({"component": "url-input", "property": "rgb-value"}),
        ];
        for name in &names {
            let snake = FormattingConfig {
                casing: Some(Casing::SnakeCase),
                ..Default::default()
            };
            let snake_explicit = FormattingConfig {
                delimiter: Some("_".to_string()),
                ..snake.clone()
            };
            let kebab = FormattingConfig {
                casing: Some(Casing::KebabCase),
                delimiter: Some("_".to_string()),
                ..Default::default()
            };
            let expected = format_name(name, &kebab);
            assert!(expected.as_deref().is_some_and(|s| !s.contains('-')));
            assert_eq!(format_name(name, &snake), expected);
            assert_eq!(format_name(name, &snake_explicit), expected);
        }
    }

    #[test]
    fn format_name_pascal_case() {
        let name = json!({"property": "spacing", "scaleIndex": 200});
        let config = FormattingConfig {
            casing: Some(Casing::PascalCase),
            ..Default::default()
        };
        assert_eq!(format_name(&name, &config).as_deref(), Some("Spacing200"));
    }

    #[test]
    fn format_name_concept_order_cannot_reintroduce_excluded_fields() {
        // Regression for a bug found reviewing PR #1479: conceptOrder previously
        // bypassed FieldCatalog's excludeFromLegacyKey flag, so a manifest naming
        // "scale"/"contrast" (mode-set dimension selectors — see
        // extract_key_mode_set_fields_excluded_from_key) would leak their values
        // into the formatted name even though the default/legacy path always
        // omits them.
        let name = json!({
            "component": "button",
            "property": "background-color",
            "scale": "desktop",
            "contrast": "high"
        });
        let config = FormattingConfig {
            concept_order: Some(vec![
                "scale".to_string(),
                "property".to_string(),
                "component".to_string(),
                "contrast".to_string(),
            ]),
            casing: Some(Casing::CamelCase),
            ..Default::default()
        };
        assert_eq!(
            format_name(&name, &config).as_deref(),
            Some("backgroundColorButton")
        );
    }

    #[test]
    fn format_name_falls_back_unchanged_for_special_cased_domains() {
        // Thin format tokens have no defined per-platform reformatting — the
        // manifest-formatted result should equal the plain legacy key.
        let name = json!({"property": "swatch-disabled-icon-border-color", "component": "swatch"});
        let config = FormattingConfig {
            casing: Some(Casing::CamelCase),
            ..Default::default()
        };
        assert_eq!(
            format_name(&name, &config).as_deref(),
            extract_legacy_key(&name).as_deref()
        );
    }

    #[test]
    fn extract_key_thin_format_property_is_full_key() {
        // Thin format: property starts with component prefix → return property directly.
        let name = json!({"property": "swatch-disabled-icon-border-color", "component": "swatch"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("swatch-disabled-icon-border-color")
        );
    }

    #[test]
    fn extract_key_no_property_uses_color_domain() {
        // Object with colorFamily but no property → color-domain path still works
        // (property is implicit for palette tokens).
        let name = json!({"colorFamily": "blue"});
        assert_eq!(extract_legacy_key(&name).as_deref(), Some("blue"));
    }

    #[test]
    fn extract_key_no_property_no_color_family_returns_none() {
        // Object with neither property nor colorFamily → None.
        let name = json!({"state": ["hover"]});
        assert_eq!(extract_legacy_key(&name), None);
    }

    #[test]
    fn extract_key_non_string_non_object_returns_none() {
        assert_eq!(extract_legacy_key(&json!(null)), None);
        assert_eq!(extract_legacy_key(&json!(42)), None);
    }

    // ── Decomposed taxonomy fields ────────────────────────────────────────────

    #[test]
    fn extract_key_with_size_field_expands_token_name() {
        // size "xl" → tokenName "extra-large"; field catalog puts size (pos 9)
        // after property (pos 6), so order is: component-property-size.
        let name = json!({"component": "button", "property": "background-color", "size": "xl"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("button-background-color-extra-large")
        );
    }

    #[test]
    fn extract_key_script_sorts_before_family_and_property() {
        // script (pos 6) before family (pos 7) before emphasis (pos 8) before property (pos 9).
        let name = json!({
            "component": "body",
            "script": "cjk",
            "family": "serif",
            "emphasis": "strong",
            "property": "font-weight"
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("body-cjk-serif-strong-font-weight")
        );
    }

    #[test]
    fn extract_key_taxonomy_ordering_matches_catalog() {
        // size (pos 9) after property (pos 6), state (pos 12) last.
        let name = json!({
            "component": "accordion",
            "property": "bottom-to-handle",
            "size": "xl",
            "state": ["hover"]
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("accordion-bottom-to-handle-extra-large-hover")
        );
    }

    #[test]
    fn extract_key_space_between_from_to_reconstructs_connective() {
        // Decomposed space-between: from/to (excludeFromLegacyKey) reconstruct the
        // legacy `{from}-to-{to}` connective in property's slot (pos 6). Same target
        // key as extract_key_taxonomy_ordering_matches_catalog, but from decomposed fields.
        let name = json!({
            "component": "accordion",
            "property": "space-between",
            "from": "bottom",
            "to": "handle",
            "size": "xl",
            "state": ["hover"]
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("accordion-bottom-to-handle-extra-large-hover")
        );
    }

    #[test]
    fn extract_key_space_between_missing_endpoint_falls_through() {
        // property "space-between" but only `from` present (no `to`) → falls through
        // to the generic walk, which pushes the literal "space-between" property value.
        let name = json!({"component": "accordion", "property": "space-between", "from": "bottom"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("accordion-space-between")
        );
    }

    #[test]
    fn extract_key_space_between_with_scale_index_no_collision() {
        // dsi.6: thin-format space-between tokens with a trailing scale index
        // (e.g. field-edge-to-disclosure-icon-100/-200/...) must append
        // scaleIndex, or every index variant reconstructs the SAME key and
        // collides during legacy-output generation, silently dropping data.
        let name_100 = json!({
            "property": "space-between",
            "from": "field-edge",
            "to": "disclosure-icon",
            "scaleIndex": 100
        });
        let name_200 = json!({
            "property": "space-between",
            "from": "field-edge",
            "to": "disclosure-icon",
            "scaleIndex": 200
        });
        assert_eq!(
            extract_legacy_key(&name_100).as_deref(),
            Some("field-edge-to-disclosure-icon-100")
        );
        assert_eq!(
            extract_legacy_key(&name_200).as_deref(),
            Some("field-edge-to-disclosure-icon-200")
        );
        assert_ne!(extract_legacy_key(&name_100), extract_legacy_key(&name_200));
    }

    #[test]
    fn extract_key_anatomy_before_property() {
        // anatomy (pos 4) before property (pos 8).
        let name = json!({"component": "button", "anatomy": "icon", "property": "color"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("button-icon-color")
        );
    }

    #[test]
    fn extract_key_family_emphasis_before_property() {
        // family (pos 6) and emphasis (pos 7) precede property (pos 8), matching the
        // real typography legacy name shape: {family}-{emphasis}-{property}.
        let name = json!({"family": "cjk", "emphasis": "strong", "property": "font-weight"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("cjk-strong-font-weight")
        );
    }

    #[test]
    fn extract_key_family_only_before_property() {
        // family present without emphasis: {family}-{property}.
        let name = json!({"family": "sans-serif", "property": "font-family"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("sans-serif-font-family")
        );
    }

    #[test]
    fn extract_key_mode_set_fields_excluded_from_key() {
        // colorScheme, scale, contrast are dimension selectors — not part of the legacy key.
        let name = json!({
            "component": "button",
            "property": "background-color",
            "colorScheme": "light",
            "scale": "desktop",
            "contrast": "high"
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("button-background-color")
        );
    }

    #[test]
    fn extract_key_structure_participates_in_key() {
        // dsi.structure-legacy-key: `structure` used to carry
        // exclude_from_legacy_key: true on the (mistaken) assumption its value was
        // always already embedded in `property`. An audit found 138/138 corpus tokens
        // with both `structure` and a pinned `legacyKey` include the structure word in
        // that key — the flag only silently broke the handful of tokens with no pin to
        // mask it (banner/list gap+padding tokens in layout.tokens.json). `structure`
        // now walks the catalog like any other Phase D field.
        let name = json!({
            "property": "padding-horizontal",
            "structure": "banner"
        });
        let key = extract_legacy_key(&name).unwrap();
        assert_eq!(key, "banner-padding-horizontal");

        // A token whose `property` already has the structure fused in (the
        // pre-decomposition legacy representation) pins an explicit `legacyKey`
        // instead, exactly like the weight/style case below.
        let name = json!({
            "component": "body",
            "property": "bold-font-weight",
            "structure": "body",
            "legacyKey": "body-bold-font-weight"
        });
        let key = extract_legacy_key(&name).unwrap();
        assert_eq!(key, "body-bold-font-weight");
    }

    #[test]
    fn extract_key_weight_style_participate_in_key() {
        // dsi.2.7: weight/style no longer carry exclude_from_legacy_key, so they now
        // serialize like any other Phase D field. A token whose `property` still has the
        // qualifier fused in (the pre-decomposition legacy representation) double-emits —
        // exactly the case that requires a `legacyKey` pin (see resolve_name in migrate.rs).
        let name = json!({
            "property": "bold-font-weight",
            "weight": "bold"
        });
        let key = extract_legacy_key(&name).unwrap();
        assert_eq!(key, "bold-font-weight-bold");

        // A properly stripped property + legacyKey pin roundtrips to the pinned key.
        let name = json!({
            "property": "font-weight",
            "weight": "bold",
            "legacyKey": "bold-font-weight"
        });
        let key = extract_legacy_key(&name).unwrap();
        assert_eq!(key, "bold-font-weight");
    }

    // ── Component color branch (colorRole) ───────────────────────────────────

    #[test]
    fn extract_key_component_color_with_family_and_role() {
        // Component + colorFamily + colorRole → explicit {component}-{property}-{colorFamily}-{colorRole}-{state?}
        let name = json!({
            "component": "icon",
            "property": "color",
            "colorFamily": "blue",
            "colorRole": "primary",
            "state": ["default"]
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("icon-color-blue-primary-default")
        );
    }

    #[test]
    fn extract_key_component_color_background_no_state() {
        let name = json!({
            "component": "icon",
            "property": "color",
            "colorFamily": "red",
            "colorRole": "background"
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("icon-color-red-background")
        );
    }

    #[test]
    fn extract_key_component_color_role_only_no_family() {
        // colorRole present, no colorFamily (e.g. "color-primary" → no hue)
        let name = json!({
            "component": "icon",
            "property": "color",
            "colorRole": "primary",
            "state": ["default"]
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("icon-color-primary-default")
        );
    }

    #[test]
    fn extract_key_palette_ramp_unaffected_by_component_color_branch() {
        // Palette ramp (no component) still uses the short form.
        let name = json!({"property": "color", "colorFamily": "blue", "scaleIndex": 700});
        assert_eq!(extract_legacy_key(&name).as_deref(), Some("blue-700"));
    }

    // ── Icon field (SPEC-009 icon-terms) ──────────────────────────────────────

    #[test]
    fn extract_key_icon_color_domain_uses_icon_as_owner() {
        // `icon` stands in for `component` in the owner-color branch; the bare
        // "icon" id has no tokenName expansion (already the legacy form).
        let name = json!({
            "icon": "icon",
            "property": "color",
            "colorScheme": "dark",
            "colorRole": "background",
            "colorFamily": "blue"
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("icon-color-blue-background")
        );
    }

    #[test]
    fn extract_key_icon_non_color_expands_token_name() {
        // General (non-color) icon domain: short registry id "add" expands to
        // "add-icon" and leads `property`, mirroring {icon:"add-icon", property:"size-100"}.
        let name = json!({"icon": "add", "property": "size-100"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("add-icon-size-100")
        );
    }

    #[test]
    fn extract_key_icon_non_color_with_state() {
        let name = json!({"icon": "checkmark", "property": "size", "state": ["hover"]});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("checkmark-icon-size-hover")
        );
    }

    #[test]
    fn extract_key_icon_unregistered_id_falls_back_to_raw_value() {
        // No tokenName expansion available (id not in the registry) — the raw
        // value is used verbatim rather than failing the roundtrip.
        let name = json!({"icon": "unregistered-widget", "property": "size-100"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("unregistered-widget-size-100")
        );
    }

    #[test]
    fn extract_key_icon_thin_format_not_double_prefixed() {
        // Thin cascade format: `property` already holds the full legacy key
        // ("icon-color-disabled-primary"); `icon:"icon"` (which expands to itself,
        // no tokenName mapping) is a metadata duplicate only. Regression test for
        // a bug where the icon branch unconditionally prepended the owner,
        // producing "icon-icon-color-disabled-primary".
        let name = json!({"icon": "icon", "property": "icon-color-disabled-primary"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("icon-color-disabled-primary")
        );
    }

    #[test]
    fn extract_key_icon_size_with_scale_index() {
        // dsi.6: scaleIndex split out of the fused "size-100" property must still
        // reconstruct the original legacy key.
        let name = json!({"icon": "add", "property": "size", "scaleIndex": 100});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("add-icon-size-100")
        );
    }

    #[test]
    fn extract_key_icon_size_with_scale_index_and_state() {
        let name = json!({
            "icon": "checkmark",
            "property": "size",
            "scaleIndex": 75,
            "state": ["hover"]
        });
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("checkmark-icon-size-75-hover")
        );
    }

    #[test]
    fn extract_key_semantic_color_ramp_with_scale_index() {
        // dsi.6: colorRole ramp (accent/informative/negative/notice/positive), no
        // owner — unlike the hue ramp, `property` ("color") is explicit in the key.
        let name = json!({"property": "color", "colorRole": "accent", "scaleIndex": 100});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("accent-color-100")
        );
    }

    #[test]
    fn extract_key_semantic_color_ramp_no_scale_index() {
        let name = json!({"property": "color", "colorRole": "informative"});
        assert_eq!(
            extract_legacy_key(&name).as_deref(),
            Some("informative-color")
        );
    }

    fn set(names: &[&str]) -> HashSet<String> {
        names.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn overlay_no_manifest_is_noop() {
        let base = set(&["foo"]);
        assert_eq!(apply_naming_exceptions_overlay(&base, None), base);
    }

    #[test]
    fn overlay_manifest_without_naming_exceptions_key_is_noop() {
        let base = set(&["foo"]);
        let manifest = json!({"extensions": {"tokens": []}});
        assert_eq!(
            apply_naming_exceptions_overlay(&base, Some(&manifest)),
            base
        );
    }

    #[test]
    fn overlay_add_only() {
        let base = set(&["foo"]);
        let manifest = json!({"extensions": {"namingExceptions": {"add": ["bar"]}}});
        assert_eq!(
            apply_naming_exceptions_overlay(&base, Some(&manifest)),
            set(&["foo", "bar"])
        );
    }

    #[test]
    fn overlay_remove_only() {
        let base = set(&["foo", "bar"]);
        let manifest = json!({"extensions": {"namingExceptions": {"remove": ["bar"]}}});
        assert_eq!(
            apply_naming_exceptions_overlay(&base, Some(&manifest)),
            set(&["foo"])
        );
    }

    #[test]
    fn overlay_add_and_remove_same_name_add_wins() {
        let base = set(&["foo"]);
        let manifest = json!({
            "extensions": {"namingExceptions": {"add": ["foo"], "remove": ["foo"]}}
        });
        assert_eq!(
            apply_naming_exceptions_overlay(&base, Some(&manifest)),
            set(&["foo"])
        );
    }

    /// A registry whose terms the embedded copy lacks: each `*_in` function must read the handle it
    /// is given, so each site below fails if it goes back to the embedded registry.
    mod non_embedded_handle {
        use super::*;
        use crate::registry::test_registry_with;

        fn icons() -> std::sync::Arc<crate::registry::RegistryData> {
            test_registry_with(
                "icon-terms",
                json!({"id": "zz-ic", "tokenName": "zz-icon-long"}),
            )
        }

        #[test]
        fn owner_component_expands_the_icon_from_the_handle() {
            let name = json!({"icon": "zz-ic", "property": "size-100"});
            let name = name.as_object().unwrap();
            assert_eq!(
                resolve_owner_component_in(&icons(), name).as_deref(),
                Some("zz-icon-long")
            );
            assert_eq!(
                resolve_owner_component(name).as_deref(),
                Some("zz-ic"),
                "the embedded registry does not know the term"
            );
        }

        #[test]
        fn legacy_key_owner_prefix_reads_the_handle() {
            let name = json!({"icon": "zz-ic", "property": "size-100"});
            let with = extract_legacy_key_in(&icons(), &name).unwrap();
            assert!(with.starts_with("zz-icon-long"), "{with}");
            assert_ne!(Some(with), extract_legacy_key(&name));
        }

        #[test]
        fn thin_format_check_reads_the_handle() {
            let name = json!({"icon": "zz-ic", "property": "zz-icon-long-size-100"});
            assert_eq!(
                extract_legacy_key_in(&icons(), &name).as_deref(),
                Some("zz-icon-long-size-100")
            );
            assert_ne!(
                extract_legacy_key(&name).as_deref(),
                Some("zz-icon-long-size-100")
            );
        }

        #[test]
        fn space_between_icon_connective_reads_the_handle() {
            let name =
                json!({"property": "space-between", "from": "icon", "to": "icon", "icon": "zz-ic"});
            let with = extract_legacy_key_in(&icons(), &name).unwrap();
            assert!(with.contains("zz-icon-long"), "{with}");
            assert!(!extract_legacy_key(&name).unwrap().contains("zz-icon-long"));
        }

        #[test]
        fn structured_and_formatted_names_read_the_handle() {
            let reg =
                test_registry_with("sizes", json!({"id": "zz-sz", "tokenName": "zz-size-long"}));
            let name = json!({"property": "width", "size": "zz-sz"});
            assert_eq!(
                format_structured_name_in(&reg, &name).as_deref(),
                Some("width-zz-size-long")
            );
            assert_ne!(
                format_structured_name(&name),
                format_structured_name_in(&reg, &name)
            );
            let config = FormattingConfig::default();
            assert_eq!(
                format_name_in(&reg, &name, &config),
                extract_legacy_key_in(&reg, &name)
            );
            assert!(format_name_in(&reg, &name, &config)
                .unwrap()
                .contains("zz-size-long"));
        }
    }
}
