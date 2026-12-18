// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

/** Placeholder data sources until platform manifests drive this list. */
export const PLATFORM_OPTIONS = [
  { id: "platform-0", label: "Spectrum foundations" },
  { id: "platform-1", label: "React" },
  { id: "platform-2", label: "Web Components" },
  { id: "platform-3", label: "iOS" },
  { id: "platform-4", label: "Android" },
  { id: "platform-5", label: "Drover" },
  { id: "platform-6", label: "QT" },
] as const;

/** Preview-only platform choice; it never changes authored data. */
export const platformIdAtom = atom<string>(PLATFORM_OPTIONS[0].id);
