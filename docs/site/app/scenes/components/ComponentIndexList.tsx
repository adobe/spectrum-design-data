// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { scrollWithin } from "../../components/scrollWithin";
import s from "../../site.module.css";
import type { ComponentInfo } from "../../types";
import c from "../ComponentsScene.module.css";

interface IndexListProps {
  groups: { id: string; label: string; items: ComponentInfo[] }[];
  current: string;
  query: string;
  showArchived: boolean;
  hasArchivedMatches: boolean;
  onQuery: (query: string) => void;
  onArchived: (show: boolean) => void;
  onPick: (name: string, replace: boolean) => void;
}

// A listbox where selection follows focus, so arrow keys step the drawing one component at a time.
export function ComponentIndexList({
  groups,
  current,
  query,
  showArchived,
  hasArchivedMatches,
  onQuery,
  onArchived,
  onPick,
}: IndexListProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const flat = groups.flatMap((g) => g.items);
  const optionId = (name: string) => `${id}-${name}`;
  useEffect(() => {
    scrollWithin(
      listRef.current,
      listRef.current?.querySelector<HTMLElement>(
        `[id="${CSS.escape(optionId(current))}"]`,
      ) ?? null,
    );
  }, [current, id]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = flat.findIndex((x) => x.name === current);
    const to = (i: number) => {
      event.preventDefault();
      const next = flat[Math.min(flat.length - 1, Math.max(0, i))];
      if (next) onPick(next.name, true);
    };
    if (event.key === "ArrowDown") to(index + 1);
    else if (event.key === "ArrowUp") to(index - 1);
    else if (event.key === "Home") to(0);
    else if (event.key === "End") to(flat.length - 1);
  };
  return (
    <>
      <div className={s.field}>
        <label className={s.fieldLabel} htmlFor={`${id}-filter`}>
          Filter components
        </label>
        <input
          id={`${id}-filter`}
          className={s.input}
          type="search"
          value={query}
          placeholder="Name, part, or option"
          onChange={(event) => {
            if (listRef.current) listRef.current.scrollTop = 0;
            onQuery(event.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {flat.length === 0 ? (
        <div className={c.empty}>
          <p className={s.note}>
            No component matches “{query}”
            {showArchived ? "" : " among live components"}.
          </p>
          <div className={s.actions}>
            {hasArchivedMatches ? (
              <swc-button
                size="s"
                variant="secondary"
                fill-style="outline"
                onClick={() => onArchived(true)}
              >
                Include archived
              </swc-button>
            ) : null}
            <swc-button
              size="s"
              variant="secondary"
              fill-style="outline"
              onClick={() => onQuery("")}
            >
              Clear filter
            </swc-button>
          </div>
        </div>
      ) : (
        <div
          ref={listRef}
          className={`${s.listbox} ${c.listbox}`}
          role="listbox"
          tabIndex={0}
          aria-label="Components"
          aria-activedescendant={
            flat.some((x) => x.name === current) ? optionId(current) : undefined
          }
          onKeyDown={onKeyDown}
          data-site-index=""
          data-scroll-fade="y"
        >
          {groups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={`${id}-${group.id}`}
            >
              <p id={`${id}-${group.id}`} className={s.groupLabel}>
                {group.label}{" "}
                <span className={s.tag}>{group.items.length}</span>
              </p>
              {group.items.map((x) => (
                <div
                  key={x.name}
                  id={optionId(x.name)}
                  role="option"
                  aria-selected={x.name === current}
                  className={s.option}
                  onClick={() => onPick(x.name, false)}
                >
                  <span className={s.optionName}>{x.displayName}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
