// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { foundationTokenTableColumns } from "../src/views/foundation-view/foundationTokenTableColumns";

const layout = (availableWidth: number, hasDescriptions = false) =>
  foundationTokenTableColumns({
    availableWidth,
    nameWidth: 104,
    previewWidth: 224,
    hasDescriptions,
    extraColumns: [],
  });

const wide = layout(1000);
assert.deepEqual(
  wide.map((column) => column.id),
  ["name", "preview", "value", "status", "description", "actions"],
);
assert.equal(wide.find((column) => column.id === "name")?.maxWidth, 104);
assert.equal(wide.find((column) => column.id === "description")?.maxWidth, 96);
assert.equal(
  layout(1000, true).find((column) => column.id === "description")?.maxWidth,
  240,
);
assert.equal(wide.find((column) => column.id === "preview")?.width, "3fr");

for (const width of [368, 400, 480, 560, 640, 800, 1000]) {
  const columns = layout(width);
  assert(columns.reduce((sum, column) => sum + column.minWidth, 0) <= width);
  assert.equal(
    columns.find((column) => column.id === "preview")?.minWidth,
    224,
  );
  assert.deepEqual(
    columns.slice(0, 3).map((column) => column.id),
    ["name", "preview", "value"],
  );
}
assert.deepEqual(
  layout(400).map((column) => column.id),
  ["name", "preview", "value"],
);
assert.deepEqual(
  layout(480).map((column) => column.id),
  ["name", "preview", "value", "status"],
);

const extraColumns = [
  { id: "y", label: "y", width: 80 },
  { id: "blur", label: "Blur", width: 80 },
];
const withExtras = (availableWidth: number) =>
  foundationTokenTableColumns({
    availableWidth,
    nameWidth: 104,
    previewWidth: 80,
    hasDescriptions: false,
    extraColumns,
  });
assert.deepEqual(
  withExtras(1000)
    .slice(3, 5)
    .map((column) => column.id),
  ["extra:y", "extra:blur"],
);
assert.deepEqual(
  withExtras(224).map((column) => column.id),
  ["name", "preview", "value"],
);

console.log(
  "Foundation token table columns fit content and prioritize full-size previews.",
);
