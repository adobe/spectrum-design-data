// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

//! In-memory token graph for relational (Layer 2) validation.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::discovery::discover_json_files;
use crate::naming::extract_legacy_key_in;
use crate::query;
use crate::registry::RegistryData;
use crate::CoreError;

static REGISTRY_WARNINGS_TO_STDERR: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);
/// Dedup is per process, not per dataset: a host that loads two datasets with the same warning
/// text sees it once.
static REGISTRY_WARNINGS_SEEN: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// Make every dataset load print its registry fallback warnings to stderr (the CLI turns this on;
/// libraries, the wasm crates and the full-screen TUI leave it off).
pub fn set_registry_warnings_to_stderr(on: bool) {
    REGISTRY_WARNINGS_TO_STDERR.store(on, std::sync::atomic::Ordering::Relaxed);
}

/// [`emit_registry_warnings`] when [`set_registry_warnings_to_stderr`] is on, else nothing.
pub fn report_registry_warnings(warnings: &[String]) {
    if REGISTRY_WARNINGS_TO_STDERR.load(std::sync::atomic::Ordering::Relaxed) {
        emit_registry_warnings(warnings);
    }
}

/// Print `warning: <text>` on stderr, once per distinct text for the whole process.
pub fn emit_registry_warnings(warnings: &[String]) {
    let mut seen = REGISTRY_WARNINGS_SEEN
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    for w in warnings {
        if !seen.contains(w) {
            seen.push(w.clone());
            eprintln!("warning: {w}");
        }
    }
}

/// Cascade layer (Foundation < Platform < Product).
///
/// Layer ordering is encoded in the discriminant so `Ord` gives correct
/// precedence: `Foundation < Platform < Product`.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Hash,
    Default,
    serde::Serialize,
    serde::Deserialize,
)]
#[serde(rename_all = "lowercase")]
pub enum Layer {
    #[default]
    Foundation = 1,
    Platform = 2,
    Product = 3,
}

impl std::str::FromStr for Layer {
    type Err = ();

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "foundation" => Ok(Layer::Foundation),
            "platform" => Ok(Layer::Platform),
            "product" => Ok(Layer::Product),
            _ => Err(()),
        }
    }
}

/// One taxonomy field entry loaded from the spec fields catalog.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct FieldRecord {
    pub name: String,
    pub required: bool,
    // NOTE: do NOT add skip_serializing_if here — FieldRecord is rmp-encoded in the
    // redb cache (ordinal table), and msgpack tuple lengths must match struct field
    // counts exactly. skip_serializing_if produces a 2-element tuple on None, which
    // fails to deserialize back to a 3-field struct.
    pub description: Option<String>,
}

/// One component declaration (spec-format JSON), loaded for relational rules.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ComponentRecord {
    pub name: String,
    pub file: PathBuf,
    pub raw: Value,
    /// Cascade layer this component belongs to.
    pub layer: Layer,
}

/// Why this engine cannot use a relationship record's `scope` (an unknown field, or an
/// `options` value it does not support), or `None` when every field and value has a shape it
/// understands (see [`crate::scope::unsupported_shape`]).
pub fn unsupported_scope_shape(raw: &Value) -> Option<String> {
    crate::scope::unsupported_shape(raw)
}

/// One platform-extension declaration (spec-format JSON, `platform-extension.json`
/// shape), annotating existing registry ids or mode-set values with platform terminology.
/// Populated only via a platform manifest's `extensions.platformExtensions` — there
/// is no catalog-directory loader for these (unlike components/guidelines/fields).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PlatformExtensionRecord {
    pub platform: String,
    pub extends: String,
    pub raw: Value,
}

/// One component-option extension (spec-format JSON, `platform-extension.json`
/// `componentOptions[]` shape), aliasing one component's own `options` entry to
/// this platform's prop/attribute/value names. Unlike [`PlatformExtensionRecord`],
/// this isn't backed by a shared base registry — `component`+`option` scope it to
/// one component declaration instead of a registry `termId`. Populated only via a
/// platform manifest's `extensions.platformExtensions` entries that carry
/// `componentOptions` (the same fragment files `PlatformExtensionRecord` reads).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ComponentOptionExtensionRecord {
    pub platform: String,
    pub component: String,
    pub option: String,
    pub raw: Value,
}

/// One guideline document (spec-format JSON from `guidelines/`), loaded for relational rules.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct GuidelineRecord {
    pub name: String,
    pub file: PathBuf,
    pub raw: Value,
}

/// One Component/Token Relationship (CTR) entry, loaded from a `relationships/*.json`
/// array file. Each file is a JSON array of relationship objects (see
/// `relationship.schema.json` / `relationship-format.md`); `index` is the element's
/// position within that array.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct RelationshipRecord {
    pub file: PathBuf,
    pub index: usize,
    pub uuid: Option<String>,
    pub raw: Value,
}

/// One component visual recipe (`visuals/<component>.json`), loaded for
/// cross-file Layer 2 checks against component and relationship data.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct VisualRecord {
    /// The recipe's `component` field.
    pub component: String,
    /// The recipe's source file (a platform fragment path for `Layer::Platform`).
    pub file: PathBuf,
    pub raw: Value,
    /// `Foundation` for catalog recipes, `Platform` for `extensions/visuals` recipes.
    #[serde(default)]
    pub layer: Layer,
}

/// One behavior contract (`behaviors/<component>.json`, `behavior.schema.json`), loaded for
/// cross-file Layer 2 checks against component data and the facet, intent and capability
/// registries.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BehaviorRecord {
    /// The contract's `component` field.
    pub component: String,
    pub file: PathBuf,
    pub raw: Value,
}

/// One shared base contract (`behaviors/patterns/<pattern>.json`, `behavior-pattern.schema.json`)
/// that component contracts name in `extends`.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BehaviorPatternRecord {
    /// The pattern's `pattern` field.
    pub pattern: String,
    pub file: PathBuf,
    pub raw: Value,
}

/// One platform's key bindings (`behaviors/bindings/<platform>.json`,
/// `behavior-bindings.schema.json`): role, key and phase to event intents.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BehaviorBindingsRecord {
    /// The file's `platform` field.
    pub platform: String,
    pub file: PathBuf,
    pub raw: Value,
}

/// One icon set (`icons/<set>.json`, `icon-set.schema.json`): path geometry keyed by
/// icon id. UI icons hold one drawing per size under `sizes`, keyed by scale index.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct IconSetRecord {
    /// The file's `set` field (`ui`, `workflow`).
    pub set: String,
    pub file: PathBuf,
    pub raw: Value,
}

/// One mode set declaration (new spec shape), when present in a JSON file.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ModeSetRecord {
    pub file: PathBuf,
    pub name: String,
    pub modes: Vec<String>,
    pub default_mode: String,
}

/// One token entry (legacy file key, cascade array element, or test fixture id).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct TokenRecord {
    pub name: String,
    pub file: PathBuf,
    /// Position within the source file array (cascade format) for tie-breaking.
    pub index: usize,
    pub schema_url: Option<String>,
    pub uuid: Option<String>,
    /// Resolved alias target id when applicable.
    pub alias_target: Option<String>,
    pub raw: Value,
    /// Cascade layer this token belongs to.
    pub layer: Layer,
}

/// Shared registry vocabulary carried on a [`TokenGraph`]; defaults to the embedded copy.
#[derive(Debug, Clone)]
pub struct RegistryHandle(std::sync::Arc<RegistryData>);

impl Default for RegistryHandle {
    fn default() -> Self {
        Self(RegistryData::embedded_arc().clone())
    }
}

/// Token graph across files.
#[derive(Debug, Clone, Default)]
pub struct TokenGraph {
    /// Registry vocabulary the validation rules and the crosswalk check read. Read through
    /// [`Self::registry`], replaced through [`Self::set_registry`].
    registry: RegistryHandle,
    /// The registry before a platform manifest's terms joined it, when one did (MANIFEST-015
    /// judges a manifest's terms against this, not the merged copy).
    foundation_registry: Option<std::sync::Arc<RegistryData>>,
    /// Warnings from loading the dataset's `registry/` folder: one per registry that fell back
    /// to this CLI's embedded copy. Empty when the graph carries the embedded vocabulary.
    pub registry_warnings: Vec<String>,
    /// Other platforms' merged manifest documents, set by a host that checks this manifest
    /// against them (`MANIFEST-009`). Empty unless a caller sets it.
    peer_manifests: Vec<serde_json::Value>,
    pub tokens: HashMap<String, TokenRecord>,
    pub mode_sets: Vec<ModeSetRecord>,
    /// Optional uuids of mode sets, modes and fields, kept beside the cached records
    /// (see [`crate::identity`]). The cache stores this map in its own table.
    pub identity: crate::identity::IdentitySide,
    pub components: Vec<ComponentRecord>,
    /// Platform-extension declarations, populated only via a platform manifest's
    /// `extensions.platformExtensions` (see [`PlatformExtensionRecord`]).
    pub platform_extensions: Vec<PlatformExtensionRecord>,
    /// Component-option extension declarations, populated from the same
    /// `extensions.platformExtensions` entries when they carry `componentOptions`
    /// (see [`ComponentOptionExtensionRecord`]).
    pub component_option_extensions: Vec<ComponentOptionExtensionRecord>,
    /// Guideline documents from the spec `guidelines/` catalog.
    pub guidelines: Vec<GuidelineRecord>,
    /// Taxonomy field definitions from the spec fields catalog.
    pub fields: Vec<FieldRecord>,
    /// Component/Token Relationship (CTR) entries from the spec `relationships/`
    /// catalog, flattened from each file's top-level array.
    pub relationships: Vec<RelationshipRecord>,
    /// Component visual recipes from the `visuals/` catalog.
    pub visuals: Vec<VisualRecord>,
    /// Behavior contracts from the `behaviors/` catalog.
    pub behaviors: Vec<BehaviorRecord>,
    /// Shared base contracts from `behaviors/patterns/`.
    pub behavior_patterns: Vec<BehaviorPatternRecord>,
    /// Per-platform key bindings from `behaviors/bindings/`.
    pub behavior_bindings: Vec<BehaviorBindingsRecord>,
    /// Icon sets from the `icons/` catalog.
    pub icons: Vec<IconSetRecord>,
    /// Cache: CTR `legacyKey` → synthetic leaf [`TokenRecord`] for inline-value
    /// CTRs (no `$ref`, e.g. `avatar-size-100`'s dimension value lives directly
    /// on the relationship). Rebuilt by [`Self::reindex_relationship_tokens`]
    /// whenever `relationships` changes; see [`Self::resolve_relationship_ref`].
    ///
    /// These synthetic records live *only* here — they never enter `self.tokens`,
    /// `uuid_index`, or `concept_id_index` (built solely from `tokens/*.tokens.json`).
    /// So context-aware resolution (`Self::resolve_concept_in_context`,
    /// `Self::resolve_alias_in_context`) can't see CTR-only scale-sets; a future need
    /// for that should follow the `ctrScaleValues` inline-stash pattern used by
    /// `Self::reindex_relationship_tokens` rather than feeding these into the shared
    /// indexes (which are iterated elsewhere for diff classification).
    relationship_tokens: HashMap<String, TokenRecord>,
    /// Cache: CTR `legacyKey` → every inline-value sibling as its own synthetic
    /// [`TokenRecord`] (unlike `relationship_tokens`, which keeps only one
    /// "chosen" default per key). Rebuilt alongside `relationship_tokens` by
    /// [`Self::reindex_relationship_tokens`]; used by
    /// [`Self::best_relationship_token_in_context`] so a context-matched
    /// inline sibling (e.g. one distinguished only by `colorScheme`) isn't
    /// discarded in favor of the context-blind default when it has no `$ref`
    /// for [`Self::resolve_relationship_ref_in_context`] to follow.
    relationship_tokens_by_key: HashMap<String, Vec<TokenRecord>>,
    /// Platform manifest from `manifest.json` in the tokens root, if present.
    pub manifest: serde_json::Value,
    /// `componentAliases` of the applied platform manifest (foundation name → platform
    /// component). Read only through [`Self::canonical_component`].
    component_aliases: HashMap<String, String>,
    /// Secondary index: UUID value → primary key in `tokens`.
    ///
    /// Required for cascade-format alias resolution: cascade token keys are
    /// `"<file>:<index>"` (guaranteed unique) rather than UUIDs, so `$ref`
    /// targets that are UUID strings need this index to resolve.
    ///
    /// Also contains `conceptId → first child key` as a context-free fallback
    /// (see `concept_id_index` for the full child list used by context-aware
    /// resolution).
    uuid_index: HashMap<String, String>,
    /// Tertiary index: legacy human-readable name → primary key in `tokens`.
    ///
    /// Populated for cascade-format tokens (keyed `"<file>:<index>"`), where
    /// the graph key is not the human-readable legacy name.  Allows inline
    /// composite alias references that use `{legacy-name}` syntax to resolve
    /// against cascade tokens.  Not needed for object-format tokens, which are
    /// already keyed by their legacy slug, but harmlessly populated there too.
    legacy_name_index: HashMap<String, String>,
    /// Quaternary index: concept-level UUID → all child graph keys (in insertion order).
    ///
    /// Every token carries a `conceptId` shared by every mode row of the same
    /// design concept (see `docs/proposals/013-multimodal-model-spike-samples.md`).
    /// Context-aware callers (e.g. [`TokenGraph::resolve_alias_in_context`]) use
    /// this index to pick the mode-appropriate child rather than always taking
    /// the first.
    ///
    /// `uuid_index` retains the `conceptId → first child` mapping as a context-free
    /// fallback so non-context callers like `resolve_leaf` continue to terminate.
    concept_id_index: HashMap<String, Vec<String>>,
}

impl TokenGraph {
    /// The other manifests `MANIFEST-009` compares registry terms against; empty unless set.
    pub fn peer_manifests(&self) -> &[serde_json::Value] {
        &self.peer_manifests
    }

    /// Set the other manifests `MANIFEST-009` compares registry terms against.
    #[must_use]
    pub fn with_peer_manifests(mut self, peers: Vec<serde_json::Value>) -> Self {
        self.peer_manifests = peers;
        self
    }

    /// The registry vocabulary this graph validates against (the embedded copy by default).
    pub fn registry(&self) -> &RegistryData {
        &self.registry.0
    }

    /// The registry without any platform manifest's terms: [`Self::registry`] unless
    /// [`Self::merge_manifest_registry_terms`] added some.
    pub fn foundation_registry(&self) -> &RegistryData {
        self.foundation_registry
            .as_deref()
            .unwrap_or(&self.registry.0)
    }

    /// Add the registry terms of a platform manifest to the registry the rules read, keeping the
    /// registry as it was for [`Self::foundation_registry`].
    pub fn merge_manifest_registry_terms(
        &mut self,
        manifest: &serde_json::Value,
    ) -> Result<(), String> {
        let merged = self.registry.0.with_manifest_terms(manifest)?;
        let before = self.registry.0.clone();
        self.set_registry(std::sync::Arc::new(merged));
        self.foundation_registry = Some(before);
        Ok(())
    }

    /// Replace the registry vocabulary.
    ///
    /// A graph carries the embedded vocabulary until this is called, and every rule reads the
    /// vocabulary through [`Self::registry`]. Whoever builds a registry from a dataset must call
    /// this right after loading (or use [`Self::load_dataset_registry`]); otherwise rules keep
    /// seeing the embedded terms and ignore the dataset's own.
    pub fn set_registry(&mut self, registry: std::sync::Arc<RegistryData>) {
        self.registry = RegistryHandle(registry);
        self.foundation_registry = None;
        // The legacy keys expand registry long forms (icon and size `tokenName`s), so the index
        // built under the previous handle can disagree with this one.
        self.rebuild_legacy_name_index();
    }

    /// Build the registry vocabulary from the `registry/` folder next to a `tokens/` root
    /// (`<dataset>/tokens` and `<dataset>/registry`) and install it with [`Self::set_registry`].
    /// A root not named `tokens`, or a dataset without that folder, keeps the embedded
    /// vocabulary. See [`RegistryData::from_dataset_dir`] for the per-registry fallback.
    pub fn load_dataset_registry(&mut self, root: &Path) {
        let (registry, warnings) = RegistryData::for_tokens_root(root);
        self.set_registry(registry);
        report_registry_warnings(&warnings);
        self.registry_warnings = warnings;
    }

    /// Load sidecar name maps from a directory of `*.json` files.
    ///
    /// Each file is `{ "<token-slug>": { <name-object> }, … }`.  All files are
    /// merged into a single map.  Duplicate slugs across files return an error.
    fn load_sidecar_names(dir: &Path) -> Result<HashMap<String, Value>, CoreError> {
        let mut map: HashMap<String, Value> = HashMap::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            let Some(obj) = value.as_object() else {
                continue;
            };
            for (slug, name_val) in obj {
                if map.contains_key(slug) {
                    return Err(CoreError::ParseError(format!(
                        "duplicate sidecar slug '{slug}' in {}",
                        dir.display()
                    )));
                }
                map.insert(slug.clone(), name_val.clone());
            }
        }
        Ok(map)
    }

    /// Convenience wrapper: equivalent to `from_json_dir_with_names(root, None)`.
    pub fn from_json_dir(root: &Path) -> Result<Self, CoreError> {
        Self::from_json_dir_with_names(root, None)
    }

    /// Load tokens plus optional spec catalog directories.
    ///
    /// Inline mode-set docs in the tokens tree are preserved; catalog mode sets
    /// are appended (not replaced).
    pub fn from_json_dir_with_catalogs(
        root: &Path,
        mode_sets_dir: Option<&Path>,
        components_dir: Option<&Path>,
    ) -> Result<Self, CoreError> {
        Self::from_json_dir_with_names_and_catalogs(root, None, mode_sets_dir, components_dir)
    }

    /// Load tokens with optional sidecar names **and** spec catalog directories.
    ///
    /// Combines [`Self::from_json_dir_with_names`] (sidecar name merge) with
    /// catalog loading: inline mode-set docs discovered in the tokens tree are
    /// preserved and catalog mode sets are appended (not replaced), matching the
    /// cache/query/resolve graph. Components are loaded from `components_dir`
    /// (replace) since `from_json_dir_with_names` never discovers components.
    ///
    /// Mode sets are not deduplicated: an inline and a catalog mode set sharing
    /// the same `name` both remain in `mode_sets` (intentional consistency with
    /// the cache/query/resolve graph). The canonical Spectrum layout keeps mode
    /// sets only in the catalog, so this overlap does not arise there.
    pub fn from_json_dir_with_names_and_catalogs(
        root: &Path,
        names_dir: Option<&Path>,
        mode_sets_dir: Option<&Path>,
        components_dir: Option<&Path>,
    ) -> Result<Self, CoreError> {
        let mut graph = Self::from_json_dir_with_names(root, names_dir)?;
        // Load manifest.json from the tokens root when present.
        let manifest_path = root.join("manifest.json");
        if manifest_path.is_file() {
            if let Ok(text) = std::fs::read_to_string(&manifest_path) {
                if let Ok(val) = serde_json::from_str(&text) {
                    graph.manifest = val;
                }
            }
        }
        if let Some(dir) = mode_sets_dir {
            if dir.is_dir() {
                let (sets, side) = Self::load_spec_mode_sets_with_identity(dir)?;
                graph.mode_sets.extend(sets);
                graph.identity.merge(side);
                // Rebuild now that mode_sets is complete: legacy_name_index's
                // scale/colorScheme tie-break (see rebuild_legacy_name_index)
                // reads mode_sets for its defaults, and it was already built
                // once, with none, inside from_json_dir_with_names above.
                graph.rebuild_legacy_name_index();
            }
        }
        if let Some(dir) = components_dir {
            if dir.is_dir() {
                graph.components = Self::load_spec_components(dir)?;
            }
        }
        Ok(graph)
    }

    /// Load tokens with optional spec catalog directories including the fields catalog.
    ///
    /// Combines [`Self::from_json_dir_with_catalogs`] (mode sets + components) with
    /// optional fields loading. The manifest is always loaded from
    /// `root/manifest.json` when present, regardless of `fields_dir`.
    pub fn from_json_dir_with_all_catalogs(
        root: &Path,
        mode_sets_dir: Option<&Path>,
        components_dir: Option<&Path>,
        fields_dir: Option<&Path>,
    ) -> Result<Self, CoreError> {
        let mut graph =
            Self::from_json_dir_with_names_and_catalogs(root, None, mode_sets_dir, components_dir)?;
        if let Some(dir) = fields_dir {
            if dir.is_dir() {
                let (fields, side) = Self::load_spec_fields_with_identity(dir)?;
                graph.fields = fields;
                graph.identity.merge(side);
            }
        }
        Ok(graph)
    }

    /// Load a graph for `root`, using the derived embedded-database cache when
    /// the `cache` feature is enabled.
    ///
    /// Drop-in replacement for [`Self::from_json_dir`]. See also
    /// [`Self::open_cached_with_index`] when the persisted query index is needed.
    pub fn open_cached(root: &Path) -> Result<Self, CoreError> {
        Self::open_cached_with_catalogs(root, None, None)
    }

    /// Load a graph with optional spec catalog directories from cache or JSON.
    pub fn open_cached_with_catalogs(
        root: &Path,
        mode_sets_dir: Option<&Path>,
        components_dir: Option<&Path>,
    ) -> Result<Self, CoreError> {
        #[cfg(feature = "cache")]
        {
            crate::cache::open_cached_with_catalogs(root, mode_sets_dir, components_dir)
        }
        #[cfg(not(feature = "cache"))]
        {
            Self::from_json_dir_with_catalogs(root, mode_sets_dir, components_dir)
        }
    }

    /// Load a graph and its query index together from cache or JSON.
    ///
    /// On a cache hit the `idx_*` multimap tables are hydrated without an
    /// in-memory rebuild. When the `cache` feature is disabled this builds the
    /// index from the JSON-loaded graph.
    pub fn open_cached_with_index(root: &Path) -> Result<(Self, query::TokenIndex), CoreError> {
        Self::open_cached_with_index_with_catalogs(root, None, None)
    }

    /// Load a graph and query index with optional spec catalog directories.
    pub fn open_cached_with_index_with_catalogs(
        root: &Path,
        mode_sets_dir: Option<&Path>,
        components_dir: Option<&Path>,
    ) -> Result<(Self, query::TokenIndex), CoreError> {
        #[cfg(feature = "cache")]
        {
            let loaded = crate::cache::open_cached_with_index_with_catalogs(
                root,
                mode_sets_dir,
                components_dir,
            )?;
            Ok((loaded.graph, loaded.index))
        }
        #[cfg(not(feature = "cache"))]
        {
            let graph = Self::from_json_dir_with_catalogs(root, mode_sets_dir, components_dir)?;
            let index = query::TokenIndex::build(&graph);
            Ok((graph, index))
        }
    }

    /// Build a graph from legacy Spectrum token sources (`*.json` token maps).
    ///
    /// Also handles cascade-format files: if the top-level JSON value is an array,
    /// each element is keyed by `"<canonical_file_path>:<array_index>"` — a key
    /// that is always unique regardless of UUID or name-object collisions. This
    /// ensures SPEC-004 (duplicate UUID) and SPEC-006 (duplicate name object)
    /// can inspect every token. UUIDs are indexed separately in `uuid_index` for
    /// alias `$ref` resolution.
    ///
    /// Pass `names_dir` to merge sidecar name objects at ingest so that relational
    /// rules (SPEC-042, SPEC-043, SPEC-018…022, cascade, diff, query) can read
    /// `record.raw["name"]` as usual.  An inline `name` in a token JSON always
    /// wins over the sidecar (forward compat during migration).  Sidecar slugs
    /// that don't match any token are silently skipped.
    pub fn from_json_dir_with_names(
        root: &Path,
        names_dir: Option<&Path>,
    ) -> Result<Self, CoreError> {
        let sidecar = match names_dir {
            Some(dir) if dir.is_dir() => Self::load_sidecar_names(dir)?,
            _ => HashMap::new(),
        };
        let mut g = TokenGraph::default();
        g.load_dataset_registry(root);
        for path in discover_json_files(root)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;

            // Cascade format: top-level array of token objects.
            if let Some(arr) = value.as_array() {
                for (idx, token_val) in arr.iter().enumerate() {
                    let Some(tok_obj) = token_val.as_object() else {
                        continue;
                    };
                    // Key is always unique: duplicate UUIDs / name objects both
                    // land in the graph so SPEC-004 and SPEC-006 can detect them.
                    let key = format!("{}:{}", path.display(), idx);
                    let schema_url = tok_obj
                        .get("$schema")
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                    let uuid = tok_obj
                        .get("uuid")
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                    let alias_target = extract_alias_target(tok_obj);
                    // Register UUID → key for cascade alias resolution.
                    if let Some(u) = &uuid {
                        g.uuid_index.entry(u.clone()).or_insert_with(|| key.clone());
                    }
                    // Register conceptId → key so that aliases pointing at the
                    // set-level UUID (emitted by the forward migration when a
                    // legacy alias targets a color-set or scale-set token) can
                    // resolve.  `or_insert_with` keeps the first mode (stable)
                    // as a context-free fallback in uuid_index; concept_id_index
                    // accumulates ALL children for context-aware selection.
                    if let Some(su) = tok_obj.get("conceptId").and_then(|v| v.as_str()) {
                        g.uuid_index
                            .entry(su.to_string())
                            .or_insert_with(|| key.clone());
                        g.concept_id_index
                            .entry(su.to_string())
                            .or_default()
                            .push(key.clone());
                    }
                    // Register legacy name → key so inline composite `{name}`
                    // refs can resolve against cascade tokens (keyed file:index).
                    if let Some(name_val) = tok_obj.get("name") {
                        if let Some(legacy_key) = extract_legacy_key_in(g.registry(), name_val) {
                            g.legacy_name_index
                                .entry(legacy_key)
                                .or_insert_with(|| key.clone());
                        }
                    }
                    g.tokens.insert(
                        key.clone(),
                        TokenRecord {
                            name: key,
                            file: path.clone(),
                            index: idx,
                            schema_url,
                            uuid,
                            alias_target,
                            raw: token_val.clone(),
                            layer: Layer::Foundation,
                        },
                    );
                }
                continue;
            }

            let Some(obj) = value.as_object() else {
                continue;
            };

            if looks_like_mode_set_doc(obj) {
                if let Some(d) = parse_mode_set(&path, obj)? {
                    g.mode_sets.push(d);
                    g.identity.record_mode_set(obj);
                }
                continue;
            }

            if !looks_like_token_file(obj) {
                continue;
            }

            for (token_name, token_val) in obj {
                let Some(tok_obj) = token_val.as_object() else {
                    continue;
                };
                let schema_url = tok_obj
                    .get("$schema")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let uuid = tok_obj
                    .get("uuid")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let alias_target = extract_alias_target(tok_obj);
                // Merge sidecar name when token has no inline `name` field.
                let raw = if !tok_obj.contains_key("name") {
                    if let Some(name_val) = sidecar.get(token_name) {
                        let mut merged = tok_obj.clone();
                        merged.insert("name".to_string(), name_val.clone());
                        Value::Object(merged)
                    } else {
                        token_val.clone()
                    }
                } else {
                    token_val.clone()
                };
                g.tokens.insert(
                    token_name.clone(),
                    TokenRecord {
                        name: token_name.clone(),
                        file: path.clone(),
                        index: 0,
                        schema_url,
                        uuid,
                        alias_target,
                        raw,
                        layer: Layer::Foundation,
                    },
                );
            }
        }
        Ok(g)
    }

    /// Load spec-format mode set declarations from a dedicated catalog directory.
    ///
    /// Each file must be a JSON object conforming to `mode-set.schema.json`
    /// (fields: `name`, `modes`, `default`). Returns all successfully parsed
    /// declarations; silently skips files that do not match the mode set shape.
    pub fn load_spec_mode_sets(dir: &Path) -> Result<Vec<ModeSetRecord>, CoreError> {
        Ok(Self::load_spec_mode_sets_with_identity(dir)?.0)
    }

    /// [`Self::load_spec_mode_sets`] plus the uuids found on the declarations (the mode
    /// set's own `uuid` and the `uuid` of any mode written in object form).
    pub fn load_spec_mode_sets_with_identity(
        dir: &Path,
    ) -> Result<(Vec<ModeSetRecord>, crate::identity::IdentitySide), CoreError> {
        let mut out = Vec::new();
        let mut side = crate::identity::IdentitySide::default();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            if let Some(obj) = value.as_object() {
                if let Some(d) = parse_mode_set(&path, obj)? {
                    out.push(d);
                    side.record_mode_set(obj);
                }
            }
        }
        Ok((out, side))
    }

    /// Merge tokens for tests / conformance (global token id → record).
    pub fn from_pairs(entries: Vec<(String, PathBuf, Value)>) -> Self {
        let mut tokens = HashMap::new();
        let mut uuid_index = HashMap::new();
        let mut concept_id_index: HashMap<String, Vec<String>> = HashMap::new();
        // `from_pairs` uses the entry name as the graph key (object-format style),
        // so no separate legacy_name_index entry is needed — tokens.get(name) works.
        let legacy_name_index = HashMap::new();
        for (name, file, raw) in entries {
            let tok_obj = raw.as_object();
            let schema_url = tok_obj
                .and_then(|o| o.get("$schema"))
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let uuid = tok_obj
                .and_then(|o| o.get("uuid"))
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let alias_target = tok_obj.and_then(extract_alias_target);
            if let Some(u) = &uuid {
                uuid_index.entry(u.clone()).or_insert_with(|| name.clone());
            }
            if let Some(su) = tok_obj
                .and_then(|o| o.get("conceptId"))
                .and_then(|v| v.as_str())
            {
                uuid_index
                    .entry(su.to_string())
                    .or_insert_with(|| name.clone());
                concept_id_index
                    .entry(su.to_string())
                    .or_default()
                    .push(name.clone());
            }
            tokens.insert(
                name.clone(),
                TokenRecord {
                    name,
                    file,
                    index: 0,
                    schema_url,
                    uuid,
                    alias_target,
                    raw,
                    layer: Layer::Foundation,
                },
            );
        }
        Self {
            registry: RegistryHandle::default(),
            foundation_registry: None,
            registry_warnings: Vec::new(),
            peer_manifests: Vec::new(),
            tokens,
            mode_sets: Vec::new(),
            identity: Default::default(),
            components: Vec::new(),
            platform_extensions: Vec::new(),
            component_option_extensions: Vec::new(),
            guidelines: Vec::new(),
            fields: Vec::new(),
            relationships: Vec::new(),
            visuals: Vec::new(),
            behaviors: Vec::new(),
            behavior_patterns: Vec::new(),
            behavior_bindings: Vec::new(),
            icons: Vec::new(),
            relationship_tokens: HashMap::new(),
            relationship_tokens_by_key: HashMap::new(),
            manifest: serde_json::Value::Null,
            component_aliases: HashMap::new(),
            uuid_index,
            legacy_name_index,
            concept_id_index,
        }
    }

    /// Build a graph from full `TokenRecord`s, preserving each record's `layer`.
    ///
    /// Use instead of `from_pairs` when layer information must be retained
    /// (e.g. after loading a product-context overlay).
    pub fn from_records(records: Vec<TokenRecord>) -> Self {
        let mut tokens = HashMap::new();
        let mut uuid_index = HashMap::new();
        let mut concept_id_index: HashMap<String, Vec<String>> = HashMap::new();
        for record in records {
            if let Some(u) = &record.uuid {
                uuid_index
                    .entry(u.clone())
                    .or_insert_with(|| record.name.clone());
            }
            if let Some(su) = record.raw.get("conceptId").and_then(|v| v.as_str()) {
                uuid_index
                    .entry(su.to_string())
                    .or_insert_with(|| record.name.clone());
                concept_id_index
                    .entry(su.to_string())
                    .or_default()
                    .push(record.name.clone());
            }
            tokens.insert(record.name.clone(), record);
        }
        let mut graph = Self {
            registry: RegistryHandle::default(),
            foundation_registry: None,
            registry_warnings: Vec::new(),
            peer_manifests: Vec::new(),
            tokens,
            mode_sets: Vec::new(),
            identity: Default::default(),
            components: Vec::new(),
            platform_extensions: Vec::new(),
            component_option_extensions: Vec::new(),
            guidelines: Vec::new(),
            fields: Vec::new(),
            relationships: Vec::new(),
            visuals: Vec::new(),
            behaviors: Vec::new(),
            behavior_patterns: Vec::new(),
            behavior_bindings: Vec::new(),
            icons: Vec::new(),
            relationship_tokens: HashMap::new(),
            relationship_tokens_by_key: HashMap::new(),
            manifest: serde_json::Value::Null,
            component_aliases: HashMap::new(),
            uuid_index,
            legacy_name_index: HashMap::new(),
            concept_id_index,
        };
        // `records`' order is whatever the caller supplied (e.g. the cache's
        // `hydrate` iterates a `redb` table in lexicographic key order, not
        // the tokens' original file/array order) — build `legacy_name_index`
        // via the same deterministic "desktop"/"light" tie-break used
        // elsewhere, rather than first-wins over an arbitrary order.
        graph.rebuild_legacy_name_index();
        graph
    }

    /// Load a `product-context.json` and insert Product-layer tokens into the graph.
    ///
    /// For each override `{uuid, value}` in the document, the corresponding Foundation
    /// token is looked up by UUID; a synthetic Product-layer `TokenRecord` is created
    /// that inherits the Foundation token's `name` object but carries the override value.
    /// Net-new tokens in `extensions.tokens` are inserted directly at Product layer.
    pub fn load_product_context(&mut self, path: &Path) -> Result<(), CoreError> {
        let text = std::fs::read_to_string(path)?;
        let doc: Value = serde_json::from_str(&text)?;

        // Process overrides: each must reference an existing Foundation token by UUID.
        if let Some(overrides) = doc.get("overrides").and_then(|v| v.as_array()) {
            for (idx, entry) in overrides.iter().enumerate() {
                let Some(uuid_str) = entry.get("uuid").and_then(|v| v.as_str()) else {
                    continue;
                };
                let Some(override_value) = entry.get("value") else {
                    continue;
                };

                // Find the Foundation token's name object via uuid_index.
                // Skip overrides that reference an unknown UUID — inserting a synthetic
                // token with "name": null would silently corrupt downstream validation.
                let Some(name_obj) = self
                    .uuid_index
                    .get(uuid_str)
                    .and_then(|k| self.tokens.get(k))
                    .and_then(|t| t.raw.get("name"))
                    .cloned()
                else {
                    continue;
                };

                // Synthesize a Product-layer token with the same name object and override value.
                let mut synthetic_raw = serde_json::json!({
                    "name": name_obj,
                    "value": override_value,
                    "uuid": uuid_str,
                });
                if let Some(rationale) = entry.get("rationale") {
                    synthetic_raw["rationale"] = rationale.clone();
                }

                let key = format!("product-context:{uuid_str}:{idx}");
                self.tokens.insert(
                    key.clone(),
                    TokenRecord {
                        name: key,
                        file: path.to_path_buf(),
                        index: idx,
                        schema_url: None,
                        uuid: Some(uuid_str.to_string()),
                        alias_target: None,
                        raw: synthetic_raw,
                        layer: Layer::Product,
                    },
                );
            }
        }

        // Process extensions.tokens: insert each as a Product-layer token.
        if let Some(ext_tokens) = doc
            .get("extensions")
            .and_then(|v| v.get("tokens"))
            .and_then(|v| v.as_array())
        {
            for (idx, token_val) in ext_tokens.iter().enumerate() {
                let Some(tok_obj) = token_val.as_object() else {
                    continue;
                };
                let uuid = tok_obj
                    .get("uuid")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let alias_target = extract_alias_target(tok_obj);
                let key = format!("product-context-ext:{}:{}", path.display(), idx);
                if let Some(u) = &uuid {
                    self.uuid_index
                        .entry(u.clone())
                        .or_insert_with(|| key.clone());
                }
                self.tokens.insert(
                    key.clone(),
                    TokenRecord {
                        name: key,
                        file: path.to_path_buf(),
                        index: idx,
                        schema_url: None,
                        uuid,
                        alias_target,
                        raw: token_val.clone(),
                        layer: Layer::Product,
                    },
                );
            }
        }

        Ok(())
    }

    /// Entries of an inline `includeNames` that match nothing in this graph, as
    /// (`"tokens"` or `"relationships"`, index, name). Call it on the foundation graph.
    pub fn unmatched_include_names(&self, manifest: &Value) -> Vec<(&'static str, usize, String)> {
        let Some(names) = manifest.get("includeNames").filter(|v| v.is_object()) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        for kind in ["tokens", "relationships"] {
            let Some(list) = names.get(kind).and_then(Value::as_array) else {
                continue;
            };
            // Each lookup set is built only when its array is present.
            let known: HashSet<String> = if kind == "tokens" {
                self.tokens
                    .values()
                    .filter_map(|r| {
                        r.raw
                            .get("name")
                            .and_then(|n| extract_legacy_key_in(self.registry(), n))
                    })
                    .collect()
            } else {
                self.relationships
                    .iter()
                    .filter_map(|r| r.uuid.clone())
                    .collect()
            };
            for (i, n) in list.iter().filter_map(Value::as_str).enumerate() {
                if !known.contains(n) {
                    out.push((kind, i, n.to_string()));
                }
            }
        }
        out
    }

    /// Apply a Layer 2 **platform manifest** to this (foundation) graph in place.
    ///
    /// Implements the Foundation → Platform cascade from `spec/manifest.md` and
    /// `spec/cascade.md`. The manifest is the platform-layer analog of the
    /// product-context overlay handled by [`Self::load_product_context`].
    ///
    /// Steps (applied in order):
    /// 0. `includeNames` is checked against the foundation set first (a name that
    ///    matches nothing is [`CoreError::ParseError`], SPEC-133); it then narrows
    ///    tokens and relationships between `include` and `exclude` in step 1.
    /// 1. `include` / `exclude` — filter the foundation token set using the
    ///    query grammar (`spec/query.md`). When `include` is present and
    ///    non-empty, only tokens matching at least one include query are kept;
    ///    `exclude` then removes tokens matching any exclude query. Each entry
    ///    MUST be a parseable query (SPEC-039); a parse error is surfaced as
    ///    [`CoreError::QueryParse`].
    /// 2. `overrides` — typed overrides inserted at [`Layer::Platform`]. Each
    ///    `overrides[].target` string is resolved in order: (a) when it contains
    ///    `=` or `!=`, as a query expression (may match multiple tokens); (b)
    ///    otherwise as a token UUID via the graph's UUID index; (c) otherwise as
    ///    a graph key (legacy slug or cascade `"file:index"` key). Each override
    ///    MUST preserve the target token's value JSON type
    ///    (`spec/cascade.md` type safety / SPEC-006); a type change is a
    ///    [`CoreError::ParseError`]. The replaced record keeps every original field
    ///    and gains `overriddenBy` (`{platform}` or `{manifest}`) and `overriddenFrom`
    ///    (the first, foundation `value` or `$ref`). An entry with a `name` object also
    ///    renames the token: same `uuid`, new `name`, the old name resolves no more, and
    ///    `overriddenFrom` gains the old `name`. A rename that targets several tokens, or
    ///    that takes a name another token has, is [`CoreError::ParseError`] (`MANIFEST-013`).
    /// 3. `extensions.tokens` — net-new platform tokens inserted at
    ///    [`Layer::Platform`].
    /// 4. `modeSetRestrictions` — returned so the caller can seed a
    ///    [`crate::cascade::ResolutionContext`]; restrictions are enforced at
    ///    resolution time, not by mutating the graph.
    ///
    /// The caller is responsible for Layer 1 schema validation of the manifest
    /// (see [`crate::schema::validate_manifest`]); this method assumes a
    /// structurally valid document and ignores fields it does not recognize.
    pub fn apply_platform_manifest(
        &mut self,
        manifest: &Value,
    ) -> Result<PlatformManifest, CoreError> {
        // 0. extensions.registry — terms the manifest adds to a registry. First, so every
        // later step and the validation rules read the vocabulary the manifest completes.
        if let Some(by_registry) = manifest
            .get("extensions")
            .and_then(|e| e.get("registry"))
            .and_then(Value::as_object)
        {
            let mut merged: Option<RegistryData> = None;
            for (name, terms) in by_registry {
                let terms = terms.as_array().map_or(&[][..], Vec::as_slice);
                let base = merged.as_ref().unwrap_or_else(|| self.registry());
                merged = Some(base.with_extra_terms(name, terms).map_err(|why| {
                    CoreError::ParseError(format!(
                        "platform manifest extensions.registry/{name}: {why}"
                    ))
                })?);
            }
            if let Some(registry) = merged {
                self.set_registry(std::sync::Arc::new(registry));
            }
        }
        // extensions.fields — into the registry's field catalog too, so naming, SPEC-102/103,
        // queries and the builder see a manifest field like a foundation one. Step 7 keeps the
        // graph's field list.
        if let Some(fields) = manifest
            .get("extensions")
            .and_then(|e| e.get("fields"))
            .and_then(Value::as_array)
        {
            let merged = self.registry().with_extra_fields(fields).map_err(|why| {
                CoreError::ParseError(format!(
                    "MANIFEST-018 (validate-manifest): platform manifest extensions.{why}"
                ))
            })?;
            self.set_registry(std::sync::Arc::new(merged));
        }
        // Name keys a query may use, taken before include and exclude prune the graph.
        let known_keys = query::manifest_query_keys(self);
        // includeNames are checked against the foundation set, before any filter.
        if let Some((kind, index, name)) = self.unmatched_include_names(manifest).first() {
            let file = manifest
                .get("includeNamesFile")
                .and_then(Value::as_str)
                .map_or_else(String::new, |f| format!(" (names file {f})"));
            return Err(CoreError::ParseError(format!(
                "SPEC-133: {}{file}",
                include_name_message(kind, *index, name)
            )));
        }
        // 1. include / exclude filtering.
        if let Some(entries) = manifest.get("include").and_then(|v| v.as_array()) {
            if !entries.is_empty() {
                let mut keep: HashSet<String> = HashSet::new();
                for entry in entries {
                    let Some(s) = entry.as_str() else { continue };
                    let filter = query::parse_manifest_query(s)?;
                    query::check_manifest_keys(&known_keys, &filter)?;
                    for rec in query::filter(self, &filter) {
                        keep.insert(rec.name.clone());
                    }
                }
                self.tokens.retain(|k, _| keep.contains(k));
            }
        }
        match manifest.get("includeNames") {
            Some(Value::String(path)) => {
                return Err(CoreError::ParseError(format!(
                    "manifest includeNames file {path:?} was not loaded; \
                     load the manifest with manifest::load_configured_manifest"
                )));
            }
            Some(names @ Value::Object(_)) => {
                if let Some(keep) = string_set(names.get("tokens")) {
                    let reg = self.registry.0.clone();
                    self.tokens.retain(|_, r| {
                        r.raw
                            .get("name")
                            .and_then(|n| extract_legacy_key_in(&reg, n))
                            .is_some_and(|k| keep.contains(&k))
                    });
                }
                if let Some(keep) = string_set(names.get("relationships")) {
                    self.relationships
                        .retain(|r| r.uuid.as_ref().is_some_and(|u| keep.contains(u)));
                }
            }
            _ => {}
        }
        if let Some(entries) = manifest.get("exclude").and_then(|v| v.as_array()) {
            let mut drop: HashSet<String> = HashSet::new();
            for entry in entries {
                let Some(s) = entry.as_str() else { continue };
                let filter = query::parse_manifest_query(s)?;
                query::check_manifest_keys(&known_keys, &filter)?;
                for rec in query::filter(self, &filter) {
                    drop.insert(rec.name.clone());
                }
            }
            if !drop.is_empty() {
                self.tokens.retain(|k, _| !drop.contains(k));
            }
        }
        // Rebuild the UUID index so override/alias resolution below cannot point
        // at tokens that were just filtered out.
        self.rebuild_uuid_index();
        self.rebuild_legacy_name_index();

        // 1b. extensions.components `op: rename` — one pass over the applied graph, before any
        // override reads a token by name.
        self.apply_component_renames(manifest)?;
        let mode_set_renames = self.apply_mode_set_renames(manifest)?;

        // 2. overrides — typed, Platform layer, type-preserving.
        let mut unmatched_overrides: Vec<UnmatchedOverride> = Vec::new();
        if let Some(overrides) = manifest.get("overrides").and_then(|v| v.as_array()) {
            for (idx, entry) in overrides.iter().enumerate() {
                let Some(target) = entry.get("target").and_then(|v| v.as_str()) else {
                    continue;
                };
                let matches = self.resolve_override_targets(target, &known_keys)?;
                let matches_len = matches.len();
                if matches.is_empty() {
                    unmatched_overrides.push(UnmatchedOverride {
                        index: idx,
                        target: target.to_string(),
                    });
                }
                for (shadowed_key, name_obj, orig_value, uuid) in matches {
                    // Start from the foundation record so $schema, $valueType, lifecycle,
                    // description and the rest survive the override (p6ga.8.9).
                    let mut synthetic = match self.tokens.get(&shadowed_key).map(|r| &r.raw) {
                        Some(Value::Object(m)) => m.clone(),
                        _ => {
                            let mut m = serde_json::Map::new();
                            m.insert("name".to_string(), name_obj);
                            m
                        }
                    };
                    let renames = entry.get("name");
                    let sets_value = entry.get("value").is_some() || entry.get("$ref").is_some();
                    let sets_lifecycle = OVERRIDE_LIFECYCLE_FIELDS
                        .iter()
                        .any(|f| entry.get(*f).is_some());
                    let mut previous = if !sets_value && (renames.is_some() || sets_lifecycle) {
                        serde_json::json!({})
                    } else if let Some(v) = synthetic.get("value") {
                        serde_json::json!({ "value": v })
                    } else {
                        serde_json::json!({ "$ref": synthetic.get("$ref") })
                    };
                    let mut renamed_from: Option<String> = None;
                    if let Some(new_name) = renames {
                        let named = self.tokens_named_by(target).max(matches_len);
                        if named > 1 {
                            return Err(CoreError::ParseError(format!(
                                "MANIFEST-013: manifest overrides[{idx}] for target {target:?} \
                                 renames {named} tokens; a rename targets one token (use a uuid)"
                            )));
                        }
                        if !new_name.is_object() {
                            return Err(CoreError::ParseError(format!(
                                "MANIFEST-013: manifest overrides[{idx}] name must be a name object"
                            )));
                        }
                        let old_legacy = synthetic
                            .get("name")
                            .and_then(|n| extract_legacy_key_in(self.registry(), n));
                        if let Some(other) = self.rename_collision(&shadowed_key, new_name) {
                            return Err(CoreError::ParseError(format!(
                                "MANIFEST-013: manifest overrides[{idx}] renames {target:?} to a name \
                                 that token '{other}' already has"
                            )));
                        }
                        if let (Some(old), Some(map)) =
                            (synthetic.get("name").cloned(), previous.as_object_mut())
                        {
                            map.insert("name".to_string(), old);
                        }
                        synthetic.insert("name".to_string(), new_name.clone());
                        renamed_from = old_legacy;
                    }
                    if let Some(new_value) = entry.get("value") {
                        if let Some(orig) = &orig_value {
                            if json_kind(orig) != json_kind(new_value) {
                                return Err(CoreError::ParseError(format!(
                                    "manifest overrides[{idx}] for target {target:?} changes value \
                                     type from {} to {} (violates cascade type safety)",
                                    json_kind(orig),
                                    json_kind(new_value),
                                )));
                            }
                        }
                        synthetic.remove("$ref");
                        synthetic.insert("value".to_string(), new_value.clone());
                    } else if let Some(ref_val) = entry.get("$ref") {
                        synthetic.remove("value");
                        synthetic.insert("$ref".to_string(), ref_val.clone());
                    } else if renames.is_none() && !sets_lifecycle {
                        continue;
                    }
                    if sets_lifecycle {
                        let mut lifecycle = match synthetic.get("lifecycle") {
                            Some(Value::Object(m)) => m.clone(),
                            _ => serde_json::Map::new(),
                        };
                        for f in OVERRIDE_LIFECYCLE_FIELDS {
                            if let Some(v) = entry.get(f) {
                                lifecycle.insert(f.to_string(), v.clone());
                            }
                        }
                        synthetic.insert("lifecycle".to_string(), Value::Object(lifecycle));
                    }
                    if let Some(u) = &uuid {
                        synthetic.insert("uuid".to_string(), Value::String(u.clone()));
                    }
                    // Last override wins for the value; the first one's `overriddenFrom`
                    // is kept so it always holds the foundation value.
                    synthetic.entry("overriddenFrom").or_insert(previous);
                    let by = match manifest.get("platform").and_then(|v| v.as_str()) {
                        Some(p) => serde_json::json!({ "platform": p }),
                        None => serde_json::json!({ "manifest": "manifest.json" }),
                    };
                    synthetic.insert("overriddenBy".to_string(), by);
                    let raw = Value::Object(synthetic);
                    let alias_target = raw.as_object().and_then(extract_alias_target);
                    // Reuse the shadowed record's own key so the override *replaces*
                    // the Foundation-layer entry in place, rather than shadowing it
                    // under a synthetic key — leaving no stale duplicate behind for
                    // callers to accidentally see (spectrum-design-data-h890.10).
                    let mut key = shadowed_key.clone();
                    // An object-format token is keyed by its own legacy name: a rename moves the
                    // key too, so the old name stops resolving by direct key lookup.
                    if let Some(old) = &renamed_from {
                        if *old == key {
                            if let Some(new_key) = raw
                                .get("name")
                                .and_then(|n| extract_legacy_key_in(self.registry(), n))
                            {
                                self.tokens.remove(&key);
                                key = new_key;
                            }
                        }
                    }
                    if let Some(u) = &uuid {
                        self.uuid_index.insert(u.clone(), key.clone());
                    }
                    self.tokens.insert(
                        key.clone(),
                        TokenRecord {
                            name: key,
                            file: PathBuf::from("manifest.json"),
                            index: idx,
                            schema_url: None,
                            uuid,
                            alias_target,
                            raw,
                            layer: Layer::Platform,
                        },
                    );
                    if renames.is_some() {
                        // The old name must stop resolving and the new one start to.
                        self.rebuild_uuid_index();
                        self.rebuild_legacy_name_index();
                    }
                }
            }
        }

        // 3. extensions.tokens — net-new Platform-layer tokens.
        if let Some(ext_tokens) = manifest
            .get("extensions")
            .and_then(|v| v.get("tokens"))
            .and_then(|v| v.as_array())
        {
            for (idx, token_val) in ext_tokens.iter().enumerate() {
                let Some(tok_obj) = token_val.as_object() else {
                    continue;
                };
                let uuid = tok_obj
                    .get("uuid")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let schema_url = tok_obj
                    .get("$schema")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let alias_target = extract_alias_target(tok_obj);
                let key = format!("platform-ext:{idx}");
                if let Some(u) = &uuid {
                    self.uuid_index
                        .entry(u.clone())
                        .or_insert_with(|| key.clone());
                }
                self.tokens.insert(
                    key.clone(),
                    TokenRecord {
                        name: key,
                        file: PathBuf::from("manifest.json"),
                        index: idx,
                        schema_url,
                        uuid,
                        alias_target,
                        raw: token_val.clone(),
                        layer: Layer::Platform,
                    },
                );
            }
        }

        // 4. modeSetRestrictions — returned for the resolution context.
        let mut mode_set_restrictions: HashMap<String, Vec<String>> = HashMap::new();
        if let Some(obj) = manifest
            .get("modeSetRestrictions")
            .and_then(|v| v.as_object())
        {
            for (ms_name, restr) in obj {
                // An old name is read as the new one, unless it is itself some set's new name
                // (a swap), where it already means the new set.
                let reads_old = !mode_set_renames.values().any(|n| n == ms_name);
                if let Some(new) = mode_set_renames.get(ms_name).filter(|_| reads_old) {
                    if obj.contains_key(new) {
                        return Err(CoreError::ParseError(format!(
                            "MANIFEST-013: manifest modeSetRestrictions names the renamed mode set \
                             both as '{ms_name}' and '{new}'; keep one"
                        )));
                    }
                }
                let ms_name = mode_set_renames
                    .get(ms_name)
                    .filter(|_| reads_old)
                    .unwrap_or(ms_name);
                if let Some(allowed) = restr.get("allowed").and_then(|v| v.as_array()) {
                    let modes: Vec<String> = allowed
                        .iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect();
                    if !modes.is_empty() {
                        mode_set_restrictions.insert(ms_name.clone(), modes);
                    }
                }
            }
        }

        // 5. extensions.components — platform-local component specs, add-or-replace
        // by name into the component catalog.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("components"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                // A rename was applied in step 1b.
                if entry.get("op").and_then(Value::as_str) == Some("rename") {
                    continue;
                }
                let Some(name) = entry.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                // `op` belongs to the manifest's entry (MANIFEST-016), not to the record.
                let mut raw = entry.clone();
                if let Some(o) = raw.as_object_mut() {
                    o.remove("op");
                }
                let record = ComponentRecord {
                    name: name.to_string(),
                    file: PathBuf::from("manifest.json"),
                    raw,
                    layer: Layer::Platform,
                };
                upsert_by_key(&mut self.components, |c| c.name == name, record);
            }
        }

        // 5b. extensions.implementations — platform-owned refinements of a
        // component's `implementations` rows. Runs after 5 so a fragment may
        // target a platform-local component. Rows are upserted, never
        // whole-array replaced, so other implementations' rows survive.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("implementations"))
            .and_then(|v| v.as_array())
        {
            let platform_id = manifest.get("platform").and_then(|v| v.as_str());
            for entry in entries {
                merge_implementation_fragment(&mut self.components, entry, platform_id)?;
            }
        }

        // 5c. extensions.visuals — platform-owned recipes replace the foundation
        // recipe of the same component entirely (replace-only, proposal 014 D2).
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("visuals"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                let (Some(file), Some(recipe)) = (
                    entry.get("file").and_then(|v| v.as_str()),
                    entry.get("recipe"),
                ) else {
                    continue;
                };
                let Some(component) = recipe.get("component").and_then(|v| v.as_str()) else {
                    continue;
                };
                let record = VisualRecord {
                    component: component.to_string(),
                    file: PathBuf::from(file),
                    raw: recipe.clone(),
                    layer: Layer::Platform,
                };
                upsert_by_key(&mut self.visuals, |v| v.component == component, record);
            }
        }

        // 5d. componentAliases — consulted only by `canonical_component`; SPEC-081
        // validates the entries.
        if let Some(obj) = manifest.get("componentAliases").and_then(|v| v.as_object()) {
            self.component_aliases = obj
                .iter()
                .filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string())))
                .collect();
        }

        // 6. extensions.platformExtensions — platform terminology keyed by
        // (platform, extends). Validate targets after mode-set edits below.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("platformExtensions"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                let Some(platform) = entry.get("platform").and_then(|v| v.as_str()) else {
                    continue;
                };
                if let Some(extends) = entry.get("extends").and_then(|v| v.as_str()) {
                    let record = PlatformExtensionRecord {
                        platform: platform.to_string(),
                        extends: extends.to_string(),
                        raw: entry.clone(),
                    };
                    upsert_by_key(
                        &mut self.platform_extensions,
                        |r| r.platform == platform && r.extends == extends,
                        record,
                    );
                }
                // `componentOptions` — per-component option/prop aliasing, not backed
                // by a shared registry (see `ComponentOptionExtensionRecord`). Not
                // mutually exclusive with `extends` above; the schema's `anyOf` only
                // requires an entry to carry at least one of the two.
                if let Some(component_options) =
                    entry.get("componentOptions").and_then(|v| v.as_array())
                {
                    for opt in component_options {
                        let (Some(component), Some(option)) = (
                            opt.get("component").and_then(|v| v.as_str()),
                            opt.get("option").and_then(|v| v.as_str()),
                        ) else {
                            continue;
                        };
                        // Mirrors the extends/termId check above: a typo'd component or
                        // option name must fail loudly here, not silently produce a
                        // dangling alias no component declaration ever resolves.
                        let component_record = self
                            .components
                            .iter()
                            .find(|c| c.name == component)
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "platform manifest extensions.platformExtensions \
                                         ({platform}) componentOptions references component \
                                         \"{component}\" which does not exist"
                                ))
                            })?;
                        let option_record = component_record
                            .raw
                            .get("options")
                            .and_then(|options| options.get(option));
                        if option_record.is_none() {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.platformExtensions \
                                 ({platform}) componentOptions references option \
                                 \"{option}\" which does not exist on component \"{component}\""
                            )));
                        }
                        if let Some(value_aliases) = opt.get("values").and_then(Value::as_array) {
                            let canonical_values = option_record
                                .and_then(|option| option.get("values"))
                                .and_then(Value::as_array)
                                .ok_or_else(|| {
                                    CoreError::ParseError(format!(
                                        "platform manifest extensions.platformExtensions \
                                         ({platform}) componentOptions maps values for option \
                                         \"{option}\" on component \"{component}\", which has no canonical values"
                                    ))
                                })?;
                            for alias in value_aliases {
                                let Some(value) = alias.get("value").and_then(Value::as_str) else {
                                    continue;
                                };
                                if !canonical_values.iter().any(|canonical| {
                                    canonical.get("value").and_then(Value::as_str) == Some(value)
                                }) {
                                    return Err(CoreError::ParseError(format!(
                                        "platform manifest extensions.platformExtensions \
                                         ({platform}) componentOptions value \
                                         \"{value}\" is not declared on component \
                                         \"{component}\" option \"{option}\""
                                    )));
                                }
                            }
                        }
                        let record = ComponentOptionExtensionRecord {
                            platform: platform.to_string(),
                            component: component.to_string(),
                            option: option.to_string(),
                            raw: opt.clone(),
                        };
                        upsert_by_key(
                            &mut self.component_option_extensions,
                            |r| {
                                r.platform == platform
                                    && r.component == component
                                    && r.option == option
                            },
                            record,
                        );
                    }
                }
            }
        }

        // 7. extensions.fields — platform-local field declarations, add-or-replace
        // by name into the field catalog. `extensions.formatting.conceptOrder`
        // (if present) references field names by string, so a platform that
        // renames or removes a field it also references there is
        // self-inconsistent; that is a manifest-authoring concern, not
        // enforced here.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("fields"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                let Some(name) = entry.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                let required = entry
                    .get("required")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let description = entry
                    .get("description")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                if let Some(doc) = entry.as_object() {
                    self.identity.record_field(doc);
                }
                let record = FieldRecord {
                    name: name.to_string(),
                    required,
                    description,
                };
                upsert_by_key(&mut self.fields, |f| f.name == name, record);
            }
        }

        // 7b. extensions.modeSets — platform-local mode-set declarations and
        // edits, keyed by "op" (mirrors extensions.relationships' add/override/
        // remove grammar):
        //   - no "op", or "op": "replace": add-or-replace the whole set by name
        //     (MANIFEST-016 asks for the explicit "replace" when the name is a
        //     foundation set). New name = a clean new platform axis; existing name =
        //     the platform's version replaces it for this platform's
        //     resolution only — the foundation catalog is untouched.
        //   - "op": "addMode" / "removeMode" — add or drop a single mode value
        //     on an existing set, without restating its other modes.
        //   - "op": "setDefault" — change an existing set's default mode.
        //   - "op": "remove" — drop the whole set from this platform's
        //     resolution.
        // Every op but the plain add targets an existing set by "name" and is
        // rejected (not silently skipped) when the target, or an op-specific
        // field, is missing. Cascade specificity/matching and SPEC-005
        // (default ∈ modes) already operate on `graph.mode_sets` generically —
        // no changes needed there.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("modeSets"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                // A rename was applied in step 1b.
                if entry.get("op").and_then(Value::as_str) == Some("rename") {
                    continue;
                }
                // An "op" key present but not a string (e.g. a number or bool) must
                // not silently fall through to the plain-add path below — that would
                // treat a malformed op entry as an untargeted add and drop it via the
                // add path's own missing-modes/default `continue`, defeating the
                // "reject rather than silently skip" guarantee for ops.
                if let Some(op_value) = entry.get("op") {
                    if op_value.as_str().is_none() {
                        return Err(CoreError::ParseError(format!(
                            "platform manifest extensions.modeSets entry has a non-string \
                             \"op\" ({op_value})"
                        )));
                    }
                }
                let op = entry.get("op").and_then(|v| v.as_str());
                // Every op (unlike the plain add below) targets an existing set by
                // "name", so a missing "name" here is a manifest error, not a skip.
                let name = if op.is_some() {
                    entry.get("name").and_then(|v| v.as_str()).ok_or_else(|| {
                        CoreError::ParseError(format!(
                            "platform manifest extensions.modeSets \"{}\" entry is missing \
                             a \"name\"",
                            op.unwrap()
                        ))
                    })?
                } else {
                    let Some(name) = entry.get("name").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    name
                };
                match op {
                    None | Some("replace") => {
                        let Some(modes) = entry.get("modes").and_then(|v| v.as_array()) else {
                            continue;
                        };
                        let Some(default_mode) = entry.get("default").and_then(|v| v.as_str())
                        else {
                            continue;
                        };
                        let modes = crate::identity::mode_names(modes).map_err(|e| {
                            CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets \"{name}\": {e}"
                            ))
                        })?;
                        if let Some(doc) = entry.as_object() {
                            self.identity.record_mode_set(doc);
                        }
                        let record = ModeSetRecord {
                            file: PathBuf::from("manifest.json"),
                            name: name.to_string(),
                            modes,
                            default_mode: default_mode.to_string(),
                        };
                        upsert_by_key(&mut self.mode_sets, |m| m.name == name, record);
                    }
                    Some("addMode") => {
                        let mode = entry.get("mode").and_then(|v| v.as_str()).ok_or_else(|| {
                            CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets addMode for \"{name}\" \
                                 is missing a \"mode\""
                            ))
                        })?;
                        let target = self
                            .mode_sets
                            .iter_mut()
                            .find(|m| m.name == name)
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "platform manifest extensions.modeSets addMode targets \
                                     mode set \"{name}\" which does not exist"
                                ))
                            })?;
                        if target.modes.iter().any(|m| m == mode) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets addMode for \"{name}\" \
                                 mode \"{mode}\" already exists"
                            )));
                        }
                        target.modes.push(mode.to_string());
                    }
                    Some("removeMode") => {
                        let mode = entry.get("mode").and_then(|v| v.as_str()).ok_or_else(|| {
                            CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets removeMode for \"{name}\" \
                                 is missing a \"mode\""
                            ))
                        })?;
                        let target = self
                            .mode_sets
                            .iter_mut()
                            .find(|m| m.name == name)
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "platform manifest extensions.modeSets removeMode targets \
                                     mode set \"{name}\" which does not exist"
                                ))
                            })?;
                        if !target.modes.iter().any(|m| m == mode) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets removeMode for \"{name}\" \
                                 mode \"{mode}\" does not exist"
                            )));
                        }
                        if target.default_mode == mode {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets removeMode for \"{name}\" \
                                 cannot remove \"{mode}\" — it is the current default (use \
                                 \"setDefault\" first)"
                            )));
                        }
                        if target.modes.len() == 1 {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets removeMode for \"{name}\" \
                                 cannot remove its only remaining mode \"{mode}\""
                            )));
                        }
                        // Guard against orphaning tokens authored against this mode value:
                        // cascade matching never validates a token's mode value against the
                        // set's remaining `modes`, so a stale "mode" reference would keep
                        // matching (and could even outrank the default by specificity).
                        let referenced = self
                            .tokens
                            .values()
                            .filter(|t| {
                                t.raw
                                    .get("name")
                                    .and_then(|v| v.as_object())
                                    .and_then(|o| o.get(name))
                                    .and_then(|v| v.as_str())
                                    == Some(mode)
                            })
                            .count();
                        if referenced > 0 {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets removeMode for \"{name}\" \
                                 cannot remove \"{mode}\" — still referenced by {referenced} \
                                 token(s); update or remove those tokens first"
                            )));
                        }
                        let target = self
                            .mode_sets
                            .iter_mut()
                            .find(|m| m.name == name)
                            .expect("existence already checked above");
                        target.modes.retain(|m| m != mode);
                        self.identity.forget_mode(name, mode);
                    }
                    Some("setDefault") => {
                        let default_mode = entry
                            .get("default")
                            .and_then(|v| v.as_str())
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "platform manifest extensions.modeSets setDefault for \
                                     \"{name}\" is missing a \"default\""
                                ))
                            })?;
                        let target = self
                            .mode_sets
                            .iter_mut()
                            .find(|m| m.name == name)
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "platform manifest extensions.modeSets setDefault targets \
                                     mode set \"{name}\" which does not exist"
                                ))
                            })?;
                        if !target.modes.iter().any(|m| m == default_mode) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets setDefault for \"{name}\" \
                                 default \"{default_mode}\" is not in its modes"
                            )));
                        }
                        target.default_mode = default_mode.to_string();
                    }
                    Some("remove") => {
                        if !self.mode_sets.iter().any(|m| m.name == name) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets remove targets mode set \
                                 \"{name}\" which does not exist"
                            )));
                        }
                        // Same guard as removeMode: dropping the whole set while tokens
                        // still carry this mode-set key would orphan them for cascade
                        // matching (which never validates against the mode-set catalog).
                        let referenced = self
                            .tokens
                            .values()
                            .filter(|t| {
                                t.raw
                                    .get("name")
                                    .and_then(|v| v.as_object())
                                    .is_some_and(|o| o.contains_key(name))
                            })
                            .count();
                        if referenced > 0 {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.modeSets remove targets mode set \
                                 \"{name}\" which is still referenced by {referenced} token(s); \
                                 update or remove those tokens first"
                            )));
                        }
                        self.mode_sets.retain(|m| m.name != name);
                        self.identity.forget_mode_set(name);
                    }
                    Some(other) => {
                        return Err(CoreError::ParseError(format!(
                            "platform manifest extensions.modeSets entry has unknown op \
                             \"{other}\" (expected \"replace\", \"rename\", \"addMode\", \"removeMode\", \
                             \"setDefault\", or \"remove\", or omit \"op\" to add/replace the whole set)"
                        )));
                    }
                }
            }
        }

        // Crosswalks must reference the active catalog, including this manifest's
        // mode-set additions/removals and crosswalks inherited from earlier layers.
        let registries = self.registry.0.clone();
        for record in &self.platform_extensions {
            let extends = &record.extends;
            // Preserve both field ("state") and registry-basename ("states") keys.
            let registry = registries.for_field(extends);
            let mode_set = self.mode_sets.iter().find(|m| m.name == *extends);
            if registry.is_none() && mode_set.is_none() {
                return Err(CoreError::ParseError(format!(
                    "platform manifest extensions.platformExtensions declares \
                     extends:\"{extends}\" but no such base registry or active mode set exists"
                )));
            }
            if let Some(terms) = record.raw.get("extensions").and_then(Value::as_array) {
                for term in terms {
                    if let Some(term_id) = term.get("termId").and_then(Value::as_str) {
                        let exists = registry.map_or_else(
                            || mode_set.is_some_and(|m| m.modes.iter().any(|mode| mode == term_id)),
                            |r| r.contains(term_id),
                        );
                        if !exists {
                            let kind = if registry.is_some() {
                                "registry"
                            } else {
                                "mode set"
                            };
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.platformExtensions \
                                 ({}/{extends}) references termId \"{term_id}\" \
                                 which does not exist in the \"{extends}\" {kind}",
                                record.platform
                            )));
                        }
                    }
                }
            }
        }

        // 8. extensions.guidelines — platform-local guideline docs, add-or-replace
        // by name into the guideline catalog.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("guidelines"))
            .and_then(|v| v.as_array())
        {
            for entry in entries {
                let Some(name) = entry.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                let record = GuidelineRecord {
                    name: name.to_string(),
                    file: PathBuf::from("manifest.json"),
                    raw: entry.clone(),
                };
                upsert_by_key(&mut self.guidelines, |g| g.name == name, record);
            }
        }

        // 9. extensions.relationships — platform-local CTR add/override/remove.
        // Add: an entry with no "op" is a full relationship object (per
        // relationship.schema.json), appended at the platform layer, keyed
        // positionally (file "manifest.json", index = its position in this array).
        // Override/remove: relationships have no stable identity besides an
        // optional `uuid`, so targeting one requires an entry with "op":
        // "override" or "op": "remove" plus a "uuid" — an override/remove entry
        // missing a uuid is a manifest-authoring error, rejected rather than
        // silently skipped. "override" also carries a "value" (the replacement
        // relationship object); "remove" drops the matching record entirely.
        if let Some(entries) = manifest
            .get("extensions")
            .and_then(|e| e.get("relationships"))
            .and_then(|v| v.as_array())
        {
            for (index, entry) in entries.iter().enumerate() {
                match entry.get("op").and_then(|v| v.as_str()) {
                    None => {
                        if let Some(why) = unsupported_scope_shape(entry) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.relationships entry {index}: {why}"
                            )));
                        }
                        let uuid = entry
                            .get("uuid")
                            .and_then(|v| v.as_str())
                            .map(str::to_string);
                        let record = RelationshipRecord {
                            file: PathBuf::from("manifest.json"),
                            index,
                            uuid,
                            raw: entry.clone(),
                        };
                        // Always append — a plain add has no "op" and must not
                        // silently overwrite an existing relationship even if its
                        // (optional, unconstrained) uuid happens to collide with
                        // one already present. Overwriting requires an explicit
                        // "op": "override" entry (handled below).
                        self.relationships.push(record);
                    }
                    Some("override") => {
                        let target_uuid =
                            entry.get("uuid").and_then(|v| v.as_str()).ok_or_else(|| {
                                CoreError::ParseError(
                                    "platform manifest extensions.relationships override entry \
                                     is missing a \"uuid\" — relationships have no other stable \
                                     identity to target"
                                        .to_string(),
                                )
                            })?;
                        let value = entry.get("value").cloned().ok_or_else(|| {
                            CoreError::ParseError(format!(
                                "platform manifest extensions.relationships override for uuid \
                                 \"{target_uuid}\" is missing a \"value\" (the replacement \
                                 relationship object)"
                            ))
                        })?;
                        if let Some(why) = unsupported_scope_shape(&value) {
                            return Err(CoreError::ParseError(format!(
                                "platform manifest extensions.relationships override for uuid \
                                 \"{target_uuid}\": {why}"
                            )));
                        }
                        let target = self
                            .relationships
                            .iter_mut()
                            .find(|r| r.uuid.as_deref() == Some(target_uuid))
                            .ok_or_else(|| {
                                CoreError::ParseError(format!(
                                    "MANIFEST-004 (validate-manifest): platform manifest \
                                     extensions.relationships override targets uuid \"{target_uuid}\" which does not exist"
                                ))
                            })?;
                        target.raw = value;
                        // Platform-owned from here on, so MANIFEST-003 can tell it apart.
                        target.file = PathBuf::from("manifest.json");
                    }
                    Some("remove") => {
                        let target_uuid =
                            entry.get("uuid").and_then(|v| v.as_str()).ok_or_else(|| {
                                CoreError::ParseError(
                                    "platform manifest extensions.relationships remove entry is \
                                     missing a \"uuid\" — relationships have no other stable \
                                     identity to target"
                                        .to_string(),
                                )
                            })?;
                        let before = self.relationships.len();
                        self.relationships
                            .retain(|r| r.uuid.as_deref() != Some(target_uuid));
                        if self.relationships.len() == before {
                            return Err(CoreError::ParseError(format!(
                                "MANIFEST-004 (validate-manifest): platform manifest \
                                 extensions.relationships remove targets uuid \"{target_uuid}\" which does not exist"
                            )));
                        }
                    }
                    Some(other) => {
                        return Err(CoreError::ParseError(format!(
                            "platform manifest extensions.relationships entry has unknown op \
                             \"{other}\" (expected \"override\" or \"remove\", or omit \"op\" \
                             to add)"
                        )));
                    }
                }
            }
        }

        self.reindex_relationship_tokens();

        Ok(PlatformManifest {
            unmatched_overrides,
            mode_set_restrictions,
        })
    }

    /// Resolve a manifest override `target` to the affected token name objects.
    ///
    /// Resolution order matches [`Self::apply_platform_manifest`]: query expression
    /// (when `target` contains `=` or `!=`), then [`Self::resolve_alias_key`]'s
    /// uuid → graph key → legacy-name chain.
    fn resolve_override_targets(
        &self,
        target: &str,
        known_keys: &HashSet<String>,
    ) -> Result<Vec<OverrideTargetMatch>, CoreError> {
        // Query expression heuristic: UUIDs (hex+hyphens) and slugs (word chars+hyphens)
        // never contain '=', so presence of '=' unambiguously signals a query expression.
        if target.contains('=') {
            let filter = query::parse_manifest_query(target)?;
            query::check_manifest_keys(known_keys, &filter)?;
            return Ok(query::filter(self, &filter)
                .into_iter()
                .filter_map(|rec| {
                    rec.raw.get("name").cloned().map(|name_obj| {
                        (
                            rec.name.clone(),
                            name_obj,
                            rec.resolve_leaf(self).raw.get("value").cloned(),
                            rec.uuid.clone(),
                        )
                    })
                })
                .collect());
        }
        // Reuse the canonical resolver so overrides targeting a token's legacy
        // slug (e.g. "blue-100") resolve the same as any other alias reference,
        // instead of silently no-oping (spectrum-design-data-8bkb).
        if let Some(rec) = self.resolve_alias_key(target) {
            if let Some(name_obj) = rec.raw.get("name").cloned() {
                return Ok(vec![(
                    rec.name.clone(),
                    name_obj,
                    // Resolve through the alias chain so a pure `$ref` target's
                    // effective type (from its leaf's literal `value`) is available
                    // to the cascade type-safety guard, not just literal-value
                    // targets (spectrum-design-data-c3qw).
                    rec.resolve_leaf(self).raw.get("value").cloned(),
                    rec.uuid.clone(),
                )]);
            }
        }
        Ok(Vec::new())
    }

    /// How many tokens a non-query `target` names: a set-level id or a legacy name shared by the
    /// members of a scale or colorScheme set names all of them, though lookup picks one.
    fn tokens_named_by(&self, target: &str) -> usize {
        if target.contains('=') {
            return 0;
        }
        if let Some(children) = self.concept_id_index.get(target) {
            return children.len();
        }
        if self.uuid_index.contains_key(target) || self.tokens.contains_key(target) {
            return 1;
        }
        self.tokens
            .values()
            .filter(|r| {
                r.raw
                    .get("name")
                    .and_then(|n| extract_legacy_key_in(self.registry(), n))
                    .as_deref()
                    == Some(target)
            })
            .count()
    }

    /// The key of another token that already has the name `new_name` (the whole name object, or
    /// the same legacy key in the same `scale` and `colorScheme` mode), if any. `own_key` is the
    /// token being renamed.
    fn rename_collision(&self, own_key: &str, new_name: &Value) -> Option<String> {
        let axes = |n: &Value| {
            (
                n.get("scale").and_then(Value::as_str).map(str::to_string),
                n.get("colorScheme")
                    .and_then(Value::as_str)
                    .map(str::to_string),
            )
        };
        // A number and its decimal text name the same thing (`scaleIndex` 200 and "200").
        let text = |v: &Value| match v {
            Value::String(s) => s.clone(),
            other => other.to_string(),
        };
        let same_name = |a: &Value, b: &Value| match (a.as_object(), b.as_object()) {
            (Some(a), Some(b)) => {
                a.len() == b.len()
                    && a.iter()
                        .all(|(k, v)| b.get(k).is_some_and(|w| text(v) == text(w)))
            }
            _ => a == b,
        };
        let new_legacy = extract_legacy_key_in(self.registry(), new_name);
        let mut hits: Vec<&String> = self
            .tokens
            .iter()
            .filter(|(k, _)| k.as_str() != own_key)
            .filter(|(_, r)| {
                r.raw.get("name").is_some_and(|n| {
                    same_name(n, new_name)
                        || (new_legacy.is_some()
                            && extract_legacy_key_in(self.registry(), n) == new_legacy
                            && axes(n) == axes(new_name))
                })
            })
            .map(|(k, _)| k)
            .collect();
        hits.sort();
        hits.first().map(|k| (*k).clone())
    }

    /// The component whose `uuid` is `uuid`, if any. A linear scan: the catalog is a few hundred
    /// records and a manifest holds a handful of renames.
    pub fn component_by_uuid(&self, uuid: &str) -> Option<&ComponentRecord> {
        self.components
            .iter()
            .find(|c| c.raw.get("uuid").and_then(Value::as_str) == Some(uuid))
    }

    /// Step 1b of [`Self::apply_platform_manifest`]: apply every `extensions.components` entry
    /// with `"op": "rename"` (`MANIFEST-013`). An entry names a foundation component by `uuid`
    /// and gives its new `name`; every place the old name is used follows:
    ///
    /// * the component record (`name`, `raw.name`), now at [`Layer::Platform`];
    /// * a component's `anatomy[].component`, `slots[].demo[].component` and `slots[].accepts[]`;
    /// * a visual's and a behavior's `component`, and a behavior's `composes.*.component` and string
    ///   `collection.item`;
    /// * a relationship's `scope.component`, but **not** its `legacyKey`: a pinned legacy key keeps
    ///   its value, so legacy output stays stable;
    /// * a token's `name.component`; the token's key follows when it is its own legacy key.
    ///
    /// A foundation with no components (a host that loaded no catalog, such as the wasm
    /// Dataset) cannot tell a missing uuid from an unloaded catalog, so the pass skips there.
    /// An entry whose uuid no foundation component holds, a new name another component (or a
    /// manifest component) already has, or two entries for one name is a
    /// [`CoreError::ParseError`] naming `MANIFEST-013`. A rename to the component's own name
    /// changes nothing (`MANIFEST-010` warns).
    fn apply_component_renames(&mut self, manifest: &Value) -> Result<(), CoreError> {
        let entries: Vec<(usize, &Value)> = manifest
            .get("extensions")
            .and_then(|e| e.get("components"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
            .filter(|(_, e)| e.get("op").and_then(Value::as_str) == Some("rename"))
            .collect();
        if entries.is_empty() || self.components.is_empty() {
            return Ok(());
        }
        // old name -> new name, and the position of each component record to rename.
        let mut renames: HashMap<String, String> = HashMap::new();
        for (idx, entry) in &entries {
            let (Some(uuid), Some(new_name)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("name").and_then(Value::as_str),
            ) else {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.components[{idx}] rename needs a uuid and a name"
                )));
            };
            let Some(old) = self.component_by_uuid(uuid).map(|c| c.name.clone()) else {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.components[{idx}] renames uuid {uuid}, \
                     but no foundation component has that uuid (a foundation component without \
                     a uuid cannot be renamed)"
                )));
            };
            if renames.insert(old.clone(), new_name.to_string()).is_some() {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.components[{idx}] renames component \
                     '{old}' a second time"
                )));
            }
        }
        // The end state: every foundation name not being renamed, the new names, and the
        // names the manifest's own component entries add or replace.
        let mut taken: HashSet<&str> = self
            .components
            .iter()
            .filter(|c| !renames.contains_key(&c.name))
            .map(|c| c.name.as_str())
            .collect();
        for entry in manifest
            .get("extensions")
            .and_then(|e| e.get("components"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|e| e.get("op").and_then(Value::as_str) != Some("rename"))
        {
            if let Some(n) = entry.get("name").and_then(Value::as_str) {
                taken.insert(n);
            }
        }
        for (idx, entry) in &entries {
            let new_name = entry
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let uuid = entry
                .get("uuid")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let old = self.component_by_uuid(uuid).map(|c| c.name.as_str());
            if old == Some(new_name) {
                continue;
            }
            if !taken.insert(new_name) {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.components[{idx}] renames {} to \
                     '{new_name}', a name another component already has",
                    old.map_or_else(String::new, |o| format!("'{o}'"))
                )));
            }
        }
        renames.retain(|old, new| old != new);
        if renames.is_empty() {
            return Ok(());
        }

        let rename_str = |v: &mut Value| {
            if let Some(new) = v.as_str().and_then(|s| renames.get(s)) {
                *v = Value::String(new.clone());
            }
        };
        let rename_field = |obj: &mut Value, key: &str| {
            if let Some(v) = obj.get_mut(key) {
                rename_str(v);
            }
        };
        for c in &mut self.components {
            if let Some(new) = renames.get(&c.name) {
                c.name = new.clone();
                c.layer = Layer::Platform;
                rename_field(&mut c.raw, "name");
            }
            for part in c
                .raw
                .get_mut("anatomy")
                .and_then(Value::as_array_mut)
                .into_iter()
                .flatten()
            {
                rename_field(part, "component");
            }
            for slot in c
                .raw
                .get_mut("slots")
                .and_then(Value::as_array_mut)
                .into_iter()
                .flatten()
            {
                for demo in slot
                    .get_mut("demo")
                    .and_then(Value::as_array_mut)
                    .into_iter()
                    .flatten()
                {
                    rename_field(demo, "component");
                }
                for accepted in slot
                    .get_mut("accepts")
                    .and_then(Value::as_array_mut)
                    .into_iter()
                    .flatten()
                {
                    rename_str(accepted);
                }
            }
        }
        for v in &mut self.visuals {
            if let Some(new) = renames.get(&v.component) {
                v.component = new.clone();
            }
            rename_field(&mut v.raw, "component");
        }
        for b in &mut self.behaviors {
            if let Some(new) = renames.get(&b.component) {
                b.component = new.clone();
            }
            rename_field(&mut b.raw, "component");
            // A group's `collection.item` names the component its items are.
            if let Some(item) = b.raw.get_mut("collection").and_then(|c| c.get_mut("item")) {
                rename_str(item);
            }
            for composed in b
                .raw
                .get_mut("composes")
                .and_then(Value::as_object_mut)
                .into_iter()
                .flat_map(|m| m.values_mut())
            {
                rename_field(composed, "component");
            }
        }
        // `legacyKey` is left alone on purpose: a pinned legacy key keeps its value.
        for r in &mut self.relationships {
            if let Some(scope) = r.raw.get_mut("scope") {
                rename_field(scope, "component");
            }
        }
        let touched: Vec<String> = self
            .tokens
            .iter()
            .filter(|(_, t)| {
                t.raw
                    .get("name")
                    .and_then(|n| n.get("component"))
                    .and_then(Value::as_str)
                    .is_some_and(|c| renames.contains_key(c))
            })
            .map(|(k, _)| k.clone())
            .collect();
        for key in touched {
            let Some(mut rec) = self.tokens.remove(&key) else {
                continue;
            };
            let old_legacy = rec
                .raw
                .get("name")
                .and_then(|n| extract_legacy_key_in(self.registry(), n));
            if let Some(name) = rec.raw.get_mut("name") {
                rename_field(name, "component");
            }
            let mut new_key = key;
            if old_legacy.as_deref() == Some(new_key.as_str()) {
                if let Some(k) = rec
                    .raw
                    .get("name")
                    .and_then(|n| extract_legacy_key_in(self.registry(), n))
                {
                    if !self.tokens.contains_key(&k) {
                        new_key = k;
                    }
                }
            }
            rec.name.clone_from(&new_key);
            self.tokens.insert(new_key, rec);
        }
        self.rebuild_uuid_index();
        self.rebuild_legacy_name_index();
        self.reindex_relationship_tokens();
        Ok(())
    }

    /// The mode set whose `uuid` is `uuid`, if any (the uuid lives on [`Self::identity`]).
    pub fn mode_set_by_uuid(&self, uuid: &str) -> Option<&ModeSetRecord> {
        let name = self.identity.mode_set_name_by_uuid(uuid)?;
        self.mode_sets.iter().find(|m| m.name == name)
    }

    /// Step 1b of [`Self::apply_platform_manifest`]: apply every `extensions.modeSets` entry with
    /// `"op": "rename"` (`MANIFEST-013`). An entry names a mode set of the graph by `uuid` and
    /// gives its new `name`; every place the old name is a key follows: the set record, the
    /// identity side, each token's `name` object key, each relationship's `scope.options` key and
    /// each platform extension's `extends`. Returns `old -> new`, which the caller applies to
    /// the manifest's `modeSetRestrictions` keys. Other `modeSets` ops on the same set name it
    /// by its new name.
    ///
    /// The foundation mode sets `colorScheme`, `scale` and `contrast` are refused: legacy
    /// output, routing and the reserved-key checks name them. A graph with no mode sets (the
    /// wasm Dataset) skips the pass. An unknown uuid, a new name another mode set has, or two
    /// entries for one set is a [`CoreError::ParseError`] naming `MANIFEST-013`.
    fn apply_mode_set_renames(
        &mut self,
        manifest: &Value,
    ) -> Result<HashMap<String, String>, CoreError> {
        const FOUNDATION: &[&str] = &["colorScheme", "scale", "contrast"];
        let entries: Vec<(usize, &Value)> = manifest
            .get("extensions")
            .and_then(|e| e.get("modeSets"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
            .filter(|(_, e)| e.get("op").and_then(Value::as_str) == Some("rename"))
            .collect();
        let mut renames: HashMap<String, String> = HashMap::new();
        if entries.is_empty() || self.mode_sets.is_empty() {
            return Ok(renames);
        }
        for (idx, entry) in &entries {
            let (Some(uuid), Some(new_name)) = (
                entry.get("uuid").and_then(Value::as_str),
                entry.get("name").and_then(Value::as_str),
            ) else {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] rename needs a uuid and a name"
                )));
            };
            let Some(old) = self.mode_set_by_uuid(uuid).map(|m| m.name.clone()) else {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] renames uuid {uuid}, \
                     but no mode set has that uuid (a mode set without a uuid cannot be renamed)"
                )));
            };
            if FOUNDATION.contains(&old.as_str()) {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] renames the foundation \
                     mode set '{old}'; colorScheme, scale and contrast cannot be renamed"
                )));
            }
            if renames.insert(old.clone(), new_name.to_string()).is_some() {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] renames mode set \
                     '{old}' a second time"
                )));
            }
        }
        let mut taken: HashSet<&str> = self
            .mode_sets
            .iter()
            .filter(|m| !renames.contains_key(&m.name))
            .map(|m| m.name.as_str())
            .collect();
        for e in manifest
            .get("extensions")
            .and_then(|e| e.get("modeSets"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|e| e.get("op").is_none_or(|o| o.as_str() == Some("replace")))
        {
            if let Some(n) = e.get("name").and_then(Value::as_str) {
                taken.insert(n);
            }
        }
        for (idx, entry) in &entries {
            let new_name = entry
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let uuid = entry
                .get("uuid")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let old = self.mode_set_by_uuid(uuid).map(|m| m.name.as_str());
            if old == Some(new_name) {
                continue;
            }
            if !taken.insert(new_name) {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] renames {} to \
                     '{new_name}', a name another mode set already has",
                    old.map_or_else(String::new, |o| format!("'{o}'"))
                )));
            }
            // A name-object key a token already uses for something else.
            if crate::validate::rules::spec040::RESERVED.contains(&new_name)
                || matches!(new_name, "value" | "legacyKey" | "$ref")
                || self.fields.iter().any(|f| f.name == new_name)
            {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-013: manifest extensions.modeSets[{idx}] renames {} to \
                     '{new_name}', a name-object key that is reserved or a field name",
                    old.map_or_else(String::new, |o| format!("'{o}'"))
                )));
            }
        }
        renames.retain(|old, new| old != new);
        if renames.is_empty() {
            return Ok(renames);
        }

        for m in &mut self.mode_sets {
            if let Some(new) = renames.get(&m.name) {
                m.name.clone_from(new);
            }
        }
        self.identity.rename_mode_sets(&renames);
        // All keys move at once (a swap or a chain is fine); landing on a key the object already
        // holds would overwrite data, so that is refused.
        let rekey = |v: &mut Value, at: &str| -> Result<(), CoreError> {
            let Some(obj) = v.as_object_mut() else {
                return Ok(());
            };
            if !obj.keys().any(|k| renames.contains_key(k)) {
                return Ok(());
            }
            let old_obj = std::mem::take(obj);
            let mut out = serde_json::Map::new();
            for (k, val) in old_obj {
                let k = renames.get(&k).cloned().unwrap_or(k);
                if out.insert(k.clone(), val).is_some() {
                    return Err(CoreError::ParseError(format!(
                        "MANIFEST-013: a mode-set rename makes {at} hold the key '{k}' twice"
                    )));
                }
            }
            *obj = out;
            Ok(())
        };
        for (key, rec) in &mut self.tokens {
            if let Some(name) = rec.raw.get_mut("name") {
                rekey(name, &format!("token '{key}'"))?;
            }
        }
        for r in &mut self.relationships {
            if let Some(options) = r.raw.get_mut("scope").and_then(|s| s.get_mut("options")) {
                let at = format!(
                    "relationship {}",
                    r.uuid.as_deref().unwrap_or("without a uuid")
                );
                rekey(options, &at)?;
            }
        }
        for rec in &mut self.platform_extensions {
            if let Some(new) = renames.get(&rec.extends) {
                rec.extends.clone_from(new);
            }
            if let Some(v) = rec.raw.get_mut("extends") {
                if let Some(new) = v.as_str().and_then(|s| renames.get(s)) {
                    *v = Value::String(new.clone());
                }
            }
        }
        self.rebuild_uuid_index();
        self.rebuild_legacy_name_index();
        self.reindex_relationship_tokens();
        Ok(renames)
    }

    /// The foundation token whose `uuid` is `uuid`, if any.
    pub fn token_by_uuid(&self, uuid: &str) -> Option<&TokenRecord> {
        self.uuid_index.get(uuid).and_then(|k| self.tokens.get(k))
    }

    /// The foundation records an `overrides[]` target names, as `apply_platform_manifest` would
    /// resolve it (a query expression, then uuid, graph key or legacy name). Empty when it
    /// names nothing. Used by the MANIFEST-010 to MANIFEST-012 checks.
    pub fn manifest_override_records(&self, target: &str) -> Result<Vec<&TokenRecord>, CoreError> {
        self.manifest_override_records_with(target, &query::manifest_query_keys(self))
    }

    /// As [`Self::manifest_override_records`], with the query keys ([`query::manifest_query_keys`])
    /// built once by the caller, so a check over many entries scans the graph once, not per entry.
    pub fn manifest_override_records_with(
        &self,
        target: &str,
        known_keys: &HashSet<String>,
    ) -> Result<Vec<&TokenRecord>, CoreError> {
        Ok(self
            .resolve_override_targets(target, known_keys)?
            .into_iter()
            .filter_map(|(key, ..)| self.tokens.get(&key))
            .collect())
    }

    /// Rebuild `uuid_index` and `concept_id_index` from the current `tokens` map
    /// (after filtering or cache reload).
    ///
    /// This is called whenever the token map is mutated (e.g. after loading from
    /// the redb cache, which only persists `tokens`/`mode_sets`/`fields`).
    /// Rebuilding here ensures that `conceptId` → children mappings are restored
    /// even when the graph was not loaded fresh from JSON.
    fn rebuild_uuid_index(&mut self) {
        self.uuid_index.clear();
        self.concept_id_index.clear();
        for (key, rec) in &self.tokens {
            if let Some(u) = &rec.uuid {
                self.uuid_index
                    .entry(u.clone())
                    .or_insert_with(|| key.clone());
            }
            if let Some(su) = rec.raw.get("conceptId").and_then(|v| v.as_str()) {
                // First-child fallback for context-free callers (resolve_leaf, etc.).
                self.uuid_index
                    .entry(su.to_string())
                    .or_insert_with(|| key.clone());
                // Full child list for context-aware resolution.
                self.concept_id_index
                    .entry(su.to_string())
                    .or_default()
                    .push(key.clone());
            }
        }
    }

    /// Rebuild `legacy_name_index` from `self.tokens` (a `HashMap`, so iteration
    /// order is not the tokens' original file/array order — anything relying on
    /// "first seen wins" here would pick a candidate nondeterministically).
    ///
    /// When several tokens share one `legacyKey` (a scale-set's desktop/mobile
    /// members, or a color-set's light/dark/wireframe members — both legitimate:
    /// the legacy flat-key format has no room for the mode axis), prefer the
    /// canonical/base member deterministically: `name.scale` matching the
    /// `scale` mode set's declared `default_mode`, else `name.colorScheme`
    /// matching `colorScheme`'s, else the lexicographically-first graph key.
    /// Defaults are read from `self.mode_sets` (see [`Self::with_mode_sets`])
    /// when that axis is declared there, falling back to the historical
    /// `"desktop"`/`"light"` literals otherwise — e.g. a caller (the redb
    /// cache's `hydrate`, or any two-step "tokens then mode sets" builder
    /// path) that hasn't rebuilt the index again since attaching mode sets.
    /// Same "desktop is base" convention as [`Self::reindex_relationship_tokens`]'s
    /// CTR-side scale tie-break.
    fn rebuild_legacy_name_index(&mut self) {
        let scale_default = self
            .mode_sets
            .iter()
            .find(|ms| ms.name == "scale")
            .map_or("desktop", |ms| ms.default_mode.as_str());
        let color_scheme_default = self
            .mode_sets
            .iter()
            .find(|ms| ms.name == "colorScheme")
            .map_or("light", |ms| ms.default_mode.as_str());

        self.legacy_name_index.clear();
        let mut candidates: HashMap<String, Vec<&str>> = HashMap::new();
        for (key, rec) in &self.tokens {
            if let Some(name_val) = rec.raw.get("name") {
                if let Some(legacy_key) = extract_legacy_key_in(self.registry(), name_val) {
                    candidates.entry(legacy_key).or_default().push(key.as_str());
                }
            }
        }
        for (legacy_key, mut keys) in candidates {
            keys.sort_unstable();
            let chosen = keys
                .iter()
                .find(|k| {
                    self.tokens[**k]
                        .raw
                        .get("name")
                        .and_then(|n| n.get("scale"))
                        .and_then(Value::as_str)
                        == Some(scale_default)
                })
                .or_else(|| {
                    keys.iter().find(|k| {
                        self.tokens[**k]
                            .raw
                            .get("name")
                            .and_then(|n| n.get("colorScheme"))
                            .and_then(Value::as_str)
                            == Some(color_scheme_default)
                    })
                })
                .or_else(|| keys.first())
                .expect("keys is non-empty by construction");
            self.legacy_name_index
                .insert(legacy_key, (*chosen).to_string());
        }
    }

    /// Attach mode set records (e.g. from conformance fixtures).
    ///
    /// Rebuilds `legacy_name_index` afterward: every call site attaches mode
    /// sets after tokens are already loaded, and the index's scale/colorScheme
    /// tie-break (see [`Self::rebuild_legacy_name_index`]) reads
    /// `self.mode_sets` for its defaults, so a stale index built before this
    /// call would silently keep using the `"desktop"`/`"light"` fallback
    /// instead of the now-attached schema's declared defaults.
    pub fn with_mode_sets(mut self, mode_sets: Vec<ModeSetRecord>) -> Self {
        self.mode_sets = mode_sets;
        self.rebuild_legacy_name_index();
        self
    }

    /// Load spec-format component declarations from a catalog directory.
    ///
    /// Each file must be a JSON object with a `name` field (component identifier).
    /// Silently skips files that do not match this shape.
    pub fn load_spec_components(dir: &Path) -> Result<Vec<ComponentRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            if let Some(obj) = value.as_object() {
                if let Some(name) = obj.get("name").and_then(|v| v.as_str()) {
                    out.push(ComponentRecord {
                        name: name.to_string(),
                        file: path,
                        raw: value,
                        layer: Layer::Foundation,
                    });
                }
            }
        }
        Ok(out)
    }

    /// Attach component records loaded from a components directory.
    pub fn with_components(mut self, components: Vec<ComponentRecord>) -> Self {
        self.components = components;
        self
    }

    /// Load spec-format guideline documents from a catalog directory.
    ///
    /// Each file must be a JSON object with a `name` field (guideline slug).
    /// Silently skips files that do not match this shape (e.g. `manifest.json`).
    pub fn load_spec_guidelines(dir: &Path) -> Result<Vec<GuidelineRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            if let Some(obj) = value.as_object() {
                if let Some(name) = obj.get("name").and_then(|v| v.as_str()) {
                    out.push(GuidelineRecord {
                        name: name.to_string(),
                        file: path,
                        raw: value,
                    });
                }
            }
        }
        Ok(out)
    }

    /// Attach guideline records loaded from a guidelines directory.
    pub fn with_guidelines(mut self, guidelines: Vec<GuidelineRecord>) -> Self {
        self.guidelines = guidelines;
        self
    }

    /// Load taxonomy field definitions from a spec fields catalog directory.
    ///
    /// Each JSON file is expected to have a `name` field (string), an optional
    /// `required` field (boolean, defaults to `false`), and an optional
    /// `description` field (string). Silently skips files missing a `name`.
    pub fn load_spec_fields(dir: &Path) -> Result<Vec<FieldRecord>, CoreError> {
        Ok(Self::load_spec_fields_with_identity(dir)?.0)
    }

    /// [`Self::load_spec_fields`] plus each field's optional `uuid`.
    pub fn load_spec_fields_with_identity(
        dir: &Path,
    ) -> Result<(Vec<FieldRecord>, crate::identity::IdentitySide), CoreError> {
        let mut out = Vec::new();
        let mut side = crate::identity::IdentitySide::default();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            if let Some(obj) = value.as_object() {
                if let Some(name) = obj.get("name").and_then(|v| v.as_str()) {
                    let required = obj
                        .get("required")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    let description = obj
                        .get("description")
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.is_empty())
                        .map(str::to_string);
                    out.push(FieldRecord {
                        name: name.to_string(),
                        required,
                        description,
                    });
                    side.record_field(obj);
                }
            }
        }
        Ok((out, side))
    }

    /// Attach field records loaded from a fields catalog directory.
    pub fn with_fields(mut self, fields: Vec<FieldRecord>) -> Self {
        self.fields = fields;
        self
    }

    /// Load Component/Token Relationship (CTR) entries from a `relationships/`
    /// catalog directory.
    ///
    /// Each file MUST be a JSON array of relationship objects (see
    /// `relationship.schema.json`); non-array files are silently skipped. This
    /// mirrors the cascade token-file shape (`tokens/*.tokens.json`), which is
    /// also a top-level array flattened element-by-element.
    pub fn load_spec_relationships(dir: &Path) -> Result<Vec<RelationshipRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text)?;
            let Some(items) = value.as_array() else {
                continue;
            };
            for (index, item) in items.iter().enumerate() {
                if let Some(why) = unsupported_scope_shape(item) {
                    return Err(CoreError::ParseError(format!(
                        "{} record {index}: {why}",
                        path.display()
                    )));
                }
                let uuid = item
                    .get("uuid")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                out.push(RelationshipRecord {
                    file: path.clone(),
                    index,
                    uuid,
                    raw: item.clone(),
                });
            }
        }
        Ok(out)
    }

    /// Load component visual recipes from a `visuals/` catalog directory.
    ///
    /// Each file is a JSON object with a string `component` field; other
    /// shapes are skipped (Layer 1 reports their structure).
    pub fn load_spec_visuals(dir: &Path) -> Result<Vec<VisualRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!("{}: invalid JSON: {e}", path.display()))
            })?;
            if let Some(component) = value.get("component").and_then(|v| v.as_str()) {
                out.push(VisualRecord {
                    component: component.to_string(),
                    file: path,
                    raw: value,
                    layer: Layer::Foundation,
                });
            }
        }
        Ok(out)
    }

    /// Load behavior contracts from a `behaviors/` catalog directory. Files without a string
    /// `component` field are skipped (Layer 1 reports their structure).
    pub fn load_spec_behaviors(dir: &Path) -> Result<Vec<BehaviorRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!("{}: invalid JSON: {e}", path.display()))
            })?;
            if let Some(component) = value.get("component").and_then(|v| v.as_str()) {
                out.push(BehaviorRecord {
                    component: component.to_string(),
                    file: path,
                    raw: value,
                });
            }
        }
        Ok(out)
    }

    /// Load shared base contracts from a `behaviors/patterns/` directory. Files without a string
    /// `pattern` field are skipped (Layer 1 reports their structure).
    pub fn load_spec_behavior_patterns(
        dir: &Path,
    ) -> Result<Vec<BehaviorPatternRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!("{}: invalid JSON: {e}", path.display()))
            })?;
            if let Some(pattern) = value.get("pattern").and_then(|v| v.as_str()) {
                out.push(BehaviorPatternRecord {
                    pattern: pattern.to_string(),
                    file: path,
                    raw: value,
                });
            }
        }
        Ok(out)
    }

    /// Load per-platform key bindings from a `behaviors/bindings/` directory. Files without a
    /// string `platform` field are skipped (Layer 1 reports their structure).
    pub fn load_spec_behavior_bindings(
        dir: &Path,
    ) -> Result<Vec<BehaviorBindingsRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            let value: Value = serde_json::from_str(&text).map_err(|e| {
                CoreError::ParseError(format!("{}: invalid JSON: {e}", path.display()))
            })?;
            if let Some(platform) = value.get("platform").and_then(|v| v.as_str()) {
                out.push(BehaviorBindingsRecord {
                    platform: platform.to_string(),
                    file: path,
                    raw: value,
                });
            }
        }
        Ok(out)
    }

    /// Attach behavior pattern records loaded from `behaviors/patterns/`.
    pub fn with_behavior_patterns(mut self, patterns: Vec<BehaviorPatternRecord>) -> Self {
        self.behavior_patterns = patterns;
        self
    }

    /// Attach behavior contract records loaded from a behaviors catalog directory.
    pub fn with_behaviors(mut self, behaviors: Vec<BehaviorRecord>) -> Self {
        self.behaviors = behaviors;
        self
    }

    /// The component a user-facing name resolves to under the active platform: the
    /// `componentAliases` target, else `name`. For render, site, WASM render and recipe
    /// lookup only. Query, validate, diff and export keep real names.
    pub fn canonical_component<'a>(&'a self, name: &'a str) -> &'a str {
        self.component_aliases
            .get(name)
            .map_or(name, String::as_str)
    }

    /// The components that draw `name` inside themselves, sorted: those with a non-deprecated
    /// anatomy part whose `component` is `name`. Derived, never stored (spec/component-format.md,
    /// Sub-components).
    pub fn component_hosts(&self, name: &str) -> Vec<&str> {
        let mut hosts: Vec<&str> = self
            .components
            .iter()
            .filter(|c| c.name != name)
            .filter(|c| {
                c.raw
                    .get("anatomy")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .any(|p| {
                        p.get("component").and_then(Value::as_str) == Some(name)
                            && p.pointer("/lifecycle/deprecatedIn").is_none()
                    })
            })
            .map(|c| c.name.as_str())
            .collect();
        hosts.sort_unstable();
        hosts
    }

    /// True when `name` is the target of an active `componentAliases` entry.
    pub fn is_alias_target(&self, name: &str) -> bool {
        self.component_aliases.values().any(|t| t == name)
    }

    /// The recipe for a user-facing component name under the active platform: the recipe
    /// of its `canonical_component`, so a platform recipe replaces the foundation one.
    pub fn visual_recipe(&self, name: &str) -> Option<&VisualRecord> {
        let canonical = self.canonical_component(name);
        self.visuals.iter().find(|v| v.component == canonical)
    }

    /// Attach visual recipe records loaded from a visuals catalog directory.
    pub fn with_visuals(mut self, visuals: Vec<VisualRecord>) -> Self {
        self.visuals = visuals;
        self
    }

    /// Attach the behavior contracts of a `behaviors/` catalog directory and its `patterns/`
    /// subdirectory, which a recipe `facets` clause needs to resolve. A missing `patterns/`
    /// is fine; a missing `dir` is the caller's to check.
    pub fn with_behaviors_dir(mut self, dir: &Path) -> Result<Self, CoreError> {
        self.behaviors = Self::load_spec_behaviors(dir)?;
        let patterns = dir.join("patterns");
        if patterns.is_dir() {
            self.behavior_patterns = Self::load_spec_behavior_patterns(&patterns)?;
        }
        Ok(self)
    }

    /// Load icon sets from an `icons/` catalog directory. Files without a string
    /// `set` field are skipped (Layer 1 reports their structure).
    pub fn load_spec_icons(dir: &Path) -> Result<Vec<IconSetRecord>, CoreError> {
        let mut out = Vec::new();
        for path in discover_json_files(dir)? {
            let text = std::fs::read_to_string(&path)?;
            out.extend(Self::icon_set_from_str(&text, path)?);
        }
        Ok(out)
    }

    /// Parse one icon set document; `None` when it has no string `set` field.
    pub fn icon_set_from_str(
        text: &str,
        file: PathBuf,
    ) -> Result<Option<IconSetRecord>, CoreError> {
        let raw: Value = serde_json::from_str(text)
            .map_err(|e| CoreError::ParseError(format!("{}: invalid JSON: {e}", file.display())))?;
        Ok(raw
            .get("set")
            .and_then(Value::as_str)
            .map(String::from)
            .map(|set| IconSetRecord { set, file, raw }))
    }

    /// Attach icon sets loaded from an icons catalog directory.
    pub fn with_icons(mut self, icons: Vec<IconSetRecord>) -> Self {
        self.icons = icons;
        self
    }

    /// The geometry (`viewBox` and `paths`) of icon `name` in `set`. For an icon with
    /// per-size drawings, the drawing whose scale index is nearest `scale` (the larger
    /// on a tie); an icon with a single drawing ignores `scale`.
    pub fn icon(&self, set: &str, name: &str, scale: u32) -> Option<&Value> {
        let icon = self
            .icons
            .iter()
            .find(|s| s.set == set)?
            .raw
            .get("icons")?
            .get(name)?;
        let Some(sizes) = icon.get("sizes").and_then(Value::as_object) else {
            return Some(icon);
        };
        sizes
            .iter()
            .filter_map(|(k, v)| k.parse::<u32>().ok().map(|k| (k, v)))
            .min_by_key(|(k, _)| (k.abs_diff(scale), std::cmp::Reverse(*k)))
            .map(|(_, v)| v)
    }

    /// Attach relationship records loaded from a relationships catalog directory.
    pub fn with_relationships(mut self, relationships: Vec<RelationshipRecord>) -> Self {
        self.relationships = relationships;
        self.reindex_relationship_tokens();
        self
    }

    /// Schemas whose inline CTR `value` is a plain literal directly comparable
    /// to a Figma value. `font-family.json`'s inline value is a bare
    /// family-name string, compared verbatim against a Figma `STRING`
    /// variable by `diff_against_source`'s `"STRING"` branch — same rule as
    /// any other literal here, no font-specific normalization.
    ///
    /// Not derived from `figma::import::diff_against_source`'s Figma-side
    /// `resolved_type` match (`COLOR`/`FLOAT`/`STRING`) — that classifies by
    /// Figma variable type, this by design-data `$schema`, and there's no
    /// shared enum between them. Adding a schema here that isn't actually
    /// FLOAT/STRING-comparable on the Figma side needs a matching look at
    /// `diff_against_source`.
    const INLINE_CTR_COMPARABLE_SCHEMAS: [&'static str; 5] = [
        "dimension.json",
        "multiplier.json",
        "gradient-stop.json",
        "opacity.json",
        "font-family.json",
    ];

    /// Rebuild `relationship_tokens` from `self.relationships`: for every CTR
    /// `legacyKey` with no `$ref`-backed entry, synthesize a leaf `TokenRecord`
    /// from its inline `value`, so `resolve_relationship_ref` can return it.
    ///
    /// When a `legacyKey` has several inline entries (a scale-set CTR, e.g.
    /// `avatar-size-100` has one per `scale`), prefers `scale: "desktop"` —
    /// same convention as the alias-target fallback's default-mode pick —
    /// then the first scale-less entry, then simply the first.
    ///
    /// Call after any mutation of `self.relationships` (this fn,
    /// `apply_platform_manifest`'s CTR add/override/remove, and
    /// `validate::validate_all_with_full_options`'s `relationships_path` load).
    pub(crate) fn reindex_relationship_tokens(&mut self) {
        self.relationship_tokens.clear();
        self.relationship_tokens_by_key.clear();
        let mut by_key: HashMap<&str, Vec<&RelationshipRecord>> = HashMap::new();
        for rec in &self.relationships {
            if rec.raw.get("$ref").is_some() {
                continue; // $ref-backed CTRs resolve via resolve_alias_key instead.
            }
            let Some(legacy_key) = rec.raw.get("legacyKey").and_then(Value::as_str) else {
                continue;
            };
            let comparable = rec
                .raw
                .get("$schema")
                .and_then(Value::as_str)
                .is_some_and(|s| {
                    Self::INLINE_CTR_COMPARABLE_SCHEMAS
                        .iter()
                        .any(|suf| s.ends_with(suf))
                });
            if comparable && rec.raw.get("value").is_some() {
                by_key.entry(legacy_key).or_default().push(rec);
            }
        }
        for (legacy_key, candidates) in by_key {
            let chosen = candidates
                .iter()
                .find(|r| {
                    r.raw
                        .get("scope")
                        .and_then(|s| s.get("options"))
                        .and_then(|o| o.get("scale"))
                        .and_then(Value::as_str)
                        == Some("desktop")
                })
                .or_else(|| {
                    candidates.iter().find(|r| {
                        r.raw
                            .get("scope")
                            .and_then(|s| s.get("options"))
                            .and_then(|o| o.get("scale"))
                            .is_none()
                    })
                })
                .or_else(|| candidates.first())
                .expect("candidates is non-empty by construction");
            // CTRs key scale variants under `scope.options.scale` /
            // `setUuid` (camelCase), not the `name.scale` / `conceptId`
            // shape `scale_aligned_source_value` reads off
            // cascade-token records via `concept_id_index` — and that index
            // is built only from `self.tokens`, which CTR-only scale-sets
            // never enter. Rather than force these into that pipeline,
            // stash every scale's value directly on the synthetic raw so
            // `scale_aligned_source_value` can pick the Figma-mode-matching
            // one itself when there's more than one.
            let mut raw = chosen.raw.clone();
            if candidates.len() > 1 {
                let mut scale_values = serde_json::Map::new();
                for c in &candidates {
                    let scale = c
                        .raw
                        .get("scope")
                        .and_then(|s| s.get("options"))
                        .and_then(|o| o.get("scale"))
                        .and_then(Value::as_str);
                    if let (Some(scale), Some(value)) = (scale, c.raw.get("value")) {
                        scale_values.insert(scale.to_string(), value.clone());
                    }
                }
                if let Some(obj) = raw.as_object_mut() {
                    if !scale_values.is_empty() {
                        obj.insert("ctrScaleValues".to_string(), Value::Object(scale_values));
                    }
                }
            }
            self.relationship_tokens.insert(
                legacy_key.to_string(),
                TokenRecord {
                    name: legacy_key.to_string(),
                    file: chosen.file.clone(),
                    index: chosen.index,
                    schema_url: chosen
                        .raw
                        .get("$schema")
                        .and_then(Value::as_str)
                        .map(str::to_string),
                    uuid: chosen.uuid.clone(),
                    alias_target: None,
                    raw,
                    layer: Layer::default(),
                },
            );
            // Keep every candidate's own record too (raw untouched, no
            // `ctrScaleValues` stashing) — `relationship_tokens` above holds
            // only the single "chosen" default, which is wrong whenever a
            // context-aware caller needs a *different* sibling than the
            // default (e.g. one distinguished by `colorScheme` rather than
            // `scale`). See `best_relationship_token_in_context`.
            self.relationship_tokens_by_key.insert(
                legacy_key.to_string(),
                candidates
                    .iter()
                    .map(|c| TokenRecord {
                        name: legacy_key.to_string(),
                        file: c.file.clone(),
                        index: c.index,
                        schema_url: c
                            .raw
                            .get("$schema")
                            .and_then(Value::as_str)
                            .map(str::to_string),
                        uuid: c.uuid.clone(),
                        alias_target: None,
                        raw: c.raw.clone(),
                        layer: Layer::default(),
                    })
                    .collect(),
            );
        }
    }

    /// Context-aware sibling of the `relationship_tokens` default: when a
    /// `legacyKey` has more than one inline-value CTR sibling (see
    /// [`Self::reindex_relationship_tokens`]), scores each against `ctx` the
    /// same way [`Self::best_relationship_candidate`] does and returns the
    /// best match; falls back to the single context-blind default when
    /// there's only one candidate (or none cached, e.g. legacy_key isn't
    /// inline-value-backed at all).
    fn best_relationship_token_in_context<'a>(
        &'a self,
        legacy_key: &str,
        ctx: &std::collections::HashMap<String, String>,
    ) -> Option<&'a TokenRecord> {
        let Some(candidates) = self.relationship_tokens_by_key.get(legacy_key) else {
            return self.relationship_tokens.get(legacy_key);
        };
        if candidates.len() == 1 {
            return self.relationship_tokens.get(legacy_key);
        }
        let mut best_score: Option<usize> = None;
        let mut best_uuid: Option<&str> = None;
        let mut best: Option<&TokenRecord> = None;
        for c in candidates {
            let scope_options = c.raw.get("scope").and_then(|s| s.get("options"));
            let conflicts = ctx.iter().any(|(k, v)| {
                scope_options
                    .and_then(|o| o.get(k.as_str()))
                    .and_then(Value::as_str)
                    .is_some_and(|existing| existing != v.as_str())
            });
            if conflicts {
                continue;
            }
            let score = ctx
                .iter()
                .filter(|(k, v)| {
                    scope_options
                        .and_then(|o| o.get(k.as_str()))
                        .and_then(Value::as_str)
                        == Some(v.as_str())
                })
                .count();
            let cand_uuid = c.uuid.as_deref().unwrap_or("");
            let is_better = match best_score {
                None => true,
                Some(b) => score > b || (score == b && Some(cand_uuid) < best_uuid),
            };
            if is_better {
                best_score = Some(score);
                best_uuid = Some(cand_uuid);
                best = Some(c);
            }
        }
        best.or_else(|| self.relationship_tokens.get(legacy_key))
    }

    /// Find the `$schema` URL of any token whose `name.property` matches `property`.
    ///
    /// Useful when creating a new token to infer the schema URL from an existing sibling
    /// token in the same property group.  Returns `None` when `property` is empty or no
    /// matching token is found.
    pub fn infer_schema_url(&self, property: &str) -> Option<String> {
        if property.is_empty() {
            return None;
        }
        self.tokens.values().find_map(|t| {
            let prop_matches = t
                .raw
                .get("name")
                .and_then(|n| n.as_object())
                .and_then(|n| n.get("property"))
                .and_then(|v| v.as_str())
                == Some(property);
            if prop_matches {
                t.schema_url.clone()
            } else {
                None
            }
        })
    }
}

/// Outcome of [`TokenGraph::apply_platform_manifest`].
///
/// The graph itself is mutated in place (filtered set + Platform-layer override
/// and extension tokens). Mode set restrictions are returned separately because
/// they are enforced at resolution time via
/// [`crate::cascade::ResolutionContext`], not by mutating the graph.
#[derive(Debug, Clone, Default)]
pub struct PlatformManifest {
    /// Overrides whose target matched no token once include and exclude were applied.
    pub unmatched_overrides: Vec<UnmatchedOverride>,
    /// Mode set name → allowed mode values declared by `modeSetRestrictions`.
    pub mode_set_restrictions: HashMap<String, Vec<String>>,
}

/// The lifecycle fields a manifest `overrides[]` entry may set on a foundation token
/// (`spec/manifest.md#overriding-a-tokens-lifecycle`).
pub const OVERRIDE_LIFECYCLE_FIELDS: [&str; 3] =
    ["deprecatedIn", "deprecatedComment", "replacedBy"];

/// An `overrides[]` entry that matched no token after include and exclude.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnmatchedOverride {
    pub index: usize,
    pub target: String,
}

/// One foundation token matched by a manifest `overrides[].target` string.
/// (shadowed source key, name object, original value, uuid).
type OverrideTargetMatch = (String, Value, Option<Value>, Option<String>);

/// The SPEC-133 message, shared by the engine error and the rule.
pub fn include_name_message(kind: &str, index: usize, name: &str) -> String {
    format!(
        "Manifest includeNames.{kind}[{index}] \"{name}\" matches no foundation {}",
        if kind == "tokens" {
            "token"
        } else {
            "relationship"
        }
    )
}

fn string_set(v: Option<&Value>) -> Option<HashSet<String>> {
    Some(
        v?.as_array()?
            .iter()
            .filter_map(|x| x.as_str().map(str::to_string))
            .collect(),
    )
}

/// Add-or-replace `record` in `vec`: replaces the first element matching `key`,
/// or appends if none match. Shared by the manifest `extensions.components` and
/// `extensions.platformExtensions` injection blocks.
fn upsert_by_key<T>(vec: &mut Vec<T>, key: impl Fn(&T) -> bool, record: T) {
    if let Some(existing) = vec.iter_mut().find(|item| key(item)) {
        *existing = record;
    } else {
        vec.push(record);
    }
}

/// Merge one `extensions/implementations/` fragment
/// (`implementation-mapping.schema.json`) into its target component's
/// `implementations` array. See `spec/manifest.md#extensionsimplementations`.
///
/// Each row's owning implementation id is its own `implementation` field, else
/// the manifest's `platform` id (stamped onto the stored row). A platform only
/// ever matches rows it owns: rows stamped with the same id, or unstamped
/// foundation defaults. It never touches another implementation's rows.
fn merge_implementation_fragment(
    components: &mut [ComponentRecord],
    fragment: &Value,
    platform_id: Option<&str>,
) -> Result<(), CoreError> {
    let Some(component) = fragment.get("component").and_then(|v| v.as_str()) else {
        return Ok(()); // unreachable after Layer 1 fragment validation
    };
    let record = components
        .iter_mut()
        .find(|c| c.name == component)
        .ok_or_else(|| {
            CoreError::ParseError(format!(
                "MANIFEST-005 (validate-manifest): platform manifest \
                 extensions.implementations targets component \"{component}\" which does not exist in the component catalog"
            ))
        })?;
    let Some(obj) = record.raw.as_object_mut() else {
        return Ok(());
    };
    let rows = obj
        .entry("implementations")
        .or_insert_with(|| Value::Array(Vec::new()));
    let Some(rows) = rows.as_array_mut() else {
        return Err(CoreError::ParseError(format!(
            "component \"{component}\" has a non-array `implementations` field"
        )));
    };

    for entry in fragment
        .get("implementations")
        .and_then(|v| v.as_array())
        .into_iter()
        .flatten()
    {
        let owner = entry
            .get("implementation")
            .and_then(|v| v.as_str())
            .or(platform_id);

        if entry.get("op").and_then(|v| v.as_str()) == Some("remove") {
            let before = rows.len();
            rows.retain(|row| !(row_owned_by(row, owner) && remove_selector_matches(entry, row)));
            if rows.len() == before {
                return Err(CoreError::ParseError(format!(
                    "MANIFEST-005 (validate-manifest): platform manifest \
                     extensions.implementations op:\"remove\" on component \"{component}\" matched no implementation row owned by {} ({entry})",
                    owner.map_or_else(|| "this manifest".to_string(), |o| format!("\"{o}\""))
                )));
            }
            continue;
        }

        let mut row = entry.clone();
        if let (Some(owner), Some(row_obj)) = (owner, row.as_object_mut()) {
            row_obj
                .entry("implementation")
                .or_insert_with(|| Value::String(owner.to_string()));
        }
        upsert_by_key(
            rows,
            |existing| same_implementation_row(existing, &row),
            row.clone(),
        );
    }
    Ok(())
}

fn str_field<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(|v| v.as_str())
}

/// A row is owned by `owner` when it is an unstamped foundation default or is
/// stamped with the same implementation id.
fn row_owned_by(row: &Value, owner: Option<&str>) -> bool {
    match str_field(row, "implementation") {
        None => true,
        Some(id) => Some(id) == owner,
    }
}

/// `op: "remove"` matches a row when every selector field it carries equals the
/// row's value for that field.
fn remove_selector_matches(selector: &Value, row: &Value) -> bool {
    [
        "platform",
        "implementation",
        "componentName",
        "package",
        "importPath",
    ]
    .iter()
    .all(|key| match str_field(selector, key) {
        None => true,
        Some(want) => str_field(row, key) == Some(want),
    })
}

/// Upsert identity. A stamped row is keyed by `(platform, implementation,
/// componentName)`. An unstamped foundation default has no implementation id,
/// so it matches when `platform` and `componentName` agree and the two rows
/// share a module reference (`package` or `importPath`).
fn same_implementation_row(existing: &Value, incoming: &Value) -> bool {
    if str_field(existing, "platform") != str_field(incoming, "platform")
        || str_field(existing, "componentName") != str_field(incoming, "componentName")
    {
        return false;
    }
    match str_field(existing, "implementation") {
        Some(id) => str_field(incoming, "implementation") == Some(id),
        None => ["package", "importPath"].iter().any(|key| {
            matches!(
                (str_field(existing, key), str_field(incoming, key)),
                (Some(a), Some(b)) if a == b
            )
        }),
    }
}

/// The JSON "kind" of a value, used for override type-safety checks.
fn json_kind(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn looks_like_token_file(obj: &serde_json::Map<String, Value>) -> bool {
    obj.values().next().is_some_and(|v| {
        v.as_object().is_some_and(|o| {
            o.contains_key("$schema") || o.contains_key("$ref") || o.contains_key("name")
        })
    })
}

fn looks_like_mode_set_doc(obj: &serde_json::Map<String, Value>) -> bool {
    obj.contains_key("modes")
        && obj.contains_key("default")
        && obj.get("name").and_then(|v| v.as_str()).is_some()
        && !obj
            .values()
            .any(|v| v.as_object().is_some_and(|o| o.contains_key("$schema")))
}

fn parse_mode_set(
    path: &Path,
    obj: &serde_json::Map<String, Value>,
) -> Result<Option<ModeSetRecord>, CoreError> {
    let (Some(name), Some(default_mode), Some(items)) = (
        obj.get("name").and_then(Value::as_str),
        obj.get("default").and_then(Value::as_str),
        obj.get("modes").and_then(Value::as_array),
    ) else {
        return Ok(None);
    };
    let modes = crate::identity::mode_names(items)
        .map_err(|e| CoreError::ParseError(format!("{}: {e}", path.display())))?;
    Ok(Some(ModeSetRecord {
        file: path.to_path_buf(),
        name: name.to_string(),
        modes,
        default_mode: default_mode.to_string(),
    }))
}

/// Count the name-object fields in `raw` that match the given context map.
///
/// Used for context-aware candidate selection in [`TokenGraph::resolve_concept_in_context`]
/// and `cascade::resolve_reference`: the candidate with the highest score is the
/// best fit for the requested context.
pub(crate) fn name_ctx_score(
    raw: &Value,
    ctx: &std::collections::HashMap<String, String>,
) -> usize {
    let Some(name) = raw.get("name") else {
        return 0;
    };
    ctx.iter()
        .filter(|(k, v)| {
            name.get(k.as_str())
                .and_then(|f| f.as_str())
                .is_some_and(|f| f == v.as_str())
        })
        .count()
}

pub(crate) fn extract_alias_target(obj: &serde_json::Map<String, Value>) -> Option<String> {
    if let Some(r) = obj.get("$ref").and_then(|v| v.as_str()) {
        return Some(normalize_ref_target(r));
    }
    if let Some(s) = obj.get("value").and_then(|v| v.as_str()) {
        if s.starts_with('{') && s.ends_with('}') && s.len() > 2 {
            return Some(s[1..s.len() - 1].to_string());
        }
    }
    None
}

fn normalize_ref_target(s: &str) -> String {
    let s = s.trim();
    let file_name = s.rsplit(['/', '\\']).next().unwrap_or(s);
    file_name
        .strip_suffix(".json")
        .unwrap_or(file_name)
        .to_string()
}

impl TokenGraph {
    /// Resolve an alias target string to a `TokenRecord`, trying indexes in
    /// priority order:
    ///
    /// 1. **UUID index** — cascade `$ref` stores the target's UUID (canonical).
    /// 2. **Direct graph key** — legacy object-format tokens are keyed by slug.
    /// 3. **Legacy name index** — inline composite `{name}` refs that reference
    ///    cascade tokens by their human-readable name.
    pub fn resolve_alias_key<'a>(&'a self, target: &str) -> Option<&'a TokenRecord> {
        // 1. UUID → graph key (cascade format canonical path).
        if let Some(k) = self.uuid_index.get(target) {
            if let Some(rec) = self.tokens.get(k) {
                return Some(rec);
            }
        }
        // 2. Direct lookup — object-format tokens are keyed by their legacy slug.
        if let Some(rec) = self.tokens.get(target) {
            return Some(rec);
        }
        // 3. Legacy name → graph key (inline composite refs into cascade tokens).
        if let Some(k) = self.legacy_name_index.get(target) {
            return self.tokens.get(k);
        }
        None
    }

    /// Relationship whose own `uuid`, or `setUuid`, equals `target` — i.e.
    /// `target` is a CTR-side alias anchor rather than a token-side one.
    /// Shared by [`Self::relationship_target_exists`] and
    /// [`Self::resolve_relationship_ref`]'s sibling-CTR fallback.
    fn find_relationship_target(&self, target: &str) -> Option<&RelationshipRecord> {
        self.relationships.iter().find(|r| {
            r.uuid.as_deref() == Some(target)
                || r.raw.get("setUuid").and_then(|v| v.as_str()) == Some(target)
        })
    }

    /// Every relationship `uuid` and `setUuid`: the set [`Self::relationship_target_exists`]
    /// tests membership of, for a caller checking many targets in one pass.
    pub fn relationship_anchors(&self) -> HashSet<&str> {
        self.relationships
            .iter()
            .flat_map(|r| {
                r.uuid
                    .as_deref()
                    .into_iter()
                    .chain(r.raw.get("setUuid").and_then(|v| v.as_str()))
            })
            .collect()
    }

    /// Relationships that are members of the mode-set group `set_uuid`
    /// (their `setUuid` equals it), in file order.
    pub fn relationship_set_members(&self, set_uuid: &str) -> Vec<&RelationshipRecord> {
        self.relationships
            .iter()
            .filter(|r| r.raw.get("setUuid").and_then(|v| v.as_str()) == Some(set_uuid))
            .collect()
    }

    /// Whether `target` resolves to a relationship's own `uuid`, or to a
    /// mode-set group id that only survives as `setUuid` on sibling
    /// relationships — i.e. a CTR-side alias anchor, for callers that already
    /// tried [`Self::resolve_alias_key`] (token-side) and came up empty.
    pub fn relationship_target_exists(&self, target: &str) -> bool {
        self.find_relationship_target(target).is_some()
    }

    /// Resolve a Component/Token Relationship (CTR) `legacyKey` to a token,
    /// for callers that already tried [`Self::resolve_alias_key`] (token-side)
    /// and came up empty.
    ///
    /// Tries the CTR's `$ref` target first, via [`Self::resolve_alias_key`].
    /// When that misses, `$ref` may point at a *sibling* CTR's own
    /// `uuid`/`setUuid` rather than a token (e.g. `avatar-group-size-100`'s
    /// `$ref` targets `avatar-size-100`'s scale-set `setUuid`) — recurses
    /// into that sibling's own `legacyKey` to follow the chain, which may run
    /// several CTRs deep (e.g. `drop-zone-title-font-size` →
    /// `illustrated-message-medium-title-font-size` → `body-size-s` → a
    /// token's `conceptId`) before landing on a token or an inline value.
    /// Falls back to the CTR's own inline `value` when it carries one
    /// directly (e.g. `avatar-size-100`'s dimension) — see
    /// [`Self::reindex_relationship_tokens`] for which schemas qualify
    /// (`font-family`'s inline value, e.g. `code-font-family`, deliberately
    /// doesn't: no schema-driven comparison rule for it here, so a chain
    /// that bottoms out there — e.g. `code-cjk-font-family` — stays
    /// unresolved by design). Returns `None` when no CTR has that
    /// `legacyKey`, or no path found a usable value.
    pub fn resolve_relationship_ref<'a>(&'a self, legacy_key: &str) -> Option<&'a TokenRecord> {
        self.resolve_relationship_ref_inner(legacy_key, 0)
    }

    fn resolve_relationship_ref_inner<'a>(
        &'a self,
        legacy_key: &str,
        depth: usize,
    ) -> Option<&'a TokenRecord> {
        // ponytail: depth cap guards a cyclic/malformed $ref chain; real
        // chains observed so far are 3 hops deep at most.
        if depth > 16 {
            return None;
        }
        let via_ref = self
            .relationships
            .iter()
            .find(|r| r.raw.get("legacyKey").and_then(|v| v.as_str()) == Some(legacy_key))
            .and_then(|rec| rec.raw.get("$ref").and_then(|v| v.as_str()))
            .and_then(|target| {
                self.resolve_alias_key(target).or_else(|| {
                    let sibling_key = self
                        .find_relationship_target(target)?
                        .raw
                        .get("legacyKey")
                        .and_then(|v| v.as_str())?;
                    self.resolve_relationship_ref_inner(sibling_key, depth + 1)
                })
            });
        via_ref.or_else(|| self.relationship_tokens.get(legacy_key))
    }

    /// Relationship record whose `legacyKey` matches and whose
    /// `scope.options` best fits `ctx` — same tie-break style as
    /// [`Self::resolve_concept_in_context`] (highest match count wins), but
    /// scored against a CTR's `scope.options` rather than a token's `name`.
    ///
    /// Some CTRs emit multiple sibling records under one `legacyKey`,
    /// distinguished only by `scope.options` (e.g.
    /// `opacity-checkerboard-square-dark`'s light/dark/wireframe
    /// `colorScheme` variants, each `$ref`-ing a different palette step) —
    /// [`Self::resolve_relationship_ref`]'s plain `.find()` picks whichever
    /// sibling happens first, which is wrong whenever the siblings disagree
    /// (as they do here: light/wireframe target gray-200, dark targets
    /// gray-800). This scores every same-`legacyKey` sibling against `ctx`.
    fn best_relationship_candidate<'a>(
        &'a self,
        legacy_key: &str,
        ctx: &std::collections::HashMap<String, String>,
    ) -> Option<&'a RelationshipRecord> {
        let mut best_score: Option<usize> = None;
        let mut best_uuid: Option<&str> = None;
        let mut best: Option<&RelationshipRecord> = None;
        for r in &self.relationships {
            if r.raw.get("legacyKey").and_then(Value::as_str) != Some(legacy_key) {
                continue;
            }
            let scope_options = r.raw.get("scope").and_then(|s| s.get("options"));
            // A record that doesn't mention a `ctx` key at all doesn't
            // discriminate on it (e.g. a single-record CTR with no
            // `colorScheme` option covers every mode) — only an explicit,
            // disagreeing value disqualifies a candidate. Re-verify like
            // `resolve_set_member_in_context` does: a sibling that
            // explicitly names *some* `ctx` key with a different value is
            // never acceptable, even as a last resort — an uncovered mode
            // (e.g. a Wireframe variant no sibling declares) must fall
            // through to `SkippedUncovered`, not silently compare against a
            // sibling scoped to a different mode.
            let conflicts = ctx.iter().any(|(k, v)| {
                scope_options
                    .and_then(|o| o.get(k.as_str()))
                    .and_then(Value::as_str)
                    .is_some_and(|existing| existing != v.as_str())
            });
            if conflicts {
                continue;
            }
            let score = ctx
                .iter()
                .filter(|(k, v)| {
                    scope_options
                        .and_then(|o| o.get(k.as_str()))
                        .and_then(Value::as_str)
                        == Some(v.as_str())
                })
                .count();
            let cand_uuid = r.uuid.as_deref().unwrap_or("");
            // Higher score wins; equal scores break on uuid lexicographic
            // ascending — same convention as `resolve_concept_in_context`, so
            // two siblings scoring equally on disjoint context keys (e.g.
            // one scoped only by `colorScheme`, the other only by `scale`)
            // pick a stable candidate instead of whichever loaded first.
            let is_better = match best_score {
                None => true,
                Some(b) => score > b || (score == b && Some(cand_uuid) < best_uuid),
            };
            if is_better {
                best_score = Some(score);
                best_uuid = Some(cand_uuid);
                best = Some(r);
            }
        }
        best
    }

    /// Whether any relationship record (any sibling, regardless of context)
    /// carries this `legacyKey` — used to tell "this token isn't CTR-backed
    /// at all" (safe to fall back to its own direct `conceptId`) apart from
    /// "it's CTR-backed but no sibling matches this context" (genuinely
    /// uncovered; must not fall back to a differently-scoped sibling).
    pub fn has_relationship_record(&self, legacy_key: &str) -> bool {
        self.relationships
            .iter()
            .any(|r| r.raw.get("legacyKey").and_then(Value::as_str) == Some(legacy_key))
    }

    /// Context-aware sibling of [`Self::resolve_relationship_ref`]: picks the
    /// same-`legacyKey` relationship record whose `scope.options` best
    /// matches `ctx` (via [`Self::best_relationship_candidate`]) instead of
    /// the first one found, then resolves its `$ref` through
    /// [`Self::resolve_alias_in_context`] so a `$ref` to a mode-set
    /// (`conceptId`) also lands on the `ctx`-appropriate member.
    pub fn resolve_relationship_ref_in_context<'a>(
        &'a self,
        legacy_key: &str,
        ctx: &std::collections::HashMap<String, String>,
    ) -> Option<&'a TokenRecord> {
        self.resolve_relationship_ref_in_context_inner(legacy_key, ctx, 0)
    }

    fn resolve_relationship_ref_in_context_inner<'a>(
        &'a self,
        legacy_key: &str,
        ctx: &std::collections::HashMap<String, String>,
        depth: usize,
    ) -> Option<&'a TokenRecord> {
        if depth > 16 {
            return None;
        }
        let via_ref = self
            .best_relationship_candidate(legacy_key, ctx)
            .and_then(|rec| rec.raw.get("$ref").and_then(|v| v.as_str()))
            .and_then(|target| {
                self.resolve_alias_in_context(target, ctx).or_else(|| {
                    let sibling_key = self
                        .find_relationship_target(target)?
                        .raw
                        .get("legacyKey")
                        .and_then(|v| v.as_str())?;
                    self.resolve_relationship_ref_in_context_inner(sibling_key, ctx, depth + 1)
                })
            });
        via_ref.or_else(|| self.best_relationship_token_in_context(legacy_key, ctx))
    }

    /// Whether `legacy_key`'s resolved value differs across `mode_set`'s
    /// modes, with every other declared mode set (`self.mode_sets`) held at
    /// its own `default_mode`. This is the primitive Nate Baldwin's Figma
    /// "mode-group" collection membership needs (bead `cn3v.2`): a concept
    /// belongs in `mode_set`'s mode-group collection iff this returns true.
    /// Built only on [`Self::resolve_relationship_ref_in_context`] — no new
    /// resolver logic.
    pub fn diverges_on_axis(&self, legacy_key: &str, mode_set: &ModeSetRecord) -> bool {
        let base_ctx: std::collections::HashMap<String, String> = self
            .mode_sets
            .iter()
            .filter(|ms| ms.name != mode_set.name)
            .map(|ms| (ms.name.clone(), ms.default_mode.clone()))
            .collect();

        let resolved: Vec<Option<Value>> = mode_set
            .modes
            .iter()
            .map(|mode| {
                let mut ctx = base_ctx.clone();
                ctx.insert(mode_set.name.clone(), mode.clone());
                self.resolve_relationship_ref_in_context(legacy_key, &ctx)
                    .map(|r| r.resolve_leaf_in_context(self, &ctx).raw["value"].clone())
            })
            .collect();
        resolved.windows(2).any(|w| w[0] != w[1])
    }

    /// Resolve a concept-level UUID to the context-appropriate child record.
    ///
    /// Picks the child from `concept_id_index` whose name-object fields best match
    /// `ctx` (greatest count of matching key=value pairs).  Tie-breaks are stable:
    /// among equal-score children the one with the lexicographically smallest `uuid`
    /// wins, so repeated calls with the same arguments always return the same token.
    ///
    /// Returns `None` when no children are registered for `concept_id`.
    pub fn resolve_concept_in_context<'a>(
        &'a self,
        concept_id: &str,
        ctx: &std::collections::HashMap<String, String>,
    ) -> Option<&'a TokenRecord> {
        let keys = self.concept_id_index.get(concept_id)?;
        let mut best_score = 0usize;
        let mut best_uuid: Option<&str> = None;
        let mut best: Option<&TokenRecord> = None;

        for key in keys {
            let Some(rec) = self.tokens.get(key) else {
                continue;
            };
            let score = name_ctx_score(&rec.raw, ctx);
            let cand_uuid = rec.uuid.as_deref().unwrap_or("");
            // Higher score wins; equal scores break on uuid lexicographic ascending.
            let is_better = match best {
                None => true,
                Some(_) => {
                    score > best_score || (score == best_score && Some(cand_uuid) < best_uuid)
                }
            };
            if is_better {
                best_score = score;
                best_uuid = Some(cand_uuid);
                best = Some(rec);
            }
        }
        best
    }

    /// Context-aware alias resolution: checks `concept_id_index` first.
    ///
    /// When `alias_target` is a concept-level UUID, returns the mode-appropriate child
    /// via [`TokenGraph::resolve_concept_in_context`].  Falls back to the standard
    /// [`TokenGraph::resolve_alias_key`] path (uuid_index → direct → legacy name)
    /// for all other alias targets.
    ///
    /// Use this in chain-walking code that has an active resolution context; use
    /// `resolve_alias_key` for context-free alias resolution (e.g. `resolve_leaf`).
    pub fn resolve_alias_in_context<'a>(
        &'a self,
        alias_target: &str,
        ctx: &std::collections::HashMap<String, String>,
    ) -> Option<&'a TokenRecord> {
        if self.concept_id_index.contains_key(alias_target) {
            return self.resolve_concept_in_context(alias_target, ctx);
        }
        self.resolve_alias_key(alias_target)
    }
}

impl TokenRecord {
    /// Follow alias edges until a non-alias or missing target.
    ///
    /// Resolution priority per hop (via [`TokenGraph::resolve_alias_key`]):
    /// 1. UUID index — canonical for cascade `$ref` targets.
    /// 2. Direct graph key — legacy slug-keyed object-format tokens.
    /// 3. Legacy name index — inline composite `{name}` refs into cascade tokens.
    ///
    /// Cycle detection keys on the *resolved graph key* of each hop (not the
    /// raw alias string), so chains that mix UUID and name references to the
    /// same token are correctly detected.
    pub fn resolve_leaf<'a>(&'a self, graph: &'a TokenGraph) -> &'a TokenRecord {
        let mut current = self;
        // Seed with the starting token's graph key.
        let mut seen: Vec<&str> = vec![&self.name];
        while let Some(target_name) = current.alias_target.as_deref() {
            let Some(next) = graph.resolve_alias_key(target_name) else {
                break;
            };
            // Use the resolved graph key, not the raw alias string, so that a
            // UUID ref and a name ref to the same token are both detected.
            if seen.contains(&next.name.as_str()) {
                break;
            }
            seen.push(&next.name);
            current = next;
        }
        current
    }

    /// Context-aware twin of [`TokenRecord::resolve_leaf`]: walks alias edges via
    /// [`TokenGraph::resolve_alias_in_context`] instead of `resolve_alias_key`, so a
    /// hop that lands on a `conceptId` re-enters the mode-appropriate child instead of
    /// falling back to an arbitrary (first-indexed) one. Use this when the caller has
    /// an active mode context (e.g. resolving a `.Color theme` set member's own
    /// `$ref` chain); use `resolve_leaf` when there is none.
    pub fn resolve_leaf_in_context<'a>(
        &'a self,
        graph: &'a TokenGraph,
        ctx: &std::collections::HashMap<String, String>,
    ) -> &'a TokenRecord {
        let mut current = self;
        let mut seen: Vec<&str> = vec![&self.name];
        while let Some(target_name) = current.alias_target.as_deref() {
            let Some(next) = graph.resolve_alias_in_context(target_name, ctx) else {
                break;
            };
            if seen.contains(&next.name.as_str()) {
                break;
            }
            seen.push(&next.name);
            current = next;
        }
        current
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use serde_json::json;
    use std::io::Write;
    use tempfile::tempdir;

    use super::*;

    fn write_json(dir: &tempfile::TempDir, filename: &str, value: serde_json::Value) {
        let path = dir.path().join(filename);
        let mut f = std::fs::File::create(&path).unwrap();
        write!(f, "{value}").unwrap();
    }

    #[test]
    fn sidecar_merges_name_into_token_raw() {
        let tokens_dir = tempdir().unwrap();
        let names_dir = tempdir().unwrap();

        write_json(
            &tokens_dir,
            "t.json",
            json!({
                "blue-100": { "$schema": "https://example.com/color-set.json", "value": "#0000ff" }
            }),
        );
        write_json(
            &names_dir,
            "t.json",
            json!({
                "blue-100": { "property": "color", "colorFamily": "blue", "scaleIndex": 100 }
            }),
        );

        let g = TokenGraph::from_json_dir_with_names(tokens_dir.path(), Some(names_dir.path()))
            .unwrap();
        let token = g.tokens.get("blue-100").unwrap();
        let name = token.raw.get("name").expect("name merged from sidecar");
        assert_eq!(name["colorFamily"], "blue");
        assert_eq!(name["scaleIndex"], 100);
    }

    #[test]
    fn names_and_catalogs_extends_inline_mode_sets_and_merges_sidecar() {
        let tokens_dir = tempdir().unwrap();
        let names_dir = tempdir().unwrap();
        let mode_sets_dir = tempdir().unwrap();
        let components_dir = tempdir().unwrap();

        // Token plus an inline mode-set doc co-located in the tokens tree.
        write_json(
            &tokens_dir,
            "color.json",
            json!({
                "blue-100": { "$schema": "https://example.com/color-set.json", "value": "#0000ff" }
            }),
        );
        write_json(
            &tokens_dir,
            "inline-mode-set.json",
            json!({ "name": "scale", "modes": ["desktop", "mobile"], "default": "desktop" }),
        );
        // Sidecar name for the token.
        write_json(
            &names_dir,
            "color.json",
            json!({
                "blue-100": { "property": "color", "colorFamily": "blue" }
            }),
        );
        // Catalog mode-set + component in separate dirs.
        write_json(
            &mode_sets_dir,
            "color-scheme.json",
            json!({ "name": "colorScheme", "modes": ["light", "dark"], "default": "light" }),
        );
        write_json(
            &components_dir,
            "button.json",
            json!({ "name": "button", "description": "Primary action" }),
        );

        let g = TokenGraph::from_json_dir_with_names_and_catalogs(
            tokens_dir.path(),
            Some(names_dir.path()),
            Some(mode_sets_dir.path()),
            Some(components_dir.path()),
        )
        .unwrap();

        // Inline mode set is preserved AND catalog mode set is appended (extend).
        let names: Vec<&str> = g.mode_sets.iter().map(|m| m.name.as_str()).collect();
        assert!(names.contains(&"scale"), "inline mode set must be kept");
        assert!(
            names.contains(&"colorScheme"),
            "catalog mode set must be appended"
        );
        assert_eq!(g.mode_sets.len(), 2);

        // Catalog component is loaded.
        assert_eq!(g.components.len(), 1);
        assert_eq!(g.components[0].name, "button");

        // Sidecar name merged into the token raw.
        let token = g.tokens.get("blue-100").unwrap();
        assert_eq!(token.raw["name"]["colorFamily"], "blue");
    }

    #[test]
    fn inline_name_wins_over_sidecar() {
        let tokens_dir = tempdir().unwrap();
        let names_dir = tempdir().unwrap();

        write_json(
            &tokens_dir,
            "t.json",
            json!({
                "blue-100": {
                    "$schema": "https://example.com/color-set.json",
                    "value": "#0000ff",
                    "name": { "property": "color", "colorFamily": "inline-value" }
                }
            }),
        );
        write_json(
            &names_dir,
            "t.json",
            json!({
                "blue-100": { "property": "color", "colorFamily": "sidecar-value" }
            }),
        );

        let g = TokenGraph::from_json_dir_with_names(tokens_dir.path(), Some(names_dir.path()))
            .unwrap();
        let token = g.tokens.get("blue-100").unwrap();
        let name = token.raw.get("name").unwrap();
        assert_eq!(
            name["colorFamily"], "inline-value",
            "inline name must win over sidecar"
        );
    }

    #[test]
    fn sidecar_unknown_slug_is_ignored() {
        let tokens_dir = tempdir().unwrap();
        let names_dir = tempdir().unwrap();

        write_json(
            &tokens_dir,
            "t.json",
            json!({
                "real-token": { "$schema": "https://example.com/color.json", "value": "#fff" }
            }),
        );
        write_json(
            &names_dir,
            "t.json",
            json!({
                "nonexistent-token": { "property": "color", "colorFamily": "blue" }
            }),
        );

        let g = TokenGraph::from_json_dir_with_names(tokens_dir.path(), Some(names_dir.path()))
            .unwrap();
        let token = g.tokens.get("real-token").unwrap();
        assert!(token.raw.get("name").is_none());
    }

    #[test]
    fn duplicate_sidecar_slug_returns_error() {
        let names_dir = tempdir().unwrap();
        write_json(
            &names_dir,
            "a.json",
            json!({
                "blue-100": { "property": "color", "colorFamily": "blue" }
            }),
        );
        write_json(
            &names_dir,
            "b.json",
            json!({
                "blue-100": { "property": "color", "colorFamily": "blue" }
            }),
        );

        let result = TokenGraph::load_sidecar_names(names_dir.path());
        assert!(result.is_err());
    }

    #[test]
    fn from_json_dir_without_names_unchanged() {
        let tokens_dir = tempdir().unwrap();
        write_json(
            &tokens_dir,
            "t.json",
            json!({
                "blue-100": { "$schema": "https://example.com/color-set.json", "value": "#0000ff" }
            }),
        );

        let g = TokenGraph::from_json_dir(tokens_dir.path()).unwrap();
        let token = g.tokens.get("blue-100").unwrap();
        assert!(token.raw.get("name").is_none());
    }

    // ── apply_platform_manifest (Foundation→Platform cascade) ──────────────────

    #[test]
    fn manifest_mode_set_crosswalk_uses_merged_modes() {
        let mut graph = foundation_graph().with_mode_sets(vec![ModeSetRecord {
            file: PathBuf::from("contrast.json"),
            name: "contrast".into(),
            modes: vec!["regular".into()],
            default_mode: "regular".into(),
        }]);
        graph
            .apply_platform_manifest(&json!({"extensions": {
                "modeSets": [{"op": "addMode", "name": "contrast", "mode": "high"}],
                "platformExtensions": [{
                    "platform": "iOS", "extends": "contrast",
                    "extensions": [{"termId": "high", "platformTerm": "increased"}]
                }]
            }}))
            .unwrap();
        assert_eq!(
            graph.platform_extensions[0].raw["extensions"][0]["platformTerm"],
            "increased"
        );

        let err = graph
            .apply_platform_manifest(&json!({"extensions": {
                "modeSets": [{"op": "removeMode", "name": "contrast", "mode": "high"}]
            }}))
            .unwrap_err();
        assert!(err.to_string().contains("termId \"high\""));
        assert!(err.to_string().contains("\"contrast\" mode set"));
    }

    #[test]
    fn manifest_crosswalk_rejects_unknown_mode_or_target() {
        for (target, term, expected) in [
            ("contrast", "increased", "\"contrast\" mode set"),
            (
                "unknown-axis",
                "high",
                "no such base registry or active mode set",
            ),
        ] {
            let mut graph = foundation_graph().with_mode_sets(vec![ModeSetRecord {
                file: PathBuf::from("contrast.json"),
                name: "contrast".into(),
                modes: vec!["regular".into(), "high".into()],
                default_mode: "regular".into(),
            }]);
            let err = graph
                .apply_platform_manifest(&json!({"extensions": {
                    "platformExtensions": [{
                        "platform": "iOS", "extends": target,
                        "extensions": [{"termId": term}]
                    }]
                }}))
                .unwrap_err();
            assert!(err.to_string().contains(expected), "{err}");
        }
    }

    #[test]
    fn manifest_crosswalk_reads_the_graph_registry() {
        let manifest = json!({"extensions": {"platformExtensions": [{
            "platform": "iOS", "extends": "state",
            "extensions": [{"termId": "zzz-extra-state"}]
        }]}});
        let err = foundation_graph()
            .apply_platform_manifest(&manifest)
            .unwrap_err();
        assert!(err.to_string().contains("zzz-extra-state"), "{err}");

        let mut graph = foundation_graph();
        graph.set_registry(crate::registry::test_registry_with(
            "states",
            json!({"id": "zzz-extra-state"}),
        ));
        graph.apply_platform_manifest(&manifest).unwrap();
    }

    /// Build a small foundation graph for manifest cascade tests.
    fn foundation_graph() -> TokenGraph {
        TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "value": "#aaa", "uuid": "u-btn-bg"}),
            ),
            (
                "btn-fg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "color", "component": "button"}, "value": "#111", "uuid": "u-btn-fg"}),
            ),
            (
                "chk-bg".into(),
                PathBuf::from("checkbox.json"),
                json!({"name": {"property": "background-color", "component": "checkbox"}, "value": "#bbb", "uuid": "u-chk-bg"}),
            ),
        ])
    }

    #[test]
    fn manifest_field_joins_the_registry_catalog_before_queries_are_checked() {
        let field = |extra: Value| {
            let mut f = json!({
                "name": "zzNote", "kind": "semantic", "registry": null,
                "validation": "none", "serialization": {"position": 90},
                "excludeFromLegacyKey": true
            });
            f.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            f
        };
        let mut g = foundation_graph();
        assert!(g.registry().fields().get("zzNote").is_none());
        g.apply_platform_manifest(&json!({
            "exclude": ["zzNote=x"],
            "extensions": {"fields": [field(json!({}))]}
        }))
        .unwrap();
        let e = g.registry().fields().get("zzNote").unwrap();
        assert_eq!((e.position, e.exclude_from_legacy_key), (90, true));
        assert!(g.fields.iter().any(|f| f.name == "zzNote"));

        // A replace keeps the foundation position order and swaps the definition.
        let mut g = foundation_graph();
        g.apply_platform_manifest(&json!({"extensions": {"fields": [
            field(json!({"name": "state", "op": "replace", "reason": "r", "serialization": {"position": 77}}))
        ]}}))
        .unwrap();
        assert_eq!(g.registry().fields().get("state").unwrap().position, 77);
        let pos: Vec<_> = g
            .registry()
            .fields()
            .entries_by_position()
            .iter()
            .map(|e| e.position)
            .collect();
        assert!(pos.windows(2).all(|w| w[0] <= w[1]));

        // Not a field declaration: an error, not a silent skip.
        let mut g = foundation_graph();
        let err = g
            .apply_platform_manifest(&json!({"extensions": {"fields": [{"name": "bad"}]}}))
            .unwrap_err();
        let msg = err.to_string();
        assert!(
            msg.contains("MANIFEST-018") && msg.contains("serialization.position"),
            "{msg}"
        );
    }

    #[test]
    fn manifest_include_filters_to_matching_tokens() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "include": ["component=button"]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        assert_eq!(g.tokens.len(), 2);
        assert!(g.tokens.contains_key("btn-bg"));
        assert!(g.tokens.contains_key("btn-fg"));
        assert!(!g.tokens.contains_key("chk-bg"));
    }

    #[test]
    fn manifest_exclude_removes_matching_tokens() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "exclude": ["property=color"]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        assert!(!g.tokens.contains_key("btn-fg"));
        assert_eq!(g.tokens.len(), 2);
    }

    #[test]
    fn manifest_include_then_exclude_compose() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "include": ["component=button"],
            "exclude": ["property=color"]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        assert_eq!(g.tokens.len(), 1);
        assert!(g.tokens.contains_key("btn-bg"));
    }

    #[test]
    fn manifest_unparseable_query_errors() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "include": ["not-a-valid-query"]
        });
        assert!(matches!(
            g.apply_platform_manifest(&manifest),
            Err(CoreError::QueryParse(_))
        ));
    }

    #[test]
    fn manifest_override_by_uuid_adds_platform_token() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "u-btn-bg", "value": "#ffffff"}]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        let overridden = g
            .tokens
            .values()
            .find(|t| t.layer == Layer::Platform && t.uuid.as_deref() == Some("u-btn-bg"))
            .expect("platform override token present");
        assert_eq!(
            overridden.raw.get("value").and_then(|v| v.as_str()),
            Some("#ffffff")
        );
        // Name object is inherited from the foundation token.
        assert_eq!(overridden.raw["name"]["component"].as_str(), Some("button"));
    }

    #[test]
    fn manifest_override_by_query_targets_all_matches() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "property=background-color", "value": "#000000"}]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        let platform_overrides = g
            .tokens
            .values()
            .filter(|t| t.layer == Layer::Platform)
            .count();
        assert_eq!(platform_overrides, 2); // btn-bg + chk-bg
    }

    #[test]
    fn manifest_override_by_legacy_slug_adds_platform_token() {
        // Real override logs speak in legacy names (e.g. "blue-100"), not the
        // file:index keys cascade-format tokens are actually stored under.
        // Regression test for spectrum-design-data-8bkb.
        let mut g = cascade_graph_from(json!([
            {
                "name": { "property": "color", "colorFamily": "blue", "scaleIndex": 100 },
                "$schema": "https://example.com/color.json",
                "value": "rgb(0,0,255)",
                "uuid": "bbbbbbbb-0000-0000-0000-000000000001"
            }
        ]));
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "blue-100", "value": "rgb(255,0,0)"}]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        let overridden = g
            .tokens
            .values()
            .find(|t| t.layer == Layer::Platform)
            .expect("platform override token present — legacy slug target must resolve");
        assert_eq!(
            overridden.raw.get("value").and_then(|v| v.as_str()),
            Some("rgb(255,0,0)")
        );
    }

    #[test]
    fn manifest_override_type_change_errors() {
        let mut g = foundation_graph();
        // btn-bg value is a string; overriding with a number violates type safety.
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "u-btn-bg", "value": 42}]
        });
        assert!(matches!(
            g.apply_platform_manifest(&manifest),
            Err(CoreError::ParseError(_))
        ));
    }

    /// Foundation graph like [`foundation_graph`] but `btn-bg` is a pure `$ref`
    /// alias to a separate leaf token, instead of carrying a literal `value`.
    fn foundation_graph_with_alias_target() -> TokenGraph {
        TokenGraph::from_pairs(vec![
            (
                "btn-bg-leaf".into(),
                PathBuf::from("palette.json"),
                json!({"name": {"property": "color", "colorFamily": "blue", "scaleIndex": 100}, "value": "#aaa", "uuid": "u-btn-bg-leaf"}),
            ),
            (
                "btn-bg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "$ref": "u-btn-bg-leaf", "uuid": "u-btn-bg"}),
            ),
        ])
    }

    #[test]
    fn manifest_override_alias_type_change_errors() {
        // btn-bg is a pure $ref alias (no literal `value`); its leaf's value is a
        // string. Overriding with a number must still violate type safety instead
        // of silently applying (spectrum-design-data-c3qw).
        let mut g = foundation_graph_with_alias_target();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "u-btn-bg", "value": 42}]
        });
        assert!(matches!(
            g.apply_platform_manifest(&manifest),
            Err(CoreError::ParseError(_))
        ));
    }

    #[test]
    fn manifest_override_alias_same_type_succeeds() {
        // Same setup, but the override keeps the same kind (string) — must apply.
        let mut g = foundation_graph_with_alias_target();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "overrides": [{"target": "u-btn-bg", "value": "#000000"}]
        });
        g.apply_platform_manifest(&manifest).unwrap();
        let overridden = g
            .tokens
            .get("btn-bg")
            .expect("override replaces shadowed alias token in place");
        assert_eq!(
            overridden.raw.get("value").and_then(|v| v.as_str()),
            Some("#000000")
        );
    }

    #[test]
    fn manifest_extensions_add_platform_tokens() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "tokens": [
                    {"name": {"property": "elevation", "component": "card"}, "value": "4dp", "uuid": "u-card-elev"}
                ]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();
        let ext = g
            .tokens
            .values()
            .find(|t| t.uuid.as_deref() == Some("u-card-elev"))
            .expect("extension token present");
        assert_eq!(ext.layer, Layer::Platform);
    }

    #[test]
    fn manifest_mode_set_resolves_via_cascade() {
        use crate::cascade::{resolve, ResolutionContext};

        // Two same-layer candidates for the same slot, one authored against a
        // platform-local mode axis (`interfaceLevel`) that isn't a foundation
        // mode set at all — only `apply_platform_manifest` below teaches the
        // graph about it.
        let mut g = TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "value": "#aaa", "uuid": "u-btn-bg"}),
            ),
            (
                "btn-bg-elevated".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button", "interfaceLevel": "elevated"}, "value": "#ccc", "uuid": "u-btn-bg-elevated"}),
            ),
        ]);

        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [
                    {"name": "interfaceLevel", "modes": ["base", "elevated"], "default": "base"}
                ]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        let declared = g
            .mode_sets
            .iter()
            .find(|m| m.name == "interfaceLevel")
            .expect("manifest-declared mode set present");
        assert_eq!(declared.default_mode, "base");

        // With `interfaceLevel: elevated` requested, the elevated-specific
        // token outranks the base one on specificity.
        let ctx = ResolutionContext::new().with("interfaceLevel", "elevated");
        let winner = resolve(&g, &ctx).expect("should find a winner");
        assert_eq!(winner.uuid.as_deref(), Some("u-btn-bg-elevated"));

        // Explicitly requesting `interfaceLevel: base` rules the elevated
        // candidate out via `matches_context`, so the base token wins.
        let base_ctx = ResolutionContext::new().with("interfaceLevel", "base");
        let base_winner = resolve(&g, &base_ctx).expect("should find a winner");
        assert_eq!(base_winner.uuid.as_deref(), Some("u-btn-bg"));
    }

    fn scale_mode_set() -> ModeSetRecord {
        ModeSetRecord {
            file: PathBuf::from("mode-sets/scale.json"),
            name: "scale".to_string(),
            modes: vec!["desktop".to_string(), "mobile".to_string()],
            default_mode: "desktop".to_string(),
        }
    }

    #[test]
    fn manifest_mode_set_add_mode_appends_without_restating_others() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "addMode", "mode": "tv"}]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        let scale = g.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.modes, vec!["desktop", "mobile", "tv"]);
        assert_eq!(scale.default_mode, "desktop");
    }

    #[test]
    fn manifest_mode_set_add_mode_duplicate_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "addMode", "mode": "mobile"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_add_mode_missing_target_errors() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "addMode", "mode": "tv"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_remove_mode_drops_a_non_default_value() {
        let mut g = foundation_graph().with_mode_sets(vec![ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".to_string(),
            modes: vec![
                "light".to_string(),
                "dark".to_string(),
                "wireframe".to_string(),
            ],
            default_mode: "light".to_string(),
        }]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "colorScheme", "op": "removeMode", "mode": "wireframe"}]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        let cs = g
            .mode_sets
            .iter()
            .find(|m| m.name == "colorScheme")
            .unwrap();
        assert_eq!(cs.modes, vec!["light", "dark"]);
    }

    #[test]
    fn manifest_mode_set_remove_mode_of_current_default_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "removeMode", "mode": "desktop"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_remove_mode_last_remaining_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![ModeSetRecord {
            file: PathBuf::from("mode-sets/single.json"),
            name: "single".to_string(),
            modes: vec!["only".to_string()],
            default_mode: "only".to_string(),
        }]);
        // Retarget the default first so the "current default" guard doesn't
        // fire before the "last remaining mode" guard is exercised.
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [
                    {"name": "single", "op": "addMode", "mode": "other"},
                    {"name": "single", "op": "setDefault", "default": "other"},
                    {"name": "single", "op": "removeMode", "mode": "only"},
                    {"name": "single", "op": "removeMode", "mode": "other"}
                ]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_set_default_retargets() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [
                    {"name": "scale", "op": "addMode", "mode": "tv"},
                    {"name": "scale", "op": "setDefault", "default": "tv"}
                ]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        let scale = g.mode_sets.iter().find(|m| m.name == "scale").unwrap();
        assert_eq!(scale.default_mode, "tv");
    }

    #[test]
    fn manifest_mode_set_set_default_to_nonmember_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "setDefault", "default": "tv"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_remove_drops_the_whole_set() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "remove"}]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        assert!(!g.mode_sets.iter().any(|m| m.name == "scale"));
    }

    #[test]
    fn manifest_mode_set_remove_missing_target_errors() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "remove"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_unknown_op_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "bogus"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_op_with_non_string_op_errors() {
        // A non-string "op" (e.g. a number) must not silently fall through to the
        // plain add/replace path and be dropped there — it's a manifest error.
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": 1}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_op_missing_name_errors() {
        let mut g = foundation_graph().with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"op": "addMode", "mode": "tv"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_remove_mode_still_referenced_errors() {
        // A token authored against "scale": "mobile" must block removeMode from
        // dropping "mobile" — cascade matching never checks a token's mode value
        // against the mode set's remaining `modes`, so an orphaned reference would
        // keep matching (spectrum-design-data reviewer finding).
        let mut g = TokenGraph::from_pairs(vec![(
            "btn-bg-mobile".into(),
            PathBuf::from("button.json"),
            json!({"name": {"property": "background-color", "component": "button", "scale": "mobile"}, "value": "#ccc", "uuid": "u-btn-bg-mobile"}),
        )])
        .with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "removeMode", "mode": "mobile"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_remove_still_referenced_errors() {
        let mut g = TokenGraph::from_pairs(vec![(
            "btn-bg-mobile".into(),
            PathBuf::from("button.json"),
            json!({"name": {"property": "background-color", "component": "button", "scale": "mobile"}, "value": "#ccc", "uuid": "u-btn-bg-mobile"}),
        )])
        .with_mode_sets(vec![scale_mode_set()]);
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "remove"}]
            }
        });
        assert!(g.apply_platform_manifest(&manifest).is_err());
    }

    #[test]
    fn manifest_mode_set_add_mode_then_resolves_via_cascade() {
        use crate::cascade::{resolve, ResolutionContext};

        let mut g = TokenGraph::from_pairs(vec![
            (
                "btn-bg".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button"}, "value": "#aaa", "uuid": "u-btn-bg"}),
            ),
            (
                "btn-bg-tv".into(),
                PathBuf::from("button.json"),
                json!({"name": {"property": "background-color", "component": "button", "scale": "tv"}, "value": "#ccc", "uuid": "u-btn-bg-tv"}),
            ),
        ])
        .with_mode_sets(vec![scale_mode_set()]);

        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "modeSets": [{"name": "scale", "op": "addMode", "mode": "tv"}]
            }
        });
        g.apply_platform_manifest(&manifest).unwrap();

        let tv_ctx = ResolutionContext::new().with("scale", "tv");
        let tv_winner = resolve(&g, &tv_ctx).expect("should find a winner");
        assert_eq!(tv_winner.uuid.as_deref(), Some("u-btn-bg-tv"));

        let desktop_ctx = ResolutionContext::new().with("scale", "desktop");
        let desktop_winner = resolve(&g, &desktop_ctx).expect("should find a winner");
        assert_eq!(desktop_winner.uuid.as_deref(), Some("u-btn-bg"));
    }

    #[test]
    fn manifest_relationship_override_without_uuid_errors() {
        // Bypasses Layer 1 schema validation (which already requires "uuid"
        // alongside "op": "override"/"remove") to exercise graph.rs's own
        // uuid-required check directly.
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "relationships": [{
                    "op": "override",
                    "value": {"scope": {"component": "button", "property": "corner-radius"}, "value": "8px"}
                }]
            }
        });
        let err = g.apply_platform_manifest(&manifest).unwrap_err();
        assert!(err.to_string().contains("missing a \"uuid\""));
    }

    #[test]
    fn manifest_relationship_remove_without_uuid_errors() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "relationships": [{"op": "remove"}]
            }
        });
        let err = g.apply_platform_manifest(&manifest).unwrap_err();
        assert!(err.to_string().contains("missing a \"uuid\""));
    }

    #[test]
    fn scope_shape_accepts_every_shape_in_use() {
        for options in [
            json!({"size": "m", "isSelected": true, "scaleIndex": 100}),
            json!({"size": ["s", "m"], "isSelected": [false, true]}),
            json!({"state": ["selected", "hover"], "scale": "desktop"}),
            json!({}),
        ] {
            let rec = json!({"scope": {"component": "x", "property": "y", "options": options}});
            assert_eq!(unsupported_scope_shape(&rec), None, "{rec}");
        }
        // No scope or no options: nothing to refuse.
        assert_eq!(unsupported_scope_shape(&json!({"value": 1})), None);
        assert_eq!(
            unsupported_scope_shape(&json!({"scope": {"component": "x", "property": "y"}})),
            None
        );
    }

    #[test]
    fn scope_shape_refuses_what_the_solver_cannot_read() {
        for options in [
            json!({"size": {"min": 1}}),
            json!({"size": [["s"], "m"]}),
            json!({"size": null}),
            json!({"state": "hover"}),
        ] {
            let rec = json!({"scope": {"component": "x", "property": "y", "options": options}});
            let why = unsupported_scope_shape(&rec).expect("refused");
            assert!(why.contains("upgrade the CLI"), "{why}");
        }
        let not_object = json!({"scope": {"component": "x", "property": "y", "options": ["a"]}});
        assert!(unsupported_scope_shape(&not_object)
            .unwrap()
            .contains("not an object"));
    }

    #[test]
    fn loading_relationships_refuses_an_unsupported_shape() {
        let dir = std::env::temp_dir().join(format!("ddscope-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let good = json!([{"scope": {"component": "x", "property": "y", "options": {"size": ["s"]}}, "uuid": "a", "$ref": "t"}]);
        std::fs::write(dir.join("good.json"), good.to_string()).unwrap();
        assert_eq!(TokenGraph::load_spec_relationships(&dir).unwrap().len(), 1);
        let bad = json!([{"scope": {"component": "x", "property": "y", "options": {"future": {"a": 1}}}, "uuid": "b", "$ref": "t"}]);
        std::fs::write(dir.join("bad.json"), bad.to_string()).unwrap();
        let err = TokenGraph::load_spec_relationships(&dir)
            .unwrap_err()
            .to_string();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(
            err.contains("bad.json") && err.contains("record 0"),
            "{err}"
        );
        assert!(err.contains("upgrade the CLI"), "{err}");
    }

    #[test]
    fn loading_relationships_refuses_an_unknown_scope_field() {
        let dir = std::env::temp_dir().join(format!("ddscope-field-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let bad = json!([{"scope": {"component": "x", "property": "y", "slot": "top"}, "uuid": "b", "$ref": "t"}]);
        std::fs::write(dir.join("bad.json"), bad.to_string()).unwrap();
        let err = TokenGraph::load_spec_relationships(&dir)
            .unwrap_err()
            .to_string();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(
            err.contains("scope.slot") && err.contains("record 0"),
            "{err}"
        );
        assert!(err.contains("upgrade the CLI"), "{err}");
    }

    #[test]
    fn manifest_relationship_add_and_override_refuse_an_unsupported_shape() {
        let any_of = json!({"scope": {"component": "button", "property": "color",
            "options": {"future": {"min": 1}}}, "value": "#fff", "uuid": "u-new"});
        let mut g = foundation_graph();
        let add = json!({
            "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
            "extensions": {"relationships": [any_of.clone()]}
        });
        let err = g.apply_platform_manifest(&add).unwrap_err().to_string();
        assert!(err.contains("upgrade the CLI"), "{err}");

        let mut g = foundation_graph();
        let over = json!({
            "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
            "extensions": {"relationships": [{"op": "override", "uuid": "u-x", "value": any_of}]}
        });
        let err = g.apply_platform_manifest(&over).unwrap_err().to_string();
        assert!(err.contains("upgrade the CLI"), "{err}");
    }

    #[test]
    fn manifest_relationship_remove_is_not_checked_for_a_scope() {
        // A remove entry selects by uuid and carries no scope; the shape gate must not touch it.
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft", "foundationVersion": "1.0.0",
            "extensions": {"relationships": [{"op": "remove", "uuid": "u-missing"}]}
        });
        let err = g
            .apply_platform_manifest(&manifest)
            .unwrap_err()
            .to_string();
        assert!(err.contains("does not exist"), "{err}");
        assert!(!err.contains("upgrade the CLI"), "{err}");
    }

    #[test]
    fn manifest_relationship_unknown_op_errors() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "extensions": {
                "relationships": [{"op": "rename", "uuid": "u-whatever"}]
            }
        });
        let err = g.apply_platform_manifest(&manifest).unwrap_err();
        assert!(err.to_string().contains("unknown op"));
    }

    #[test]
    fn manifest_mode_set_restrictions_returned() {
        let mut g = foundation_graph();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0",
            "modeSetRestrictions": {
                "colorScheme": {"allowed": ["light", "dark"]}
            }
        });
        let outcome = g.apply_platform_manifest(&manifest).unwrap();
        assert_eq!(
            outcome.mode_set_restrictions.get("colorScheme"),
            Some(&vec!["light".to_string(), "dark".to_string()])
        );
    }

    #[test]
    fn manifest_empty_is_noop() {
        let mut g = foundation_graph();
        let before = g.tokens.len();
        let manifest = json!({
            "specVersion": "1.0.0-draft",
            "foundationVersion": "1.0.0"
        });
        let outcome = g.apply_platform_manifest(&manifest).unwrap();
        assert_eq!(g.tokens.len(), before);
        assert!(outcome.mode_set_restrictions.is_empty());
    }

    // ── resolve_alias_key / resolve_leaf (UUID-first, cycle guard) ────────────

    /// Helper: build a cascade-format graph from an array of token objects.
    ///
    /// Uses a temp file so cascade-format ingest (keyed file:index) is exercised.
    fn cascade_graph_from(tokens: serde_json::Value) -> TokenGraph {
        use std::io::Write;
        let dir = tempdir().unwrap();
        let path = dir.path().join("tokens.json");
        let mut f = std::fs::File::create(&path).unwrap();
        write!(f, "{tokens}").unwrap();
        // Keep `dir` alive until graph is loaded.
        let g = TokenGraph::from_json_dir(dir.path()).unwrap();
        g
    }

    #[test]
    fn resolve_alias_key_uuid_first() {
        // Two tokens: a leaf (palette value) and an alias pointing to it by UUID.
        let uuid = "aaaaaaaa-0000-0000-0000-000000000001";
        let g = cascade_graph_from(json!([
            {
                "name": { "property": "color", "colorFamily": "blue", "scaleIndex": 100 },
                "$schema": "https://example.com/color.json",
                "value": "rgb(0,0,255)",
                "uuid": uuid
            },
            {
                "name": { "property": "accent-background-color", "state": "default" },
                "$schema": "https://example.com/alias.json",
                "$ref": uuid,
                "uuid": "aaaaaaaa-0000-0000-0000-000000000002"
            }
        ]));

        // resolve_alias_key by UUID must find the leaf.
        let leaf = g.resolve_alias_key(uuid).expect("UUID lookup must succeed");
        assert_eq!(leaf.raw["value"], "rgb(0,0,255)");

        // resolve_leaf on the alias must traverse to the value token.
        let alias_key = g
            .tokens
            .iter()
            .find(|(_, r)| r.alias_target.is_some())
            .map(|(k, _)| k.clone())
            .unwrap();
        let alias_rec = g.tokens.get(&alias_key).unwrap();
        let resolved = alias_rec.resolve_leaf(&g);
        assert_eq!(resolved.raw["value"], "rgb(0,0,255)");
    }

    #[test]
    fn from_records_legacy_name_index_is_order_independent() {
        // `from_records` feeds the cache's `hydrate` path, whose input order
        // is a `redb` table's lexicographic key order, not the tokens' file/
        // array order — e.g. "...:10" (dark) sorts before "...:9" (light).
        // Build the same two color-set members (sharing one legacyKey) in
        // both orders and confirm `legacy_name_index` picks the "light" one
        // either way, instead of whichever happened to come first.
        let dark = TokenRecord {
            name: "color-aliases.tokens.json:10".to_string(),
            file: PathBuf::from("color-aliases.tokens.json"),
            index: 10,
            schema_url: None,
            uuid: Some("aaaaaaaa-0000-0000-0000-000000000010".to_string()),
            alias_target: None,
            raw: json!({
                "name": { "colorRole": "accent", "state": ["keyboard-focus"],
                          "colorScheme": "dark", "legacyKey": "accent-background-color-key-focus" }
            }),
            layer: Layer::Foundation,
        };
        let light = TokenRecord {
            name: "color-aliases.tokens.json:9".to_string(),
            file: PathBuf::from("color-aliases.tokens.json"),
            index: 9,
            schema_url: None,
            uuid: Some("aaaaaaaa-0000-0000-0000-000000000009".to_string()),
            alias_target: None,
            raw: json!({
                "name": { "colorRole": "accent", "state": ["keyboard-focus"],
                          "colorScheme": "light", "legacyKey": "accent-background-color-key-focus" }
            }),
            layer: Layer::Foundation,
        };

        for records in [vec![dark.clone(), light.clone()], vec![light, dark]] {
            let g = TokenGraph::from_records(records);
            let key = g
                .legacy_name_index
                .get("accent-background-color-key-focus")
                .expect("legacy key must resolve");
            assert_eq!(
                key, "color-aliases.tokens.json:9",
                "must prefer the light candidate"
            );
        }
    }

    #[test]
    fn legacy_name_index_tie_break_honors_declared_mode_set_default() {
        // The desktop/light tie-break in rebuild_legacy_name_index reads its
        // defaults from graph.mode_sets when that axis is declared there,
        // rather than always the hardcoded "desktop"/"light" literals — a
        // colorScheme mode set declaring "dark" as default must make the
        // dark candidate win, not light.
        let dark = TokenRecord {
            name: "color-aliases.tokens.json:10".to_string(),
            file: PathBuf::from("color-aliases.tokens.json"),
            index: 10,
            schema_url: None,
            uuid: Some("aaaaaaaa-0000-0000-0000-000000000010".to_string()),
            alias_target: None,
            raw: json!({
                "name": { "colorRole": "accent", "state": ["keyboard-focus"],
                          "colorScheme": "dark", "legacyKey": "accent-background-color-key-focus" }
            }),
            layer: Layer::Foundation,
        };
        let light = TokenRecord {
            name: "color-aliases.tokens.json:9".to_string(),
            file: PathBuf::from("color-aliases.tokens.json"),
            index: 9,
            schema_url: None,
            uuid: Some("aaaaaaaa-0000-0000-0000-000000000009".to_string()),
            alias_target: None,
            raw: json!({
                "name": { "colorRole": "accent", "state": ["keyboard-focus"],
                          "colorScheme": "light", "legacyKey": "accent-background-color-key-focus" }
            }),
            layer: Layer::Foundation,
        };
        let dark_default_color_scheme = ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".to_string(),
            modes: vec!["light".to_string(), "dark".to_string()],
            default_mode: "dark".to_string(),
        };

        let g = TokenGraph::from_records(vec![dark, light])
            .with_mode_sets(vec![dark_default_color_scheme]);
        let key = g
            .legacy_name_index
            .get("accent-background-color-key-focus")
            .expect("legacy key must resolve");
        assert_eq!(
            key, "color-aliases.tokens.json:10",
            "must prefer the declared-default (dark) candidate, not the hardcoded light literal"
        );
    }

    #[test]
    fn resolve_relationship_ref_follows_ctr_ref_to_token() {
        // A leaf token plus a CTR (Component/Token Relationship) whose $ref
        // points at it by UUID, keyed by legacyKey the way
        // packages/design-data/relationships/*.json entries are.
        let uuid = "cccccccc-0000-0000-0000-000000000001";
        let g = cascade_graph_from(json!([{
            "name": { "property": "font-weight", "value": "regular" },
            "$schema": "https://example.com/font-weight.json",
            "value": "regular",
            "uuid": uuid
        }]))
        .with_relationships(vec![RelationshipRecord {
            file: PathBuf::from("relationships/body.json"),
            index: 0,
            uuid: Some("dddddddd-0000-0000-0000-000000000001".to_string()),
            raw: json!({
                "legacyKey": "body-sans-serif-emphasized-font-weight",
                "$ref": uuid
            }),
        }]);

        let rec = g
            .resolve_relationship_ref("body-sans-serif-emphasized-font-weight")
            .expect("CTR $ref lookup must succeed");
        assert_eq!(rec.raw["value"], "regular");

        // Unknown legacyKey and a $ref-less (inline-value) CTR both miss.
        assert!(g.resolve_relationship_ref("no-such-key").is_none());
        let g_inline = g.with_relationships(vec![RelationshipRecord {
            file: PathBuf::from("relationships/code.json"),
            index: 0,
            uuid: Some("dddddddd-0000-0000-0000-000000000002".to_string()),
            raw: json!({
                "legacyKey": "code-font-family",
                "value": "Source Code Pro"
            }),
        }]);
        assert!(g_inline
            .resolve_relationship_ref("code-font-family")
            .is_none());
    }

    #[test]
    fn resolve_relationship_ref_resolves_inline_dimension_ctrs_preferring_desktop() {
        // avatar-size-100's CTR shape: a scale-set with a desktop and a mobile
        // entry sharing one legacyKey, each an inline dimension value (no
        // $ref) — the real shape in packages/design-data/relationships/avatar.json.
        let g = TokenGraph::default().with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/avatar.json"),
                index: 0,
                uuid: Some("eeeeeeee-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"component": "avatar", "property": "size", "options": {"scale": "mobile", "scaleIndex": 100}},
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
                    "value": "28px",
                    "uuid": "eeeeeeee-0000-0000-0000-000000000001",
                    "legacyKey": "avatar-size-100"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/avatar.json"),
                index: 1,
                uuid: Some("eeeeeeee-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"component": "avatar", "property": "size", "options": {"scale": "desktop", "scaleIndex": 100}},
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
                    "value": "24px",
                    "uuid": "eeeeeeee-0000-0000-0000-000000000002",
                    "legacyKey": "avatar-size-100"
                }),
            },
            // A scale-less inline CTR, e.g. alert-dialog-maximum-width.
            RelationshipRecord {
                file: PathBuf::from("relationships/alert-dialog.json"),
                index: 0,
                uuid: Some("eeeeeeee-0000-0000-0000-000000000003".to_string()),
                raw: json!({
                    "scope": {"component": "alert-dialog", "property": "maximum-width"},
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
                    "value": "480px",
                    "uuid": "eeeeeeee-0000-0000-0000-000000000003",
                    "legacyKey": "alert-dialog-maximum-width"
                }),
            },
        ]);

        // Desktop entry wins even though mobile was inserted first.
        let avatar = g
            .resolve_relationship_ref("avatar-size-100")
            .expect("inline dimension CTR must resolve");
        assert_eq!(avatar.raw["value"], "24px");

        let dialog = g
            .resolve_relationship_ref("alert-dialog-maximum-width")
            .expect("scale-less inline dimension CTR must resolve");
        assert_eq!(dialog.raw["value"], "480px");
    }

    #[test]
    fn resolve_relationship_ref_resolves_inline_opacity_ctrs() {
        // table-row-hover-opacity's real shape: an inline opacity value (no
        // $ref), as seen in packages/design-data/relationships/table.json.
        let g = TokenGraph::default().with_relationships(vec![RelationshipRecord {
            file: PathBuf::from("relationships/table.json"),
            index: 0,
            uuid: Some("dddddddd-0000-0000-0000-000000000001".to_string()),
            raw: json!({
                "scope": {"component": "table", "part": "row", "property": "hover-opacity"},
                "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/opacity.json",
                "value": "0.07",
                "uuid": "dddddddd-0000-0000-0000-000000000001",
                "legacyKey": "table-row-hover-opacity"
            }),
        }]);

        let rec = g
            .resolve_relationship_ref("table-row-hover-opacity")
            .expect("inline opacity CTR must resolve");
        assert_eq!(rec.raw["value"], "0.07");
    }

    #[test]
    fn resolve_relationship_ref_follows_ref_to_sibling_ctr_uuid() {
        // avatar-group-size-100's real shape: its $ref targets
        // avatar-size-100's scale-set setUuid, which only exists on that
        // sibling CTR — never in tokens/*.tokens.json.
        let g = TokenGraph::default().with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/avatar.json"),
                index: 0,
                uuid: Some("ffffffff-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"component": "avatar", "property": "size", "options": {"scale": "desktop", "scaleIndex": 100}},
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
                    "value": "24px",
                    "uuid": "ffffffff-0000-0000-0000-000000000001",
                    "setUuid": "ffffffff-0000-0000-0000-00000000000a",
                    "legacyKey": "avatar-size-100"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/avatar-group.json"),
                index: 0,
                uuid: Some("ffffffff-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"component": "avatar-group", "property": "size", "options": {"scaleIndex": 100}},
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
                    "$ref": "ffffffff-0000-0000-0000-00000000000a",
                    "uuid": "ffffffff-0000-0000-0000-000000000002",
                    "legacyKey": "avatar-group-size-100"
                }),
            },
        ]);

        let rec = g
            .resolve_relationship_ref("avatar-group-size-100")
            .expect("$ref to a sibling CTR's setUuid must resolve");
        assert_eq!(rec.raw["value"], "24px");
    }

    #[test]
    fn resolve_relationship_ref_follows_multi_hop_ctr_chain_to_token() {
        // drop-zone-title-font-size's real shape: a 3-hop chain of $refs
        // across CTRs before landing on a token's conceptId.
        let uuid = "11111111-0000-0000-0000-000000000099";
        let g = cascade_graph_from(json!([{
            "name": { "property": "font-size", "value": "l" },
            "$schema": "https://example.com/font-size.json",
            "value": "20px",
            "conceptId": uuid
        }]))
        .with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/body.json"),
                index: 0,
                uuid: Some("11111111-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "legacyKey": "body-size-s",
                    "$ref": uuid
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/illustrated-message.json"),
                index: 0,
                uuid: Some("11111111-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "legacyKey": "illustrated-message-medium-title-font-size",
                    "$ref": "11111111-0000-0000-0000-000000000001"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/drop-zone.json"),
                index: 0,
                uuid: Some("11111111-0000-0000-0000-000000000003".to_string()),
                raw: json!({
                    "legacyKey": "drop-zone-title-font-size",
                    "setUuid": "11111111-0000-0000-0000-000000000002",
                    "$ref": "11111111-0000-0000-0000-000000000002"
                }),
            },
        ]);

        let rec = g
            .resolve_relationship_ref("drop-zone-title-font-size")
            .expect("multi-hop CTR chain to a token must resolve");
        assert_eq!(rec.raw["value"], "20px");
    }

    #[test]
    fn resolve_relationship_ref_resolves_through_font_family_chain() {
        // code-cjk-font-family's real shape: its $ref targets
        // code-font-family, an inline font-family CTR in
        // INLINE_CTR_COMPARABLE_SCHEMAS. The chain must resolve to the
        // inline value, same as dimension/multiplier/opacity CTR chains.
        let g = TokenGraph::default().with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/code.json"),
                index: 0,
                uuid: Some("22222222-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "legacyKey": "code-font-family",
                    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/font-family.json",
                    "value": "Source Code Pro",
                    "uuid": "22222222-0000-0000-0000-000000000001"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/code.json"),
                index: 1,
                uuid: Some("22222222-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "legacyKey": "code-cjk-font-family",
                    "$ref": "22222222-0000-0000-0000-000000000001",
                    "uuid": "22222222-0000-0000-0000-000000000002"
                }),
            },
        ]);

        let rec = g
            .resolve_relationship_ref("code-cjk-font-family")
            .expect("font-family CTR chain must resolve");
        assert_eq!(rec.raw["value"], "Source Code Pro");
    }

    #[test]
    fn resolve_relationship_ref_terminates_on_cyclic_ctr_ref() {
        // Malformed data: two CTRs whose $refs point at each other's uuid,
        // forming a cycle. Must return None via the depth cap rather than
        // recursing forever / overflowing the stack.
        let g = TokenGraph::default().with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/cycle.json"),
                index: 0,
                uuid: Some("33333333-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "legacyKey": "cycle-a",
                    "$ref": "33333333-0000-0000-0000-000000000002",
                    "uuid": "33333333-0000-0000-0000-000000000001"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/cycle.json"),
                index: 1,
                uuid: Some("33333333-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "legacyKey": "cycle-b",
                    "$ref": "33333333-0000-0000-0000-000000000001",
                    "uuid": "33333333-0000-0000-0000-000000000002"
                }),
            },
        ]);

        assert!(g.resolve_relationship_ref("cycle-a").is_none());
    }

    #[test]
    fn resolve_relationship_ref_in_context_picks_matching_option_sibling() {
        // Real shape: `opacity-checkerboard-square-dark` has three sibling
        // CTR records sharing one legacyKey, distinguished only by
        // `scope.options.colorScheme` — light/wireframe `$ref` gray-200's
        // set, dark `$ref`s gray-800's set. Context-free
        // `resolve_relationship_ref` picks whichever comes first (light),
        // which is wrong for Dark. `resolve_relationship_ref_in_context`
        // must pick the sibling whose own colorScheme option matches ctx.
        let g = cascade_graph_from(json!([
            {
                "name": {"colorFamily": "gray", "scaleIndex": 200, "colorScheme": "dark"},
                "$schema": "https://example.com/color.json",
                "value": "#323232",
                "uuid": "u-gray-200-dark",
                "conceptId": "su-gray-200"
            },
            {
                "name": {"colorFamily": "gray", "scaleIndex": 800, "colorScheme": "dark"},
                "$schema": "https://example.com/color.json",
                "value": "#dbdbdb",
                "uuid": "u-gray-800-dark",
                "conceptId": "su-gray-800"
            },
        ]))
        .with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/opacity-checkerboard.json"),
                index: 0,
                uuid: Some("44444444-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "light"}},
                    "legacyKey": "opacity-checkerboard-square-dark",
                    "$ref": "su-gray-200"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/opacity-checkerboard.json"),
                index: 1,
                uuid: Some("44444444-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "opacity-checkerboard-square-dark",
                    "$ref": "su-gray-800"
                }),
            },
        ]);

        let ctx =
            std::collections::HashMap::from([("colorScheme".to_string(), "dark".to_string())]);
        let rec = g
            .resolve_relationship_ref_in_context("opacity-checkerboard-square-dark", &ctx)
            .expect("dark-context resolution must find gray-800's dark member");
        assert_eq!(rec.raw["value"], "#dbdbdb");
    }

    #[test]
    fn resolve_relationship_ref_in_context_reports_none_for_uncovered_mode() {
        // A CTR whose siblings only cover light/dark must NOT fall back to
        // an arbitrary sibling (e.g. light) when asked for a mode neither
        // one declares (e.g. wireframe) — that's a genuinely uncovered
        // mode, not a 0-score tie-break default.
        let g = cascade_graph_from(json!([])).with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/uncovered.json"),
                index: 0,
                uuid: Some("55555555-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "light"}},
                    "legacyKey": "uncovered-mode-token",
                    "$ref": "su-light"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/uncovered.json"),
                index: 1,
                uuid: Some("55555555-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "uncovered-mode-token",
                    "$ref": "su-dark"
                }),
            },
        ]);

        let ctx =
            std::collections::HashMap::from([("colorScheme".to_string(), "wireframe".to_string())]);
        assert!(g
            .resolve_relationship_ref_in_context("uncovered-mode-token", &ctx)
            .is_none());
        assert!(g.has_relationship_record("uncovered-mode-token"));
        assert!(!g.has_relationship_record("some-other-key"));
    }

    #[test]
    fn resolve_relationship_ref_in_context_picks_matching_inline_value_sibling() {
        // Unlike `opacity-checkerboard-square-dark` above, some CTR siblings
        // carry no `$ref` at all — just an inline `value` (e.g.
        // `avatar-size-100`'s dimension) — distinguished by
        // `scope.options.colorScheme` instead of the `scale` axis
        // `reindex_relationship_tokens` special-cases via `ctrScaleValues`.
        // The context-blind `relationship_tokens` default only keeps one
        // "chosen" candidate (whichever `reindex_relationship_tokens` picked
        // first), so a naive fallback there would silently return the wrong
        // sibling's value for a non-default colorScheme.
        let g = cascade_graph_from(json!([])).with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/inline-value.json"),
                index: 0,
                uuid: Some("66666666-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "light"}},
                    "legacyKey": "inline-value-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 4
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/inline-value.json"),
                index: 1,
                uuid: Some("66666666-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "inline-value-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 8
                }),
            },
        ]);

        let ctx =
            std::collections::HashMap::from([("colorScheme".to_string(), "dark".to_string())]);
        let rec = g
            .resolve_relationship_ref_in_context("inline-value-token", &ctx)
            .expect("dark-context resolution must find the dark inline-value sibling");
        assert_eq!(rec.raw["value"], 8);
    }

    #[test]
    fn best_relationship_candidate_ties_break_on_lexicographically_smallest_uuid() {
        // Two siblings score equally (1) when the request ctx supplies both
        // a `colorScheme` and a `scale` key but each sibling only declares
        // one of those axes: neither conflicts, and both match exactly one
        // key. Without a deterministic tie-break, whichever loaded first
        // wins arbitrarily; `best_relationship_candidate` must instead pick
        // the same sibling every time (smallest uuid), matching
        // `resolve_concept_in_context`'s convention.
        let g = cascade_graph_from(json!([
            {
                "name": {"colorFamily": "gray", "scaleIndex": 200},
                "$schema": "https://example.com/color.json",
                "value": "#scale-branch",
                "uuid": "u-scale-branch",
                "conceptId": "su-scale-branch"
            },
            {
                "name": {"colorFamily": "gray", "scaleIndex": 800},
                "$schema": "https://example.com/color.json",
                "value": "#color-branch",
                "uuid": "u-color-branch",
                "conceptId": "su-color-branch"
            },
        ]))
        .with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/tie-break.json"),
                index: 0,
                uuid: Some("77777777-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"options": {"scale": "desktop"}},
                    "legacyKey": "tie-break-token",
                    "$ref": "su-scale-branch"
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/tie-break.json"),
                index: 1,
                uuid: Some("77777777-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "tie-break-token",
                    "$ref": "su-color-branch"
                }),
            },
        ]);

        let ctx = std::collections::HashMap::from([
            ("scale".to_string(), "desktop".to_string()),
            ("colorScheme".to_string(), "dark".to_string()),
        ]);
        let first = g
            .resolve_relationship_ref_in_context("tie-break-token", &ctx)
            .map(|r| r.raw["value"].clone());
        for _ in 0..10 {
            let again = g
                .resolve_relationship_ref_in_context("tie-break-token", &ctx)
                .map(|r| r.raw["value"].clone());
            assert_eq!(first, again, "repeated calls must pick the same sibling");
        }
        // Smaller uuid (…0001, the colorScheme sibling) wins the tie.
        assert_eq!(first, Some(json!("#color-branch")));
    }

    /// Spike helper (DNA-1953 follow-up / bead cn3v): resolves `legacy_key`
    /// across every mode of `axis` (other axes held at whatever `base_ctx`
    /// specifies) and reports whether the resolved value actually differs
    /// across those modes — i.e. whether this concept belongs in that axis's
    /// Figma "mode-group" collection under Nate Baldwin's model. Built only
    /// on the existing context-aware resolver; not part of the public API.
    fn concept_diverges_on_axis(
        g: &TokenGraph,
        legacy_key: &str,
        axis: &ModeSetRecord,
        base_ctx: &std::collections::HashMap<String, String>,
    ) -> bool {
        let resolved: Vec<Option<Value>> = axis
            .modes
            .iter()
            .map(|mode| {
                let mut ctx = base_ctx.clone();
                ctx.insert(axis.name.clone(), mode.clone());
                g.resolve_relationship_ref_in_context(legacy_key, &ctx)
                    .map(|r| r.raw["value"].clone())
            })
            .collect();
        resolved.windows(2).any(|w| w[0] != w[1])
    }

    #[test]
    fn ctr_resolution_handles_two_axis_cross_product() {
        // Spike for bead spectrum-design-data-cn3v (Nate Baldwin's mode-group
        // / modeless Figma model, Slack C0BUQU7JDA7 p1788988579332039):
        // proves the *existing* CTR resolver — no changes — already resolves
        // every point of a colorScheme x contrast cross-product correctly,
        // via best_relationship_candidate's "most matched ctx keys wins"
        // scoring over an N-key scope.options map.
        let g = cascade_graph_from(json!([])).with_relationships(vec![
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 0,
                uuid: Some("88888888-0000-0000-0000-000000000001".to_string()),
                raw: json!({
                    "scope": {"options": {}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 1
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 1,
                uuid: Some("88888888-0000-0000-0000-000000000002".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 2
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 2,
                uuid: Some("88888888-0000-0000-0000-000000000003".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "wireframe"}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 3
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 3,
                uuid: Some("88888888-0000-0000-0000-000000000004".to_string()),
                raw: json!({
                    "scope": {"options": {"contrast": "high"}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 4
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 4,
                uuid: Some("88888888-0000-0000-0000-000000000005".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark", "contrast": "high"}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 5
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/two-axis.json"),
                index: 5,
                uuid: Some("88888888-0000-0000-0000-000000000006".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "wireframe", "contrast": "high"}},
                    "legacyKey": "two-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 6
                }),
            },
            // Single-axis control: varies only by colorScheme, never mentions
            // contrast at all.
            RelationshipRecord {
                file: PathBuf::from("relationships/single-axis.json"),
                index: 0,
                uuid: Some("88888888-0000-0000-0000-000000000011".to_string()),
                raw: json!({
                    "scope": {"options": {}},
                    "legacyKey": "single-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 100
                }),
            },
            RelationshipRecord {
                file: PathBuf::from("relationships/single-axis.json"),
                index: 1,
                uuid: Some("88888888-0000-0000-0000-000000000012".to_string()),
                raw: json!({
                    "scope": {"options": {"colorScheme": "dark"}},
                    "legacyKey": "single-axis-token",
                    "$schema": "https://example.com/dimension.json",
                    "value": 200
                }),
            },
        ]);

        // 1. Cross-product resolution: every one of the six
        // {light,dark,wireframe} x {regular,high} points must resolve to its
        // own distinct expected value, via the resolver's existing
        // most-matched-key scoring — no new tie-break needed.
        let expected = [
            (("light", "regular"), 1),
            (("dark", "regular"), 2),
            (("wireframe", "regular"), 3),
            (("light", "high"), 4),
            (("dark", "high"), 5),
            (("wireframe", "high"), 6),
        ];
        for ((color_scheme, contrast), want) in expected {
            let ctx = std::collections::HashMap::from([
                ("colorScheme".to_string(), color_scheme.to_string()),
                ("contrast".to_string(), contrast.to_string()),
            ]);
            let got = g
                .resolve_relationship_ref_in_context("two-axis-token", &ctx)
                .unwrap_or_else(|| {
                    panic!("no resolution for colorScheme={color_scheme} contrast={contrast}")
                });
            assert_eq!(
                got.raw["value"],
                json!(want),
                "colorScheme={color_scheme} contrast={contrast}"
            );
        }

        // 2. Divergence derivation: the primitive Nate's "mode-group
        // collection membership" needs is derivable from data the graph
        // already has — no new resolver logic beyond the helper above.
        let color_scheme_axis = ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".to_string(),
            modes: vec![
                "light".to_string(),
                "dark".to_string(),
                "wireframe".to_string(),
            ],
            default_mode: "light".to_string(),
        };
        let contrast_axis = ModeSetRecord {
            file: PathBuf::from("mode-sets/contrast.json"),
            name: "contrast".to_string(),
            modes: vec!["regular".to_string(), "high".to_string()],
            default_mode: "regular".to_string(),
        };

        // Two-axis token: diverges on both axes (holding the other at its
        // default mode) -> belongs in both mode-group collections.
        let base_contrast_default =
            std::collections::HashMap::from([("contrast".to_string(), "regular".to_string())]);
        assert!(concept_diverges_on_axis(
            &g,
            "two-axis-token",
            &color_scheme_axis,
            &base_contrast_default
        ));
        let base_color_scheme_default =
            std::collections::HashMap::from([("colorScheme".to_string(), "light".to_string())]);
        assert!(concept_diverges_on_axis(
            &g,
            "two-axis-token",
            &contrast_axis,
            &base_color_scheme_default
        ));

        // Single-axis control: diverges on colorScheme only -> belongs in
        // just the colorScheme mode-group collection, matching Nate's "no
        // reason to have light/dark options that resolve to the same value"
        // rule for the axis it doesn't vary on.
        assert!(concept_diverges_on_axis(
            &g,
            "single-axis-token",
            &color_scheme_axis,
            &base_contrast_default
        ));
        assert!(!concept_diverges_on_axis(
            &g,
            "single-axis-token",
            &contrast_axis,
            &base_color_scheme_default
        ));
    }

    #[test]
    fn diverges_on_axis_reports_mode_group_membership() {
        // AC: a light!=dark color token reports true on colorScheme, false
        // on scale; a scale-invariant token reports false on colorScheme.
        let color_scheme = ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".to_string(),
            modes: vec!["light".to_string(), "dark".to_string()],
            default_mode: "light".to_string(),
        };
        let scale = ModeSetRecord {
            file: PathBuf::from("mode-sets/scale.json"),
            name: "scale".to_string(),
            modes: vec!["medium".to_string(), "large".to_string()],
            default_mode: "medium".to_string(),
        };

        let g = cascade_graph_from(json!([]))
            .with_mode_sets(vec![color_scheme.clone(), scale.clone()])
            .with_relationships(vec![
                RelationshipRecord {
                    file: PathBuf::from("relationships/color-token.json"),
                    index: 0,
                    uuid: Some("99999999-0000-0000-0000-000000000001".to_string()),
                    raw: json!({
                        "scope": {"options": {}},
                        "legacyKey": "color-token",
                        "$schema": "https://example.com/dimension.json",
                        "value": "light-value"
                    }),
                },
                RelationshipRecord {
                    file: PathBuf::from("relationships/color-token.json"),
                    index: 1,
                    uuid: Some("99999999-0000-0000-0000-000000000002".to_string()),
                    raw: json!({
                        "scope": {"options": {"colorScheme": "dark"}},
                        "legacyKey": "color-token",
                        "$schema": "https://example.com/dimension.json",
                        "value": "dark-value"
                    }),
                },
                // scale-invariant: no per-scale relationship sibling exists,
                // so both scale modes resolve to the same base record.
                RelationshipRecord {
                    file: PathBuf::from("relationships/scale-invariant-token.json"),
                    index: 0,
                    uuid: Some("99999999-0000-0000-0000-000000000003".to_string()),
                    raw: json!({
                        "scope": {"options": {}},
                        "legacyKey": "scale-invariant-token",
                        "$schema": "https://example.com/dimension.json",
                        "value": "same-everywhere"
                    }),
                },
            ]);

        assert!(
            g.diverges_on_axis("color-token", &color_scheme),
            "color-token differs light vs dark"
        );
        assert!(
            !g.diverges_on_axis("color-token", &scale),
            "color-token doesn't vary by scale"
        );
        assert!(
            !g.diverges_on_axis("scale-invariant-token", &color_scheme),
            "scale-invariant-token resolves the same in light and dark"
        );
    }

    #[test]
    fn diverges_on_axis_follows_alias_chain_to_leaf_value() {
        // Regression: a CTR's `$ref` can land on a mode-scoped alias record
        // (itself a `$ref`, no "value") rather than a leaf. Comparing
        // `raw["value"]` directly reads `null` for every mode, so a token
        // that actually diverges was reported as not diverging.
        let color_scheme = ModeSetRecord {
            file: PathBuf::from("mode-sets/color-scheme.json"),
            name: "colorScheme".to_string(),
            modes: vec!["light".to_string(), "dark".to_string()],
            default_mode: "light".to_string(),
        };

        let g = cascade_graph_from(json!([
            {
                "name": { "property": "palette", "variant": "light" },
                "$schema": "https://example.com/color.json",
                "value": "light-leaf-value",
                "uuid": "eeeeeeee-0000-0000-0000-000000000001"
            },
            {
                "name": { "property": "palette", "variant": "dark" },
                "$schema": "https://example.com/color.json",
                "value": "dark-leaf-value",
                "uuid": "eeeeeeee-0000-0000-0000-000000000002"
            },
            // Mode-scoped aliases sharing one conceptId: each is itself a
            // `$ref`, not a leaf value.
            {
                "name": { "property": "aliased-color", "colorScheme": "light" },
                "$schema": "https://example.com/alias.json",
                "$ref": "eeeeeeee-0000-0000-0000-000000000001",
                "uuid": "eeeeeeee-0000-0000-0000-000000000003",
                "conceptId": "su-aliased-color"
            },
            {
                "name": { "property": "aliased-color", "colorScheme": "dark" },
                "$schema": "https://example.com/alias.json",
                "$ref": "eeeeeeee-0000-0000-0000-000000000002",
                "uuid": "eeeeeeee-0000-0000-0000-000000000004",
                "conceptId": "su-aliased-color"
            },
        ]))
        .with_mode_sets(vec![color_scheme.clone()])
        .with_relationships(vec![RelationshipRecord {
            file: PathBuf::from("relationships/aliased-color-token.json"),
            index: 0,
            uuid: Some("99999999-0000-0000-0000-000000000010".to_string()),
            raw: json!({
                "scope": {"options": {}},
                "legacyKey": "aliased-color-token",
                "$ref": "su-aliased-color"
            }),
        }]);

        assert!(
            g.diverges_on_axis("aliased-color-token", &color_scheme),
            "light and dark resolve to different leaf values through the alias chain"
        );
    }

    #[test]
    fn legacy_name_index_resolves_cascade_token_by_name() {
        // Cascade tokens are keyed file:index. resolve_alias_key must still find
        // them when given their human-readable legacy name.
        let g = cascade_graph_from(json!([
            {
                "name": { "property": "color", "colorFamily": "blue", "scaleIndex": 100 },
                "$schema": "https://example.com/color.json",
                "value": "rgb(0,0,255)",
                "uuid": "bbbbbbbb-0000-0000-0000-000000000001"
            }
        ]));

        // "blue-100" is the serialized legacy name for this token.
        let rec = g
            .resolve_alias_key("blue-100")
            .expect("legacy name lookup must succeed");
        assert_eq!(rec.raw["value"], "rgb(0,0,255)");
    }

    #[test]
    fn dangling_uuid_ref_returns_self_without_panic() {
        // An alias whose $ref UUID has no matching token must break the chain
        // and return self (same behavior as today for dangling name refs).
        let g = cascade_graph_from(json!([
            {
                "name": { "property": "accent-background-color", "state": "default" },
                "$schema": "https://example.com/alias.json",
                "$ref": "00000000-dead-beef-0000-000000000000",
                "uuid": "cccccccc-0000-0000-0000-000000000001"
            }
        ]));

        let alias_key = g.tokens.keys().next().unwrap().clone();
        let rec = g.tokens.get(&alias_key).unwrap();
        // Must return self, not panic.
        let resolved = rec.resolve_leaf(&g);
        assert_eq!(
            resolved.name, rec.name,
            "dangling UUID ref must return self"
        );
    }

    #[test]
    fn cycle_guard_detects_mixed_uuid_and_name_chain() {
        // Craft a two-token cycle where A refs B by UUID and B refs A by legacy
        // slug, exercising the "key on resolved graph key" fix.
        let uuid_a = "dddddddd-0000-0000-0000-000000000001";
        let uuid_b = "dddddddd-0000-0000-0000-000000000002";

        // Use object-format for B so it's keyed by slug (enabling name ref from A).
        let tokens_dir = tempdir().unwrap();
        // Token A: cascade format, refs B by UUID.
        let cascade_path = tokens_dir.path().join("a.json");
        std::fs::write(
            &cascade_path,
            serde_json::to_string(&json!([
                {
                    "name": { "property": "accent-background-color", "state": "default" },
                    "$schema": "https://example.com/alias.json",
                    "$ref": uuid_b,
                    "uuid": uuid_a
                }
            ]))
            .unwrap(),
        )
        .unwrap();
        // Token B: object format (keyed by slug), refs A by legacy name.
        let obj_path = tokens_dir.path().join("b.json");
        std::fs::write(
            &obj_path,
            serde_json::to_string(&json!({
                "accent-color-800": {
                    "$schema": "https://example.com/alias.json",
                    "$ref": "accent-background-color-default",
                    "uuid": uuid_b
                }
            }))
            .unwrap(),
        )
        .unwrap();

        let g = TokenGraph::from_json_dir(tokens_dir.path()).unwrap();

        // Resolving from either token must terminate (not loop forever).
        let rec_a = g.resolve_alias_key(uuid_a).unwrap();
        let result_a = rec_a.resolve_leaf(&g);
        // Result is one of the two tokens; the important thing is it terminates.
        assert!(
            result_a.uuid.as_deref() == Some(uuid_a) || result_a.uuid.as_deref() == Some(uuid_b),
            "cycle must terminate, got {:?}",
            result_a.uuid
        );
    }

    #[test]
    fn icon_picks_the_nearest_scale_and_ignores_scale_for_single_drawings() {
        let set = |set: &str, icons: Value| {
            TokenGraph::icon_set_from_str(
                &json!({ "set": set, "icons": icons }).to_string(),
                PathBuf::from(format!("icons/{set}.json")),
            )
            .unwrap()
            .unwrap()
        };
        let g = TokenGraph::default().with_icons(vec![
            set(
                "ui",
                json!({ "chevron": { "sizes": {
                    "50": { "viewBox": "0 0 8 8", "paths": [{ "d": "a" }] },
                    "100": { "viewBox": "0 0 10 10", "paths": [{ "d": "b" }] },
                    "200": { "viewBox": "0 0 12 12", "paths": [{ "d": "c" }] }
                } } }),
            ),
            set(
                "workflow",
                json!({ "add": { "viewBox": "0 0 20 20", "paths": [{ "d": "w" }] } }),
            ),
        ]);
        let d = |set, name, scale| {
            g.icon(set, name, scale)
                .map(|v| v["paths"][0]["d"].as_str().unwrap().to_string())
        };
        assert_eq!(d("ui", "chevron", 100).as_deref(), Some("b"));
        assert_eq!(
            d("ui", "chevron", 75).as_deref(),
            Some("b"),
            "tie takes the larger"
        );
        assert_eq!(d("ui", "chevron", 60).as_deref(), Some("a"));
        assert_eq!(d("ui", "chevron", 0).as_deref(), Some("a"));
        assert_eq!(d("ui", "chevron", 1000).as_deref(), Some("c"));
        assert_eq!(d("workflow", "add", 100).as_deref(), Some("w"));
        assert_eq!(d("workflow", "add", 5).as_deref(), Some("w"));
        assert!(g.icon("ui", "missing", 100).is_none());
        assert!(g.icon("other", "chevron", 100).is_none());
    }

    #[test]
    fn the_icons_catalog_loads_both_sets() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/design-data/icons");
        let g = TokenGraph::default().with_icons(TokenGraph::load_spec_icons(&dir).unwrap());
        let mut sets: Vec<_> = g.icons.iter().map(|s| s.set.as_str()).collect();
        sets.sort();
        assert_eq!(sets, ["ui", "workflow"]);
        let chevron = g.icon("ui", "chevron", 100).unwrap();
        assert_eq!(chevron["source"], "S2_ChevronSize100.svg");
        assert_eq!(
            g.icon("ui", "chevron", 1000).unwrap()["source"],
            "S2_ChevronSize400.svg"
        );
        assert!(g.icon("workflow", "add", 100).is_some());
    }

    mod non_embedded {
        use super::*;

        fn icon_graph() -> crate::graph::TokenGraph {
            let mut g = crate::graph::TokenGraph::from_pairs(vec![(
                "t".into(),
                std::path::PathBuf::from("t.json"),
                serde_json::json!({
                    "name": {"icon": "zz-ic", "property": "size-100"},
                    "value": "1px",
                    "uuid": "11111111-1111-4111-8111-111111111111"
                }),
            )]);
            g.set_registry(crate::registry::test_registry_with(
                "icon-terms",
                serde_json::json!({"id": "zz-ic", "tokenName": "zz-icon-long"}),
            ));
            g
        }

        #[test]
        fn legacy_name_lookups_read_the_graph_registry() {
            let g = icon_graph();
            assert!(g.resolve_alias_key("zz-icon-long-size-100").is_some());
            assert!(g.resolve_alias_key("zz-ic-size-100").is_none());
            let manifest = json!({"includeNames": {"tokens": ["zz-icon-long-size-100"]}});
            let mut kept = g.clone();
            kept.apply_platform_manifest(&manifest).unwrap();
            assert_eq!(
                kept.tokens.len(),
                1,
                "includeNames matches the handle's legacy key"
            );
            let mut embedded = g.clone();
            embedded.set_registry(crate::registry::RegistryData::embedded_arc().clone());
            assert!(embedded.apply_platform_manifest(&manifest).is_err());
        }
    }
}
