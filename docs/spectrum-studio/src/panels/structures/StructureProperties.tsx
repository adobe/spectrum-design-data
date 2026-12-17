// Copyright 2026 Adobe. All rights reserved.
import { DesignProperties } from "../design/DesignProperties";
import type { TaxonomyDocument } from "../../features/taxonomy/model";
import type { Store } from "../../features/notifications/impact";
import {
  parseBooleanOverrideKey,
  type StructureEditorData,
  type StructurePreviewState,
} from "../../features/structures/variants";
import {
  duplicateVariantOption,
  makeVariantOptionDefault,
  removeBooleanProperty,
  removeVariantOption,
} from "../../features/structures/variantOperations";

interface StructurePropertiesProps {
  editor: StructureEditorData;
  taxonomy: TaxonomyDocument;
  preview: StructurePreviewState;
  showIndentationLevel?: boolean;
  isReadOnly: boolean;
  onChange: (editor: StructureEditorData, taxonomy?: TaxonomyDocument) => void;
  onRemove?: (store: Store, editor: StructureEditorData) => void;
  onUndo: (before: StructureEditorData, after: StructureEditorData) => void;
  onPreview: (state: Partial<StructurePreviewState>) => void;
  report: (error: unknown) => void;
  addOptionRequest?: number;
  label?: string;
}

export function StructureProperties(props: StructurePropertiesProps) {
  return (
    <DesignProperties
      {...props}
      operations={{
        duplicateVariantOption,
        makeVariantOptionDefault,
        removeBooleanProperty,
        removeVariantOption,
      }}
      booleansTargetEdits
      isBooleanUsed={(id) =>
        [
          props.editor.overrides,
          ...Object.values(props.editor.layouts ?? {}).map(
            (configuration) => configuration.overrides ?? {},
          ),
        ].some((overrides) =>
          Object.keys(overrides).some(
            (key) => parseBooleanOverrideKey(key)?.propertyId === id,
          ),
        )
      }
    />
  );
}
