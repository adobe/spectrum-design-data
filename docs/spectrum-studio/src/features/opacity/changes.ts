// Copyright 2026 Adobe. All rights reserved.
import type { ChangeField, ChangeItem } from "../changelog/changes";
import type { SourcePath } from "../changelog/contract";
import { createValuePreview, sourceValuePreview } from "../tokens/valuePreview";
import type { BrowserTokenSource } from "../tokens/browserModel";
import type { OpacityDocument } from "./model";
import { swatchIndex } from "../scales/swatchIndices";
import { isTransparentScaleGroup } from "./transparentScales";

export function opacityFields(
  document?: OpacityDocument,
): Map<string, unknown> {
  const fields = new Map<string, unknown>();
  if (!document) return fields;
  fields.set("polarityCompensation", document.polarityCompensation);
  fields.set(
    "levelOrder",
    document.levels.map((level) => level.id),
  );
  for (const [position, level] of document.levels.entries()) {
    fields.set(`levels/${level.id}/value`, level.value);
    fields.set(`levels/${level.id}/scaleIndex`, swatchIndex(level, position));
  }
  const scales = document.transparentScales ?? [];
  if (scales.length) {
    fields.set(
      "transparentScaleOrder",
      scales.map((scale) => scale.id),
    );
    for (const scale of scales) {
      fields.set(`transparentScales/${scale.id}/nameRef`, scale.nameRef);
      fields.set(`transparentScales/${scale.id}/static`, scale.static);
      fields.set(`transparentScales/${scale.id}/keyColor`, scale.keyColor);
    }
  }
  return fields;
}

type Collection = "levels" | "transparentScales";
const ORDER_KEYS: Record<string, Collection> = {
  levelOrder: "levels",
  transparentScaleOrder: "transparentScales",
};

export function opacityChanges(
  before?: OpacityDocument,
  after?: OpacityDocument,
): ChangeItem[] {
  const old = opacityFields(before),
    next = opacityFields(after);
  const fields: ChangeField[] = [
    ...new Set([...old.keys(), ...next.keys()]),
  ].flatMap((key) => {
    if (JSON.stringify(old.get(key)) === JSON.stringify(next.get(key)))
      return [];
    const [head, id, field] = key.split("/");
    const collection: Collection | undefined =
      ORDER_KEYS[key] ??
      (head === "levels" || head === "transparentScales" ? head : undefined);
    const items = (document?: OpacityDocument): { id: string }[] =>
      (collection && document?.[collection]) || [];
    const membership =
      id !== undefined &&
      (!items(before).some((item) => item.id === id) ||
        !items(after).some((item) => item.id === id));
    const path: SourcePath =
      collection && ORDER_KEYS[key]
        ? ["opacity", collection]
        : collection && id
          ? [
              "opacity",
              collection,
              { key: "id", id },
              ...(membership ? [] : [field]),
            ]
          : ["opacity", key];
    const expected = ORDER_KEYS[key]
      ? collection && after?.[collection]
      : membership
        ? items(after).find((item) => item.id === id)
        : key.endsWith("/scaleIndex")
          ? after?.levels.find((level) => level.id === id)?.scaleIndex
          : next.get(key);
    return [
      {
        key,
        before: old.has(key) ? JSON.stringify(old.get(key)) : undefined,
        after: next.has(key) ? JSON.stringify(next.get(key)) : undefined,
        address: {
          path,
          expected,
          ...(ORDER_KEYS[key] && { collectionOrder: true }),
        },
        ...(head === "levels" &&
          key.endsWith("/value") &&
          typeof old.get(key) === "number" && {
            beforePreview: createValuePreview(
              "opacity",
              old.get(key) as number,
            ),
          }),
        ...(head === "levels" &&
          key.endsWith("/value") &&
          typeof next.get(key) === "number" && {
            afterPreview: createValuePreview(
              "opacity",
              next.get(key) as number,
            ),
          }),
      },
    ];
  });
  return fields.length
    ? [
        {
          id: "opacity",
          topic: "foundations",
          sourceKind: "opacity",
          kind: !before ? "new" : !after ? "removed" : "modified",
          title: "Opacity",
          fields,
          addresses: fields.flatMap((field) =>
            field.address ? [field.address] : [],
          ),
        },
      ]
    : [];
}

export function opacityTokenChanges(
  combinations: readonly {
    modeKey: string;
    sources: BrowserTokenSource[];
    baseline: BrowserTokenSource[];
  }[],
): ChangeItem[] {
  const items = new Map<string, ChangeItem>();
  const seen = new Set<string>();
  const owned = (token: BrowserTokenSource) =>
    token.type === "opacity" || isTransparentScaleGroup(token.groupId);
  for (const combination of combinations) {
    const before = new Map(
      combination.baseline.filter(owned).map((token) => [token.id, token]),
    );
    const after = new Map(
      combination.sources.filter(owned).map((token) => [token.id, token]),
    );
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(id),
        next = after.get(id);
      const scope = next?.modeKey ?? old?.modeKey ?? "[]";
      const key = `${id}:${scope}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (old?.value === next?.value && old?.name === next?.name) continue;
      const item = items.get(id) ?? {
        id,
        conceptId: id,
        topic: "tokens",
        sourceKind: "token",
        kind: !old ? "new" : !next ? "removed" : "modified",
        title: next?.name ?? old!.name,
        fields: [],
      };
      if (
        old?.name !== next?.name &&
        !item.fields.some((field) => field.key === "Name")
      )
        item.fields.push({
          key: "Name",
          before: old?.name,
          after: next?.name,
          generated: true,
        });
      if (old?.value !== next?.value) {
        const transparent = (next ?? old)!.type === "colors";
        item.fields.push({
          key: `${transparent ? "Color" : "Opacity"} value ${scope}`,
          before:
            old &&
            (transparent
              ? String(old.value)
              : `${Math.round(Number(old.value) * 100)}%`),
          after:
            next &&
            (transparent
              ? String(next.value)
              : `${Math.round(Number(next.value) * 100)}%`),
          generated: !next?.resolvedValue?.overridden,
          tokenValue: {
            tokenId: id,
            modeKey: combination.modeKey,
            shippedValue: old?.value,
          },
          ...(old && { beforePreview: sourceValuePreview(old) }),
          ...(next && { afterPreview: sourceValuePreview(next) }),
        });
      }
      items.set(id, item);
    }
  }
  return [...items.values()];
}
