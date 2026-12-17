// Copyright 2026 Adobe. All rights reserved.
// Specimen fixtures for components whose visual recipes need slot fills, sample data, or top-level
// icon overrides to draw cleanly without diagnostics or empty containers.
import type { IconOverride, SlotFill } from "../engine/loadEngine.ts";

export interface ComponentFixture {
  options?: Record<string, unknown>;
  slots?: Record<string, SlotFill[]>;
  icon?: (options: Record<string, unknown>) => IconOverride | undefined;
}

// The request's top-level label reaches only the root component, so each slot fill names its own
// text. A fill without it solves with an empty label that still reserves the icon-to-label gap,
// which pushes the icon off center.
const DIALOG_BUTTONS: SlotFill[] = [
  { component: "button", options: { variant: "secondary", label: "Cancel" } },
  { component: "button", options: { variant: "accent", label: "Save" } },
];

const ICON_ONLY_ACTION: SlotFill = {
  component: "action-button",
  options: { hideLabel: true },
};

export const COMPONENT_FIXTURES: Record<string, ComponentFixture> = {
  "action-group": {
    slots: { default: [ICON_ONLY_ACTION, ICON_ONLY_ACTION, ICON_ONLY_ACTION] },
  },
  "button-group": {
    slots: { default: DIALOG_BUTTONS },
  },
  "swatch-group": {
    slots: {
      default: [
        { component: "swatch" },
        { component: "swatch" },
        { component: "swatch" },
      ],
    },
  },
  "checkbox-group": {
    slots: { default: [{ component: "checkbox" }, { component: "checkbox" }] },
  },
  "radio-group": {
    slots: {
      default: [{ component: "radio-button" }, { component: "radio-button" }],
    },
  },
  "alert-dialog": {
    slots: { "button-group": DIALOG_BUTTONS },
  },
  "standard-dialog": {
    slots: { "button-group": DIALOG_BUTTONS },
  },
  "takeover-dialog": {
    slots: { "button-group": DIALOG_BUTTONS },
  },
  "illustrated-message": {
    options: {
      title: "No results found",
      description: "Try a different search term or remove some filters.",
    },
    slots: {
      "button-group": [
        {
          component: "button",
          options: { variant: "accent", label: "Clear filters" },
        },
      ],
    },
  },
  meter: {
    options: { value: 60 },
  },
  "progress-bar": {
    options: { value: 60 },
  },
  accordion: {
    options: { content: "Content text" },
  },
  "combo-box": {
    options: { value: "Value" },
  },
  "list-view": {
    options: {
      items: [
        { label: "Home", description: "Start page", isSelected: true },
        { label: "Projects" },
        { label: "Settings", isDisabled: true },
      ],
      selectionMode: "multiple",
    },
  },
  calendar: {
    options: {
      months: [
        {
          title: "February 2026",
          days: [
            { label: "" },
            { label: "1" },
            { label: "2", isSelected: true },
            { label: "3", isDisabled: true },
            { label: "4" },
            { label: "5", isSelected: true, isRangeStart: true },
            { label: "6", isSelected: true },
            { label: "7", isSelected: true, isRangeEnd: true },
          ],
        },
      ],
      weekdays: ["S", "M", "T", "W", "T", "F", "S"].map((label) => ({ label })),
    },
  },
  "contextual-help": {
    icon: (options) => ({
      set: "workflow",
      name: options.variant === "help" ? "Help" : "Info",
    }),
  },
  "date-field": {
    options: {
      segments: [
        { label: "11", isPlaceholder: false, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "dd", isPlaceholder: true, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "2026", isPlaceholder: false, isLiteral: false },
      ],
    },
  },
  "date-picker": {
    options: {
      segments: [
        { label: "11", isPlaceholder: false, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "dd", isPlaceholder: true, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "2026", isPlaceholder: false, isLiteral: false },
      ],
    },
  },
  "segmented-text-field": {
    options: {
      segments: [
        { label: "11", isPlaceholder: false, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "dd", isPlaceholder: true, isLiteral: false },
        { label: "/", isPlaceholder: false, isLiteral: true },
        { label: "2026", isPlaceholder: false, isLiteral: false },
      ],
    },
  },
  "time-field": {
    options: {
      segments: [
        { label: "10", isPlaceholder: false, isLiteral: false },
        { label: ":", isPlaceholder: false, isLiteral: true },
        { label: "mm", isPlaceholder: true, isLiteral: false },
        { label: "AM", isPlaceholder: false, isLiteral: false },
      ],
    },
  },
  "drop-zone": {
    options: {
      title: "Drag and drop your file",
      description: "Or select a file from your computer",
    },
  },
  "tree-view": {
    options: {
      items: [
        {
          label: "Documents",
          hasChildren: true,
          isExpanded: true,
          children: [
            {
              label: "Work",
              hasChildren: true,
              isExpanded: true,
              isSelected: true,
              children: [
                {
                  label: "Report",
                  hasChildren: false,
                  isSelected: false,
                  isDisabled: true,
                },
              ],
            },
            {
              label: "Photos",
              hasChildren: true,
              isExpanded: false,
              isSelected: false,
            },
          ],
        },
        {
          label: "Archive",
          hasChildren: false,
          isSelected: true,
          isDisabled: true,
        },
      ],
      selectionMode: "multiple",
    },
  },
};
