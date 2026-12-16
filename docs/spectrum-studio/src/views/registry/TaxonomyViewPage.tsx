// Copyright 2026 Adobe. All rights reserved.
// The Registry's Token terms page in View mode. Follow the `view-mode-pages` skill
// (docs/spectrum-studio/.agents/skills/view-mode-pages/SKILL.md).
import { useMemo, useState } from "react";
import { useAtom } from "jotai";
import {
  ActionButton,
  Checkbox,
  CheckboxGroup,
  DialogTrigger,
  Popover,
  SearchField,
  Tag,
  TagGroup,
  Text,
} from "@react-spectrum/s2";
import {
  Cell,
  Column,
  Row,
  TableBody,
  TableHeader,
  TableView,
} from "@react-spectrum/s2/TableView";
import Filter from "@react-spectrum/s2/icons/Filter";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { Dialog } from "react-aria-components";
import { DeprecatedBadge } from "../../components/DeprecatedBadge";
import { popoverDialogStyles } from "../../components/popoverLayout";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { isDeprecated } from "../../features/edit-session/lifecycle";
import {
  TAXONOMY_TOKEN_TYPES,
  TAXONOMY_TOKEN_TYPE_LABELS,
  type TaxonomyCategory,
  type TaxonomyDocument,
  type TaxonomyTerm,
} from "../../features/taxonomy/model";
import { registryNamingExample } from "../../features/taxonomy/namingExample";
import {
  EMPTY_REGISTRY_VIEW_FILTERS,
  REGISTRY_TERM_STATUSES,
  REGISTRY_TERM_STATUS_LABELS,
  registryViewCategories,
  registryViewOptionCounts,
  termsHaveDescriptions,
  type RegistryViewFilterGroup,
  type RegistryViewFilters,
} from "../../features/taxonomy/registryFilters";
import type { RegistryReferenceIndex } from "../../features/taxonomy/registryReferences";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { TOKEN_TIERS } from "../../features/tokens/tier";
import { TIER_LABELS } from "../../panels/registry/RegistryFilters";
import {
  registryViewFiltersAtom,
  registryViewSearchAtom,
} from "../../state/view/registryFilters";
import { ViewModePage, type ViewModeSection } from "../view-mode/ViewModePage";
import { DetailsLink, Term } from "../view-mode/parts";
import "./TaxonomyViewPage.css";

const OPTIONS = {
  types: TAXONOMY_TOKEN_TYPES,
  tiers: TOKEN_TIERS,
  status: REGISTRY_TERM_STATUSES,
} as const;
const LABELS: { [Group in RegistryViewFilterGroup]: Record<string, string> } = {
  types: TAXONOMY_TOKEN_TYPE_LABELS,
  tiers: TIER_LABELS,
  status: REGISTRY_TERM_STATUS_LABELS,
};
const GROUP_LABELS: Record<RegistryViewFilterGroup, string> = {
  types: "Token type",
  tiers: "Tier",
  status: "Status",
};
const GROUPS = ["types", "tiers", "status"] as const;

const filterDialogStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
  padding: 16,
});
const mutedStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const searchStyles = style({ width: 320, maxWidth: "full" });

const categoryAnchor = (category: TaxonomyCategory) =>
  `category-${category.id}`;
const plural = (count: number, noun: string) =>
  `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

function categoryFacts(category: TaxonomyCategory) {
  const types = TAXONOMY_TOKEN_TYPES.filter((type) =>
    category.scopes.includes(type),
  ).map((type) => TAXONOMY_TOKEN_TYPE_LABELS[type]);
  const tiers = category.allowedTokenTiers ?? TOKEN_TIERS;
  return [
    `Token types: ${types.length ? types.join(", ") : "None"}`,
    `Tiers: ${
      tiers.length === TOKEN_TIERS.length
        ? "All"
        : tiers.map((tier) => TIER_LABELS[tier]).join(", ") || "None"
    }`,
  ].join(" · ");
}

function FilterMenu({
  filters,
  counts,
  onChange,
}: {
  filters: RegistryViewFilters;
  counts: ReturnType<typeof registryViewOptionCounts>;
  onChange: (filters: RegistryViewFilters) => void;
}) {
  const active = GROUPS.reduce(
    (total, group) => total + filters[group].length,
    0,
  );
  return (
    <DialogTrigger>
      <ActionButton aria-label={active ? `Filter, ${active} on` : "Filter"}>
        <Filter />
        <Text>{active ? `Filter (${active})` : "Filter"}</Text>
      </ActionButton>
      <Popover size="S" padding="none">
        <Dialog
          aria-label="Filter terms"
          className={`${popoverDialogStyles} ${filterDialogStyles}`}
        >
          {GROUPS.map((group) => (
            <CheckboxGroup
              key={group}
              label={GROUP_LABELS[group]}
              value={[...filters[group]]}
              onChange={(value) =>
                onChange({
                  ...filters,
                  [group]: OPTIONS[group].filter((option) =>
                    value.includes(option),
                  ),
                })
              }
            >
              {OPTIONS[group].map((option) => (
                <Checkbox key={option} value={option}>
                  {`${LABELS[group][option]} (${(
                    counts[group] as Record<string, number>
                  )[option].toLocaleString()})`}
                </Checkbox>
              ))}
            </CheckboxGroup>
          ))}
          <ActionButton
            isDisabled={!active}
            onPress={() => onChange(EMPTY_REGISTRY_VIEW_FILTERS)}
          >
            Clear filters
          </ActionButton>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

function TermTable({
  category,
  terms,
  document,
  references,
  onOpen,
}: {
  category: TaxonomyCategory;
  terms: TaxonomyTerm[];
  document: TaxonomyDocument;
  references: RegistryReferenceIndex | null;
  onOpen: (termId: string) => void;
}) {
  const columns = [
    { id: "term", name: "Term" },
    ...(termsHaveDescriptions(terms)
      ? [{ id: "description", name: "Description" }]
      : []),
    { id: "usedBy", name: "Used by", width: 120 },
  ];
  const cell = (column: string, term: TaxonomyTerm) => {
    if (column === "term") {
      const replacement =
        term.lifecycle?.replacedBy &&
        document.terms.find((item) => item.id === term.lifecycle?.replacedBy);
      return (
        <span className="taxonomyViewTerm">
          <Term name={String(term.value)} />
          <DeprecatedBadge lifecycle={term.lifecycle} />
          {replacement && (
            <span className={mutedStyles}>
              Use <Term name={String(replacement.value)} /> instead
            </span>
          )}
        </span>
      );
    }
    if (column === "description") return term.description;
    const uses = references
      ? (references.terms.get(term.id)?.length ?? 0)
      : undefined;
    return uses === undefined ? (
      "Unavailable"
    ) : (
      <DetailsLink
        label={`${termLabel(term.value)}, used by ${plural(uses, "item")}`}
        onPress={() => onOpen(term.id)}
      >
        {uses.toLocaleString()}
      </DetailsLink>
    );
  };
  return (
    <TableView
      aria-label={`${category.name} terms`}
      isQuiet
      overflowMode="wrap"
      selectionMode="none"
      onAction={(key) => onOpen(String(key))}
    >
      <TableHeader columns={columns}>
        {(column) => (
          <Column
            id={column.id}
            isRowHeader={column.id === "term"}
            width={"width" in column ? column.width : undefined}
          >
            {column.name}
          </Column>
        )}
      </TableHeader>
      <TableBody items={terms}>
        {(term) => (
          <Row id={term.id} textValue={termLabel(term.value)} columns={columns}>
            {(column) => <Cell>{cell(column.id, term)}</Cell>}
          </Row>
        )}
      </TableBody>
    </TableView>
  );
}

/** Token terms as a doc page: the naming order, then each category's terms. */
export function TaxonomyViewPage({
  document,
  references,
  onOpenTerm,
}: {
  document: TaxonomyDocument;
  references: RegistryReferenceIndex | null;
  onOpenTerm: (categoryId: string, termId: string) => void;
}) {
  const [filters, setFilters] = useAtom(registryViewFiltersAtom);
  const [search, setSearch] = useAtom(registryViewSearchAtom);
  const [currentId, setCurrentId] = useState<string>();
  const entries = useMemo(
    () => registryViewCategories(document, filters, search),
    [document, filters, search],
  );
  const counts = useMemo(
    () => registryViewOptionCounts(document, filters, search),
    [document, filters, search],
  );
  const example = useMemo(() => registryNamingExample(document), [document]);
  const naming = document.order.flatMap((id) => {
    const category = document.categories.find((item) => item.id === id);
    return category?.includeInProjections && !isDeprecated(category)
      ? [category]
      : [];
  });
  const shown = entries.reduce((total, entry) => total + entry.terms.length, 0);
  const chips = GROUPS.flatMap((group) =>
    filters[group].map((option) => ({
      id: `${group}:${option}`,
      label: `${GROUP_LABELS[group]}: ${LABELS[group][option]}`,
    })),
  );
  const current = entries.find(
    (entry) => categoryAnchor(entry.category) === currentId,
  )?.category;
  const sections: ViewModeSection[] = [
    {
      id: "naming",
      title: "How token names are built",
      content: (
        <>
          <p className={mutedStyles}>
            A token name uses one term from each category, in this order.
            Categories a token doesn't use are left out.
          </p>
          <ol className="taxonomyNamingOrder" aria-label="Naming order">
            {naming.map((category) => (
              <li key={category.id}>{category.name}</li>
            ))}
          </ol>
          {example && (
            <div className="taxonomyNamingExample">
              <span className={mutedStyles}>Example</span>
              <TokenNameTag name={example.name} />
              <ol aria-label="Example segments">
                {example.segments.map((segment) => (
                  <li key={segment.categoryId}>
                    <code>{segment.values.join(" ")}</code>
                    <span className={mutedStyles}>{segment.categoryName}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      ),
    },
    {
      id: "terms",
      title: "Terms by category",
      content: (
        <div
          className="taxonomyViewToolbar"
          data-component="TaxonomyViewToolbar"
        >
          <div className="taxonomyViewToolbarRow">
            <SearchField
              aria-label="Find a term"
              placeholder="Find a term"
              value={search}
              onChange={setSearch}
              styles={searchStyles}
            />
            <FilterMenu
              filters={filters}
              counts={counts}
              onChange={setFilters}
            />
            <span className={mutedStyles} aria-live="polite">
              {shown === document.terms.length
                ? plural(shown, "term")
                : `${shown.toLocaleString()} of ${plural(document.terms.length, "term")}`}
            </span>
            {current && (
              <span className={`${mutedStyles} taxonomyViewCurrent`}>
                {current.name}
              </span>
            )}
          </div>
          {chips.length > 0 && (
            <TagGroup
              aria-label="Active filters"
              size="S"
              items={chips}
              onRemove={(keys) => {
                const removed = new Set([...keys].map(String));
                setFilters(
                  Object.fromEntries(
                    GROUPS.map((group) => [
                      group,
                      filters[group].filter(
                        (option) => !removed.has(`${group}:${option}`),
                      ),
                    ]),
                  ) as unknown as RegistryViewFilters,
                );
              }}
              groupActionLabel="Clear all"
              onGroupAction={() => setFilters(EMPTY_REGISTRY_VIEW_FILTERS)}
            >
              {(chip) => <Tag id={chip.id}>{chip.label}</Tag>}
            </TagGroup>
          )}
          {!entries.length && (
            <p className={mutedStyles} data-component="TaxonomyViewEmpty">
              No terms match. Change the search or filters.
            </p>
          )}
        </div>
      ),
      subsections: entries.map(({ category, terms }) => ({
        id: categoryAnchor(category),
        title: category.name,
        content: (
          <div className="taxonomyViewCategory">
            {category.description.trim() && <p>{category.description}</p>}
            <p className={mutedStyles}>{categoryFacts(category)}</p>
            {terms.length ? (
              <TermTable
                category={category}
                terms={terms}
                document={document}
                references={references}
                onOpen={(termId) => onOpenTerm(category.id, termId)}
              />
            ) : (
              <p className={mutedStyles}>No terms yet.</p>
            )}
          </div>
        ),
      })),
    },
  ];
  return (
    <ViewModePage
      id="registry-terms"
      embedded
      sections={sections}
      onCurrentChange={setCurrentId}
    />
  );
}
