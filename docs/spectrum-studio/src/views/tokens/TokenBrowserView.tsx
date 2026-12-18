// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ActionBar, ActionButton, Badge, Button, Card, CardPreview, CardView, Content, Picker, PickerItem, SearchField, Text, ToggleButton, ToggleButtonGroup, Tooltip, TooltipTrigger } from "@react-spectrum/s2";
import { Cell, Collection, Column, Row, TableBody, TableHeader, TableView } from "@react-spectrum/s2/TableView";
import { Checkbox } from "@react-spectrum/s2/Checkbox";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import Edit from "@react-spectrum/s2/icons/Edit";
import OpenIn from "@react-spectrum/s2/icons/OpenIn";
import Search from "@react-spectrum/s2/icons/Search";
import ViewGrid from "@react-spectrum/s2/icons/ViewGrid";
import ViewList from "@react-spectrum/s2/icons/ViewList";
import SocialNetwork from "@react-spectrum/s2/icons/SocialNetwork";
import AlertTriangle from "@react-spectrum/s2/icons/AlertTriangle";
import { Focusable } from "react-aria-components";
import type { Key, TableProps } from "react-aria-components";
import { tokenPanelRegistry, type TokenPanelId } from "../../features/tokens/view/tokenPanelRegistry";
import { filterBrowserTokens, groupBrowserCards, tokenValueText, type BrowserToken } from "../../features/tokens/browserModel";
import { useTokenReleaseStatus, type TokenReleaseMode } from "../../features/tokens/useTokenReleaseStatus";
import { releaseStatusLabels, type TokenReleaseStatus } from "../../features/tokens/releaseStatus";
import "./TokenBrowserView.css";
import { ValuePreview } from "../../components/value-preview/ValuePreview";
import { TokenTypeFilters } from "../../components/tokens/TokenTypeFilters";
import { TokenTierFilterPicker } from "../../components/tokens/TokenTierFilterPicker";
import type { TokenTierFilter } from "../../features/tokens/tier";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { PaneResizer } from "../../components/PaneResizer";
import { usePaneResize } from "../../components/usePaneResize";
import { sourceValuePreview } from "../../features/tokens/valuePreview";
import { taxonomyTokenTree } from "../../features/taxonomy/tree";
import {
  compactTokenTableTree, isSelectableBrowserToken, resolveTokenTableSelection, selectedTokenTableRows,
  tokenSelectionState, tokenTableRowPath, tokenTableSelectionIndex, toggleTokenSelection, type TokenTablePresentationRow,
} from "../../features/tokens/view/tokenTablePresentation";
import { filterAllModeTokenTableRows } from "../../features/tokens/view/allModeTokenTable";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { overrideContrastMessage } from "../../features/tokens/colorOutput";

const summaryTextStyles = style({ color: "neutral-subdued" });

export type TokenPresentation = "list" | "grid" | "graph";
const presentations = new Set<string>(["list", "grid", "graph"]);

export interface TokenBrowserViewProps {
  modeView?: "selected" | "all";
  onModeViewChange?: (view: "selected" | "all") => void;
  modeRows?: TokenTablePresentationRow[];
  catalogError?: string;
  headerControls?: ReactNode;
  tokens: BrowserToken[];
  isEditing: boolean;
  query: string;
  type: TokenPanelId | "all";
  tier?: TokenTierFilter;
  view: TokenPresentation;
  selectedIds: Set<string>;
  /** Token shown in the graph view; the list highlights its row. */
  graphTokenId?: string;
  onGraphTokenChange?: (id: string) => void;
  /** Right-hand pane shown beside the name-only list in the graph view. */
  graphPane?: ReactNode;
  onQueryChange: (query: string) => void;
  onTypeChange: (type: TokenPanelId | "all") => void;
  onTierChange?: (tier: TokenTierFilter) => void;
  onViewChange: (view: TokenPresentation) => void;
  onSelectionChange: (ids: Set<string>) => void;
  onOpen: (id: string) => void;
  onBulkEdit: () => void;
  onAddToken?: () => void;
  generationError?: string;
}

const emptySelection = new Set<string>();

/** Position of a row among the rows a tree table shows, counting only expanded groups. */
function visibleRowIndex(rows: readonly TokenTablePresentationRow[], id: string, isExpanded: (row: TokenTablePresentationRow) => boolean) {
  let index = 0;
  const visit = (items: readonly TokenTablePresentationRow[]): boolean => {
    for (const row of items) {
      if (row.id === id) return true;
      index++;
      if (row.children.length && isExpanded(row) && visit(row.children)) return true;
    }
    return false;
  };
  return visit(rows) ? index : -1;
}

/** The table renders only nearby rows, so estimate the offset when the row is not in the page yet. */
function scrollTokenRowIntoView(root: HTMLElement | null, tokenId: string, index: number) {
  if (!root) return;
  const selector = `[role="row"][data-token-id="${CSS.escape(tokenId)}"]`;
  const row = root.querySelector<HTMLElement>(selector);
  if (row) {
    row.scrollIntoView({ block: "nearest" });
    return;
  }
  const sample = root.querySelector<HTMLElement>('[role="rowgroup"] [role="row"]');
  let scroller = sample?.parentElement ?? null;
  while (scroller && scroller !== root && scroller.scrollHeight <= scroller.clientHeight + 1) scroller = scroller.parentElement;
  if (!sample || !scroller || index < 0) return;
  scroller.scrollTop = Math.max(0, index * sample.offsetHeight - scroller.clientHeight / 2);
  requestAnimationFrame(() => root.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: "nearest" }));
}

// S2 forwards this React Aria option but omits it from TableViewProps.
// Toggle selection avoids selecting a row merely by focusing a checkbox.
const tokenTableSelectionProps = { selectionBehavior: "toggle" } satisfies Pick<TableProps, "selectionBehavior">;

// Graph view keeps one highlighted row; selecting another replaces it.
const graphTableSelectionProps = { selectionBehavior: "replace" } satisfies Pick<TableProps, "selectionBehavior">;

export function TokenStatusBadge({ token, modeKey, modes, status }: {
  token?: BrowserToken; modeKey?: string; modes?: readonly TokenReleaseMode[]; status?: TokenReleaseStatus;
}) {
  const derived = useTokenReleaseStatus(token, modeKey, modes, { includeRequiredModes: !!modes });
  const result = status ?? derived;
  return <span data-token-release title={result.issues.join(" ")} className={style({ display: "flex", flexWrap: "wrap", gap: 4 })}>
    {releaseStatusLabels(result).map((label) => <Badge key={label} styles={style({ width: "fit" })}
      variant={label === "Released" ? "positive" : label === "Deprecated" || label === "Different" ? "notice" : "neutral"}
      fillStyle="subtle">{label}</Badge>)}
  </span>;
}

/** Graph view's token list: the minimum leaves the table about 240px wide. */
const GRAPH_LIST_MIN_WIDTH = 280;
const GRAPH_LIST_DEFAULT_WIDTH = 360;
const GRAPH_PANE_MIN_WIDTH = 320;

export function TokenBrowserView(props: TokenBrowserViewProps) {
  const allModeView = props.modeView === "all";
  const graphView = props.view === "graph" && !allModeView;
  const selectedIds = allModeView || graphView ? emptySelection : props.selectedIds;
  const editing = props.isEditing && !allModeView && !graphView;
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [listWidth, setListWidth] = useState(GRAPH_LIST_DEFAULT_WIDTH);
  const listResize = usePaneResize({
    paneRef: listRef,
    width: listWidth,
    onWidthChange: setListWidth,
    minWidth: GRAPH_LIST_MIN_WIDTH,
    minRemaining: GRAPH_PANE_MIN_WIDTH,
    defaultWidth: GRAPH_LIST_DEFAULT_WIDTH,
  });
  const incoming = useMemo(() => ({
    tokens: props.tokens, query: props.query, type: props.type, tier: props.tier ?? "all", view: allModeView ? "list" : props.view,
    isEditing: editing, allModes: allModeView, modeRows: props.modeRows,
    onSelectionChange: props.onSelectionChange, onOpen: props.onOpen,
  }), [props.tokens, props.query, props.type, props.tier, props.view, editing, allModeView, props.modeRows,
    props.onSelectionChange, props.onOpen]);
  const presentation = useDeferredValue(incoming);
  const pending = incoming !== presentation;
  const { tokens, query, type, tier, view, isEditing, onSelectionChange, onOpen, allModes, modeRows } = presentation;
  const graph = view === "graph";
  const modeTree = useMemo(() => allModes ? filterAllModeTokenTableRows(modeRows ?? [], type, query, tier) : [], [allModes, modeRows, type, query, tier]);
  const filtered = useMemo(() => allModes ? modeTree.flatMap((row) => row.token ? [row.token] : []) : filterBrowserTokens(tokens, type, query, tier), [allModes, modeTree, tokens, type, query, tier]);
  const previews = useMemo(() => new Map(
    allModes
      ? modeTree.flatMap((row) => row.children.flatMap((child) => child.token ? [[child.id, sourceValuePreview(child.token)] as const] : []))
      : tokens.map((token) => [token.id, sourceValuePreview(token)] as const),
  ), [allModes, modeTree, tokens]);
  const tree = useMemo(() => allModes ? modeTree : compactTokenTableTree(taxonomyTokenTree(filtered)), [allModes, modeTree, filtered]);
  const selection = useMemo(() => tokenTableSelectionIndex(tree), [tree]);
  const selectedRows = useMemo(() => selectedTokenTableRows(selection, selectedIds), [selection, selectedIds]);
  const rootIds = useMemo(() => new Set(tree.map((item) => item.id)), [tree]);
  const groups = selection.parents;
  const allSelection = useMemo(() => tokenSelectionState(selection.eligibleIds, selectedIds), [selection, selectedIds]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expandedModes, setExpandedModes] = useState<Set<Key>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusedRow = useRef<{ element: HTMLElement; tokenId: string | null } | null>(null);
  const [width, setWidth] = useState(800);
  // Inert rows cannot receive dialog focus restoration until the collection is ready.
  useLayoutEffect(() => {
    if (pending || !focusedRow.current) return;
    const { element, tokenId } = focusedRow.current;
    if (element.isConnected && document.activeElement === document.body
      && (element.closest("[data-token-id]")?.getAttribute("data-token-id") ?? null) === tokenId) {
      element.focus({ preventScroll: true });
    }
  }, [pending]);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const select = useCallback((keys: "all" | Set<Key>) => {
    onSelectionChange(resolveTokenTableSelection(keys === "all" ? keys : new Set([...keys].map(String)), selection, selectedIds));
  }, [onSelectionChange, selection, selectedIds]);

  const { graphTokenId, onGraphTokenChange } = props;
  const rowTokenIds = useMemo(() => {
    const ids = new Map<string, string>();
    const visit = (rows: TokenTablePresentationRow[]) => {
      for (const row of rows) {
        if (row.token) ids.set(row.id, row.token.id);
        visit(row.children);
      }
    };
    visit(tree);
    return ids;
  }, [tree]);
  const graphRowPath = useMemo(() => graph && graphTokenId ? tokenTableRowPath(tree, graphTokenId) : undefined, [graph, graphTokenId, tree]);
  const graphRowId = graphRowPath?.at(-1)?.id;
  const selectGraphRow = useCallback((keys: "all" | Set<Key>) => {
    const id = keys === "all" ? undefined : [...keys][0];
    const tokenId = id === undefined ? undefined : rowTokenIds.get(String(id));
    if (tokenId) onGraphTokenChange?.(tokenId);
  }, [onGraphTokenChange, rowTokenIds]);
  // Graph selection can come from a node, so open the groups above the row and bring it into view.
  // Only a new selection scrolls; later edits and searches leave the reader's position alone.
  const graphScroll = useRef({ graphRowPath, graphTokenId, query, tree, collapsed });
  graphScroll.current = { graphRowPath, graphTokenId, query, tree, collapsed };
  useEffect(() => {
    const { graphRowPath, graphTokenId, query, tree, collapsed } = graphScroll.current;
    if (!graphRowPath || !graphTokenId) return;
    const pathRows = new Set(graphRowPath.slice(0, -1));
    const groupPathIds = new Set([...pathRows].flatMap((row) => row.sourcePathIds));
    setCollapsed((current) => [...groupPathIds].some((id) => current.has(id))
      ? new Set([...current].filter((id) => !groupPathIds.has(id))) : current);
    const searching = !!query.trim();
    const index = visibleRowIndex(tree, graphRowPath.at(-1)!.id, (row) =>
      searching || pathRows.has(row) || !row.sourcePathIds.some((id) => collapsed.has(id)));
    const frame = requestAnimationFrame(() => scrollTokenRowIntoView(scrollRef.current, graphTokenId, index));
    return () => cancelAnimationFrame(frame);
  }, [graphRowId]);

  const renderRow = useCallback(function renderRow(item: TokenTablePresentationRow) {
    const token = item.token;
    const showValue = !allModes || item.modeContext !== undefined;
    const ids = selection.rows.get(item.id)!;
    const state = tokenSelectionState(ids, selectedIds);
    const description = [token?.description, ...(token?.projection?.issues ?? [])].filter(Boolean).join(" ");
    const referenceName = token?.referenceName ?? token?.alias?.targetName ??
      (token?.semantic && "$ref" in token.semantic.token ? token.semantic.target.name : undefined);
    return (
      <Row id={item.id} textValue={item.contextLabel} dependencies={[selectedIds, isEditing]}
        data-token-root={rootIds.has(item.id)} data-token-leaf={item.children.length === 0} data-token-name={token?.name} data-token-id={token?.id}>
        {isEditing && <Cell data-token-selection focusMode="child">
          {ids.size > 0 && <Checkbox slot={null} {...state} aria-label={`Select ${item.contextLabel}`}
            onChange={(checked) => onSelectionChange(toggleTokenSelection(selectedIds, ids, checked))} />}
        </Cell>}
        <Cell><span className="tokenName">{item.label}</span>{token?.semantic && <Badge variant="neutral" fillStyle="subtle">Semantic</Badge>}{token?.alias && <Badge variant="informative" fillStyle="subtle">Alias</Badge>}</Cell>
        {!graph && <>
        <Cell>{token && showValue && <ValuePreview preview={previews.get(allModes ? item.id : token.id)!} />}</Cell>
        <Cell>{token && showValue && <div className={style({ display: "flex", alignItems: "center", gap: 8 })}>
          <span className="tokenValue">{tokenValueText(token)}</span>
          {token.contrastWarning && <TooltipTrigger>
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- React Spectrum Focusable tooltip trigger */}
            <Focusable><span tabIndex={0} aria-label={overrideContrastMessage(token.contrastWarning)} className={style({ color: "negative", display: "flex" })}><AlertTriangle /></span></Focusable>
            <Tooltip>{overrideContrastMessage(token.contrastWarning)}</Tooltip>
          </TooltipTrigger>}
        </div>}</Cell>
        <Cell>{token && showValue && token.valueOverridden && <TooltipTrigger>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- React Spectrum Focusable tooltip trigger */}
          <Focusable><span tabIndex={0} className={style({ width: "fit" })}><Badge variant="notice" fillStyle="subtle" styles={style({ width: "fit" })}>Override</Badge></span></Focusable>
          <Tooltip>This value is an override to the original generated value</Tooltip>
        </TooltipTrigger>}</Cell>
        <Cell>{token && <TokenStatusBadge token={token} modeKey={item.modeContext}
          modes={allModes && !item.modeContext ? item.children.flatMap((child) =>
            child.token && child.modeContext !== undefined ? [{ token: child.token, modeKey: child.modeContext }] : []) : undefined} />}</Cell>
        <Cell>{showValue && referenceName && <TokenNameTag name={referenceName} />}</Cell>
        <Cell><span className="tokenDescription" title={description || undefined}>{description}</span></Cell>
        {!allModes && <Cell>{token && <div className="tokenRowActions">
          <TooltipTrigger><ActionButton preventFocusOnPress aria-label={`Open ${token.name}`} onPress={() => onOpen(token.id)}><OpenIn /></ActionButton><Tooltip>Open</Tooltip></TooltipTrigger>
          <TooltipTrigger><ActionButton aria-label={`See impact for ${token.name}`} isDisabled><Search /></ActionButton><Tooltip>See impact</Tooltip></TooltipTrigger>
        </div>}</Cell>}
        </>}
        {item.children.length > 0 && <Collection items={item.children} dependencies={[selectedIds, isEditing, graph]}>{renderRow}</Collection>}
      </Row>
    );
  }, [onOpen, onSelectionChange, selectedIds, selection, rootIds, isEditing, previews, allModes, graph]);

  const emptyMessage = query.trim() ? `No tokens match "${query.trim()}".`
    : type === "all" ? "No tokens available."
      : `No ${tokenPanelRegistry[type].label.toLowerCase()} tokens are available yet.`;

  const collection = useMemo(() => view === "list" || graph ? (
    <TableView {...(graph ? graphTableSelectionProps : tokenTableSelectionProps)} key={allModes ? "all-modes" : graph ? "graph" : isEditing ? "editing" : "readonly"} aria-label="Tokens" treeColumn="token-column:name" isQuiet overflowMode={graph ? "truncate" : "wrap"}
      selectionMode={graph ? "single" : isEditing ? "multiple" : "none"} selectionStyle="highlight" selectedKeys={graph ? graphRowId ? [graphRowId] : [] : selectedRows}
      onSelectionChange={graph ? selectGraphRow : select}
      disabledKeys={graph ? [...selection.rows.keys()].filter((id) => !rowTokenIds.has(id)) : [...selection.rows].filter(([, ids]) => ids.size === 0).map(([id]) => id)} disabledBehavior="selection"
      expandedKeys={allModes ? expandedModes : groups.filter((group) => query.trim() || !group.sourcePathIds.some((id) => collapsed.has(id))).map((group) => group.id)}
      onExpandedChange={(keys) => {
        if (allModes) {
          setExpandedModes(new Set(keys));
          return;
        }
        if (!query.trim()) setCollapsed((current) => {
          const next = new Set(current);
          for (const group of groups) for (const id of group.sourcePathIds) {
            if (keys.has(group.id)) next.delete(id);
            else next.add(id);
          }
          return next;
        });
      }}
      styles={style({ width: "full", height: "full" })} UNSAFE_className="tokenBrowserTable" UNSAFE_style={graph ? undefined : { minWidth: 1120 }}>
      <TableHeader>
        {isEditing && <Column id="token-column:selection" width={48} focusMode="child" data-token-selection>
          <Checkbox slot={null} {...allSelection} aria-label="Select all"
            onChange={(checked) => onSelectionChange(toggleTokenSelection(selectedIds, selection.eligibleIds, checked))} />
        </Column>}
        <Column id="token-column:name" isRowHeader width={graph ? undefined : 260}>Name</Column>
        {!graph && <>
        <Column id="token-column:preview" width={100}>Preview</Column>
        <Column id="token-column:value" width={160}>Value</Column>
        <Column id="token-column:override" width={110} aria-label="Override">{null}</Column>
        <Column id="token-column:status" width={300}>Release status</Column>
        <Column id="token-column:alias" width={160}>Alias</Column><Column id="token-column:description" minWidth={200}>Description</Column>{!allModes && <Column id="token-column:actions" width={100}>Actions</Column>}
        </>}
      </TableHeader>
      <TableBody items={tree} dependencies={[selectedIds, isEditing]} renderEmptyState={() => <div className="tokenEmpty" role="status">{emptyMessage}</div>}>{renderRow}</TableBody>
    </TableView>
  ) : filtered.length === 0 ? <div className="tokenEmpty" role="status">{emptyMessage}</div> : groupBrowserCards(filtered).map((group) => {
    const columns = Math.max(1, Math.floor((width + 16) / 216));
    const height = Math.ceil(group.tokens.length / columns) * 296 + 16;
    return <section className="tokenCardSection" key={group.id} aria-labelledby={`token-group-${group.id}`}>
      <h2 id={`token-group-${group.id}`}>{group.label}</h2>
      <CardView styles={style({ height: "fit" })} aria-label={`${group.label} tokens`} items={group.tokens} size="M" selectionMode={isEditing ? "multiple" : "none"} selectionStyle="checkbox"
        disabledKeys={group.tokens.filter((token) => !isSelectableBrowserToken(token)).map((token) => token.id)} disabledBehavior="selection"
        selectedKeys={new Set(group.tokens.filter((token) => selectedIds.has(token.id)).map((token) => token.id))}
        onSelectionChange={(keys) => {
          const groupIds = new Set(group.tokens.map((token) => token.id));
          const localIds = new Set(group.tokens.filter(isSelectableBrowserToken).map((token) => token.id));
          const next = new Set([...selectedIds].filter((id) => !groupIds.has(id)));
          for (const id of keys === "all" ? localIds : keys) if (localIds.has(String(id))) next.add(String(id));
          onSelectionChange(next);
        }} onAction={(id) => onOpen(String(id))} UNSAFE_style={{ height }}>
        {(token) => <Card id={token.id} textValue={token.name}>
          <CardPreview><ValuePreview preview={previews.get(token.id)!} large /></CardPreview>
          <Content><Text slot="title">{token.name}</Text><Text slot="description">{tokenValueText(token)}{token.alias ? ` - Alias of ${token.alias.targetName}` : token.semantic ? ` - Semantic ${"$ref" in token.semantic.token ? "alias" : "literal"}` : ""}</Text><TokenStatusBadge token={token} /></Content>
        </Card>}
      </CardView>
    </section>;
  }), [view, isEditing, selectedRows, select, selection, groups, query, collapsed, tree, renderRow,
    emptyMessage, filtered, width, previews, onSelectionChange, onOpen, selectedIds, allSelection, allModes, expandedModes,
    graph, graphRowId, selectGraphRow, rowTokenIds]);

  return (
    <div className="tokenBrowser"
      onFocusCapture={(event) => {
        const element = event.target;
        focusedRow.current = element instanceof HTMLElement && scrollRef.current?.contains(element)
          ? { element, tokenId: element.closest("[data-token-id]")?.getAttribute("data-token-id") ?? null } : null;
      }}>
      <div className="tokenBrowserHeader" >
        <h1 className={style({font: "heading-xl", margin: 0})}>Tokens</h1>
        {!allModeView && props.headerControls}
        {editing && props.onAddToken && <div className="tokenBrowserHeaderActions">
          <Button variant="accent" onPress={props.onAddToken}><Add /><Text>Add token</Text></Button>
        </div>}
      </div>
      <div className="tokenBrowserToolbar">
        <SearchField aria-label="Search tokens" placeholder="Search tokens..." value={props.query} onChange={props.onQueryChange} styles={style({ width: 400, maxWidth: "full" })} />
        <div className="tokenBrowserFilters">
          {props.onTierChange && <TokenTierFilterPicker value={props.tier ?? "all"} onChange={props.onTierChange} />}
          <TokenTypeFilters value={props.type} onChange={props.onTypeChange} />
          {props.onModeViewChange && <Picker label="Preview" labelPosition="side" value={props.modeView ?? "selected"} onChange={(key) => {
            if (key === "selected" || key === "all") props.onModeViewChange?.(key);
          }}>
            <PickerItem id="selected">Selected modes</PickerItem>
            <PickerItem id="all">All modes</PickerItem>
          </Picker>}
        </div>
        {!allModeView && <ToggleButtonGroup aria-label="Token presentation" selectionMode="single" disallowEmptySelection selectedKeys={[props.view]} onSelectionChange={(keys) => {
          const value = String([...keys][0]);
          if (presentations.has(value)) props.onViewChange(value as TokenPresentation);
        }}>
          <TooltipTrigger><ToggleButton id="list" aria-label="List view"><ViewList /></ToggleButton><Tooltip>List view</Tooltip></TooltipTrigger>
          <TooltipTrigger><ToggleButton id="grid" aria-label="Grid view"><ViewGrid /></ToggleButton><Tooltip>Grid view</Tooltip></TooltipTrigger>
          <TooltipTrigger><ToggleButton id="graph" aria-label="Graph view"><SocialNetwork /></ToggleButton><Tooltip>Graph view</Tooltip></TooltipTrigger>
        </ToggleButtonGroup>}
      </div>
      {!props.catalogError && <div className={`tokenBrowserSummary ${summaryTextStyles}`} role="status" aria-busy={pending || undefined}>{filtered.length} {filtered.length === 1 ? "token" : "tokens"}{selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ""}</div>}
      {props.generationError && <p role="alert">Structure generation needs repair: {props.generationError}</p>}
      <div className={`tokenCollectionWork${graphView ? " isGraphView" : ""}`}>
        <div ref={listRef} id={listId} className="tokenCollectionList"
          style={graphView ? { "--token-list-width": `${listResize.paneWidth}px` } as CSSProperties : undefined}>
          <DerivedContentBoundary state={props.catalogError ? "unavailable" : pending ? "pending" : "ready"} error={props.catalogError} label="Updating tokens">
            {!props.catalogError && <div ref={scrollRef} className={`tokenCollectionScroll ${selectedIds.size ? "hasTokenSelection" : ""}`} inert={pending || undefined}>
              {collection}
            </div>}
          </DerivedContentBoundary>
        </div>
        {graphView && !props.catalogError && <PaneResizer resize={listResize} paneId={listId} label="Resize token list" />}
        {graphView && !props.catalogError && props.graphPane}
      </div>
      {editing && selectedIds.size > 0 && <ActionBar selectedItemCount={selectedIds.size} onClearSelection={() => props.onSelectionChange(new Set())} scrollRef={scrollRef}>
        <ActionButton preventFocusOnPress isDisabled={props.tokens.some((token) => (token.semantic || token.alias) && selectedIds.has(token.id))} onPress={props.onBulkEdit}><Edit /><Text>Bulk edit</Text></ActionButton>
      </ActionBar>}
    </div>
  );
}
