// Copyright 2026 Adobe. All rights reserved.
// Searchable animated select menu adapted from Adobe-Prototype/spectrum-sdk's Select.tsx
// (sliding highlight, self-drawing checkmark, search height easing, grouped lists, rolling label).
import {
  type CSSProperties,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { scrollWithin } from "./scrollWithin";
import a from "./AnimatedSelect.module.css";

export interface AnimatedSelectOption {
  value: string;
  label: string;
  description?: string;
  group?: string;
  disabled?: boolean;
}

type SelectSide = "bottom" | "top";

interface AnimatedSelectProps {
  id?: string;
  options: readonly AnimatedSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  label: string;
  labelledBy?: string;
  side?: SelectSide;
  disabled?: boolean;
}

const MAX_LIST_HEIGHT_PX = 240;
const ROLL_FALLBACK_MS = 320;

function filterOptions(
  options: readonly AnimatedSelectOption[],
  query: string,
) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...options];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return options.filter((option) => {
    const haystack =
      `${option.label} ${option.description ?? ""} ${option.group ?? ""} ${option.value}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

function groupOptions(options: readonly AnimatedSelectOption[]) {
  const groups: { group: string | null; options: AnimatedSelectOption[] }[] =
    [];
  const byName = new Map<
    string,
    { group: string | null; options: AnimatedSelectOption[] }
  >();
  for (const option of options) {
    const groupName = option.group?.trim() || null;
    if (groupName === null) {
      const last = groups[groups.length - 1];
      if (last && last.group === null) last.options.push(option);
      else groups.push({ group: null, options: [option] });
      continue;
    }
    const existing = byName.get(groupName);
    if (existing) {
      existing.options.push(option);
    } else {
      const next = { group: groupName, options: [option] };
      byName.set(groupName, next);
      groups.push(next);
    }
  }
  return groups;
}

function findFirstEnabled(options: readonly AnimatedSelectOption[]) {
  for (let i = 0; i < options.length; i += 1) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

function findLastEnabled(options: readonly AnimatedSelectOption[]) {
  for (let i = options.length - 1; i >= 0; i -= 1) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

function getNextEnabled(
  options: readonly AnimatedSelectOption[],
  currentIndex: number,
  direction: 1 | -1,
) {
  const count = options.length;
  if (count === 0) return -1;
  if (currentIndex < 0 || currentIndex >= count) {
    return direction > 0 ? findFirstEnabled(options) : findLastEnabled(options);
  }
  for (let step = 1; step <= count; step += 1) {
    const idx = (currentIndex + direction * step + count) % count;
    if (!options[idx]?.disabled) return idx;
  }
  return -1;
}

function resolvePlacement(
  triggerRect: { top: number; bottom: number },
  viewportHeight: number,
  preferredSide: SelectSide,
  estimatedHeight: number,
): SelectSide {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0)
    return preferredSide;
  const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom);
  const spaceAbove = Math.max(0, triggerRect.top);
  const needed = Math.max(80, estimatedHeight);
  if (preferredSide === "bottom") {
    return spaceBelow < needed && spaceAbove > spaceBelow ? "top" : "bottom";
  }
  return spaceAbove < needed && spaceBelow > spaceAbove ? "bottom" : "top";
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function RollingLabel({ valueKey, text }: { valueKey: string; text: string }) {
  const [roll, setRoll] = useState<{
    key: string;
    current: string;
    previous: string | null;
    version: number;
  }>({
    key: valueKey,
    current: text,
    previous: null,
    version: 0,
  });

  if (roll.key !== valueKey) {
    const animate = !prefersReducedMotion();
    setRoll({
      key: valueKey,
      current: text,
      previous: animate ? roll.current : null,
      version: animate ? roll.version + 1 : roll.version,
    });
  } else if (roll.current !== text) {
    setRoll({ ...roll, current: text });
  }

  useEffect(() => {
    if (roll.previous === null) return;
    const activeVersion = roll.version;
    const timer = window.setTimeout(() => {
      setRoll((prev) =>
        prev.version === activeVersion && prev.previous !== null
          ? { ...prev, previous: null }
          : prev,
      );
    }, ROLL_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [roll.previous, roll.version]);

  return (
    <span className={a.stableLabel}>
      {roll.previous !== null ? (
        <span
          key={`exit-${roll.version}`}
          aria-hidden="true"
          className={`${a.labelText} ${a.labelExit}`}
          onAnimationEnd={() =>
            setRoll((prev) =>
              prev.version === roll.version && prev.previous !== null
                ? { ...prev, previous: null }
                : prev,
            )
          }
        >
          {roll.previous}
        </span>
      ) : null}
      <span
        key={roll.version > 0 ? `enter-${roll.version}` : "initial"}
        className={`${a.labelText} ${roll.version > 0 ? a.labelEnter : ""}`}
      >
        {roll.current}
      </span>
    </span>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 6.25L8 10.25L12 6.25"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10.5 10.5L13.75 13.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckmarkIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3.25 8.5L6.5 11.75L12.75 4.75"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AnimatedSelect({
  id,
  options,
  value,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  emptyText = "No matching options",
  label,
  labelledBy,
  side = "bottom",
  disabled = false,
}: AnimatedSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [resolvedSide, setResolvedSide] = useState<SelectSide>(side);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [listHeight, setListHeight] = useState<number | null>(null);
  const [highlight, setHighlight] = useState({
    top: 0,
    height: 0,
    visible: false,
    animated: false,
  });

  const baseId = useId();
  const triggerId = id ?? `${baseId}-trigger`;
  const listboxId = `${baseId}-listbox`;
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listContentRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef(new Map<string, HTMLDivElement>());
  const hasMeasuredHighlightRef = useRef(false);
  const prevQueryRef = useRef(query);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );
  const filteredOptions = useMemo(
    () => filterOptions(options, query),
    [options, query],
  );
  const groupedOptions = useMemo(
    () => groupOptions(filteredOptions),
    [filteredOptions],
  );
  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    filteredOptions.forEach((opt, idx) => map.set(opt.value, idx));
    return map;
  }, [filteredOptions]);

  const setOpenState = useCallback(
    (next: boolean, restoreFocus = false) => {
      if (disabled && next) return;
      setIsOpen(next);
      if (!next) {
        setQuery("");
        hasMeasuredHighlightRef.current = false;
        setListHeight(null);
        setHighlight((prev) => ({ ...prev, visible: false, animated: false }));
        if (restoreFocus) {
          triggerRef.current?.focus({ preventScroll: true });
        }
      }
    },
    [disabled],
  );

  const updatePlacement = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === "undefined") {
      setResolvedSide(side);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    setResolvedSide(
      resolvePlacement(rect, window.innerHeight, side, MAX_LIST_HEIGHT_PX + 48),
    );
  }, [side]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePlacement();
  }, [isOpen, updatePlacement]);

  useEffect(() => {
    if (!isOpen) return;
    const onReposition = () => updatePlacement();
    window.addEventListener("resize", onReposition, { passive: true });
    window.addEventListener("scroll", onReposition, {
      passive: true,
      capture: true,
    });
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [isOpen, updatePlacement]);

  // Dismiss on outside pointerdown or Escape with focus recovery back to trigger.
  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      )
        return;
      setOpenState(false, false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setOpenState(false, true);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isOpen, setOpenState]);

  // Focus search input and highlight selected option when opening.
  useEffect(() => {
    if (!isOpen) return;
    const selectedIdx = filteredOptions.findIndex(
      (opt) => !opt.disabled && opt.value === value,
    );
    setActiveIndex(
      selectedIdx >= 0 ? selectedIdx : findFirstEnabled(filteredOptions),
    );
    searchRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  // Reset active option and scroll position when the search query changes while open.
  useEffect(() => {
    if (!isOpen) {
      prevQueryRef.current = query;
      return;
    }
    if (prevQueryRef.current === query) return;
    prevQueryRef.current = query;
    if (listRef.current) listRef.current.scrollTop = 0;
    setActiveIndex(findFirstEnabled(filteredOptions));
  }, [query, isOpen, filteredOptions]);

  // Ease the list frame height as search results narrow or expand.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const contentEl = listContentRef.current;
    if (!contentEl) return;
    const naturalHeight = contentEl.offsetHeight + 8;
    if (naturalHeight > 8) {
      setListHeight(Math.min(naturalHeight, MAX_LIST_HEIGHT_PX));
    }
  }, [isOpen, filteredOptions.length, groupedOptions.length, query]);

  // Measure active row position for the sliding highlight.
  useLayoutEffect(() => {
    if (!isOpen || activeIndex < 0 || activeIndex >= filteredOptions.length) {
      setHighlight((prev) =>
        prev.visible ? { ...prev, visible: false } : prev,
      );
      return;
    }
    const activeOpt = filteredOptions[activeIndex];
    const rowEl = activeOpt
      ? optionRefs.current.get(activeOpt.value)
      : undefined;
    if (!rowEl) {
      setHighlight((prev) =>
        prev.visible ? { ...prev, visible: false } : prev,
      );
      return;
    }
    const top = rowEl.offsetTop;
    const height = rowEl.offsetHeight;
    const animated = hasMeasuredHighlightRef.current;
    hasMeasuredHighlightRef.current = true;
    setHighlight({ top, height, visible: true, animated });
    scrollWithin(listRef.current, rowEl);
  }, [isOpen, activeIndex, filteredOptions]);

  const selectOption = useCallback(
    (option: AnimatedSelectOption) => {
      if (disabled || option.disabled) return;
      onChange(option.value);
      setOpenState(false, true);
    },
    [disabled, onChange, setOpenState],
  );

  const handleListKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (disabled) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (!isOpen) setOpenState(true);
        else setActiveIndex((prev) => getNextEnabled(filteredOptions, prev, 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (!isOpen) setOpenState(true);
        else
          setActiveIndex((prev) => getNextEnabled(filteredOptions, prev, -1));
      } else if (event.key === "Home" && isOpen) {
        event.preventDefault();
        setActiveIndex(findFirstEnabled(filteredOptions));
      } else if (event.key === "End" && isOpen) {
        event.preventDefault();
        setActiveIndex(findLastEnabled(filteredOptions));
      } else if (event.key === "Enter") {
        if (event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (!isOpen) {
          setOpenState(true);
          return;
        }
        const opt = filteredOptions[activeIndex];
        if (opt && !opt.disabled) selectOption(opt);
      } else if (event.key === "Escape" && isOpen) {
        event.preventDefault();
        setOpenState(false, true);
      }
    },
    [
      disabled,
      isOpen,
      filteredOptions,
      activeIndex,
      selectOption,
      setOpenState,
    ],
  );

  const handleTriggerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (event.key === " ") {
        event.preventDefault();
        if (!isOpen) {
          setOpenState(true);
          return;
        }
        const opt = filteredOptions[activeIndex];
        if (opt && !opt.disabled) selectOption(opt);
        return;
      }
      handleListKeyDown(event);
    },
    [
      disabled,
      isOpen,
      filteredOptions,
      activeIndex,
      selectOption,
      handleListKeyDown,
      setOpenState,
    ],
  );

  const activeOption =
    activeIndex >= 0 ? filteredOptions[activeIndex] : undefined;
  const activeOptionId =
    isOpen && activeOption ? `${baseId}-opt-${activeOption.value}` : undefined;

  return (
    <div
      className={a.root}
      data-open={isOpen ? "true" : "false"}
      data-site-animated-select=""
    >
      <div
        id={triggerId}
        ref={triggerRef}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={isOpen ? listboxId : undefined}
        aria-disabled={disabled || undefined}
        className={a.trigger}
        onClick={() => {
          if (!disabled) setOpenState(!isOpen, false);
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <div className={a.valueArea}>
          {selectedOption ? (
            <span className={a.single}>
              <RollingLabel
                valueKey={selectedOption.value}
                text={selectedOption.label}
              />
            </span>
          ) : (
            <span className={a.placeholder}>{placeholder}</span>
          )}
        </div>
        <span className={a.chevron} aria-hidden="true">
          <ChevronDownIcon />
        </span>
      </div>

      {isOpen ? (
        <div
          ref={panelRef}
          className={a.panel}
          data-side={resolvedSide}
          data-site-select-panel=""
        >
          <div className={a.searchWrap}>
            <SearchIcon />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-label={`Filter ${label}`}
              aria-expanded={true}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              className={a.searchInput}
              value={query}
              placeholder={searchPlaceholder}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleListKeyDown}
              spellCheck={false}
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className={a.searchClear}
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus({ preventScroll: true });
                }}
              >
                <CloseIcon />
              </button>
            ) : null}
          </div>

          <div
            className={a.listFrame}
            style={
              listHeight !== null
                ? ({ height: `${listHeight}px` } as CSSProperties)
                : undefined
            }
          >
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={label}
              className={a.list}
              data-scroll-fade="y"
            >
              <div
                className={a.highlight}
                data-visible={highlight.visible ? "true" : "false"}
                data-animated={highlight.animated ? "true" : "false"}
                aria-hidden="true"
                style={
                  {
                    translate: `0 ${highlight.top}px`,
                    height: `${highlight.height}px`,
                  } as CSSProperties
                }
              />

              <div ref={listContentRef}>
                {filteredOptions.length === 0 ? (
                  <div className={a.empty} role="status">
                    {emptyText}
                  </div>
                ) : (
                  groupedOptions.map((section, sectionIdx) => {
                    const groupHeadingId = section.group
                      ? `${baseId}-group-${sectionIdx}`
                      : undefined;
                    const rows = section.options.map((opt) => {
                      const flatIdx = indexByValue.get(opt.value) ?? -1;
                      const isSelected = opt.value === value;
                      const isActive = flatIdx === activeIndex;
                      const optId = `${baseId}-opt-${opt.value}`;
                      return (
                        <div
                          key={opt.value || "__any__"}
                          id={optId}
                          ref={(node) => {
                            if (node) optionRefs.current.set(opt.value, node);
                            else optionRefs.current.delete(opt.value);
                          }}
                          role="option"
                          aria-selected={isSelected}
                          aria-disabled={opt.disabled || undefined}
                          className={a.option}
                          data-active={isActive ? "true" : "false"}
                          onMouseDown={(event) => event.preventDefault()}
                          onPointerEnter={() => {
                            if (!opt.disabled && flatIdx >= 0)
                              setActiveIndex(flatIdx);
                          }}
                          onClick={() => selectOption(opt)}
                        >
                          <span className={a.optionText}>
                            <span className={a.optionLabel}>{opt.label}</span>
                            {opt.description ? (
                              <span className={a.optionDesc}>
                                {opt.description}
                              </span>
                            ) : null}
                          </span>
                          <span className={a.check} aria-hidden="true">
                            <CheckmarkIcon />
                          </span>
                        </div>
                      );
                    });

                    if (!section.group) {
                      return <div key={`ungrouped-${sectionIdx}`}>{rows}</div>;
                    }
                    return (
                      <div
                        key={section.group}
                        role="group"
                        aria-labelledby={groupHeadingId}
                      >
                        <div id={groupHeadingId} className={a.groupLabel}>
                          {section.group}
                        </div>
                        {rows}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
