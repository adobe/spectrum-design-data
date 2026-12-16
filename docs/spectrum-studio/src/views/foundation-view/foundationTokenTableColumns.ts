// Copyright 2026 Adobe. All rights reserved.
export interface FoundationTokenColumn {
  id: string;
  label: string;
  width?: number;
}

interface TableColumn {
  id: string;
  label: string;
  width: number | "1fr" | "3fr";
  minWidth: number;
  maxWidth?: number;
}

export function foundationTokenTableColumns({
  availableWidth,
  nameWidth,
  previewWidth,
  hasDescriptions,
  extraColumns,
}: {
  availableWidth: number;
  nameWidth: number;
  previewWidth: number;
  hasDescriptions: boolean;
  extraColumns: readonly FoundationTokenColumn[];
}): TableColumn[] {
  let remaining = availableWidth - 80 - previewWidth - 64;
  const fits = (width: number) => {
    if (remaining < width) return false;
    remaining -= width;
    return true;
  };
  const showStatus = fits(112);
  const extras = extraColumns.filter((column) =>
    fits(Math.min(column.width ?? 120, 96)),
  );
  const showDescription = fits(96);
  const showActions = fits(64);
  return [
    {
      id: "name",
      label: "Name",
      width: "1fr",
      minWidth: 80,
      maxWidth: Math.max(80, nameWidth),
    },
    { id: "preview", label: "Preview", width: "3fr", minWidth: previewWidth },
    { id: "value", label: "Value", width: "1fr", minWidth: 64, maxWidth: 120 },
    ...extras.map(
      (column): TableColumn => ({
        id: `extra:${column.id}`,
        label: column.label,
        width: "1fr",
        minWidth: Math.min(column.width ?? 120, 96),
        maxWidth: column.width ?? 120,
      }),
    ),
    ...(showStatus
      ? [
          {
            id: "status",
            label: "Release status",
            width: "1fr" as const,
            minWidth: 112,
            maxWidth: 160,
          },
        ]
      : []),
    ...(showDescription
      ? [
          {
            id: "description",
            label: "Description",
            width: "1fr" as const,
            minWidth: 96,
            maxWidth: hasDescriptions ? 240 : 96,
          },
        ]
      : []),
    ...(showActions
      ? [{ id: "actions", label: "Actions", width: 64, minWidth: 64 }]
      : []),
  ];
}
