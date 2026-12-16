// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";
import {
  nounPhrase,
  nounPhraseWords,
  termWords,
} from "../../features/taxonomy/termPresentation";
import type { FoundationViewSection } from "./FoundationViewPage";
import { Term } from "./parts";
import { scaleSectionSlots } from "./scaleSectionOrder";

type SectionTitle = Pick<FoundationViewSection, "title" | "label">;

/**
 * "workflow" with noun "icons" becomes "Workflow icons", and so does "workflow-icon".
 * A name that is only the noun is kept.
 */
export function namedTitle(name: string, noun: string): SectionTitle {
  const phrase = nounPhrase(name, noun);
  return {
    title: phrase.noun ? (
      <>
        <Term name={phrase.name} />
        {` ${phrase.noun}`}
      </>
    ) : (
      <Term name={phrase.name} />
    ),
    label: nounPhraseWords(name, noun),
  };
}

/** "How Workflow icons work": `verb` agrees with the subject. */
function howTitle(subject: SectionTitle, verb: "work" | "works"): SectionTitle {
  return {
    title: (
      <>
        {"How "}
        {subject.title}
        {` ${verb}`}
      </>
    ),
    label: `How ${subject.label} ${verb}`,
  };
}

/** "How Illustrator Orange works", with the name styled as a name. */
export function howItWorksTitle(name: string): SectionTitle {
  return howTitle(
    { title: <Term name={name} />, label: termWords(name) },
    "works",
  );
}

export interface ScaleSectionPair {
  id: string;
  name: string;
  /** The scale's "How it works" content; omitted when it has none. */
  how?: ReactNode;
  scale: ReactNode;
}

/**
 * Each scale's "How … work(s)" section directly before its own section. One scale keeps
 * the plain "How it works", and `single` can rename its section.
 */
export function pairedScaleSections(
  items: readonly ScaleSectionPair[],
  {
    noun,
    verb,
    single,
  }: {
    noun: string;
    verb: "work" | "works";
    single?: { id: string; title: string };
  },
): FoundationViewSection[] {
  const slots = scaleSectionSlots(
    items.map((item) => ({ ...item, hasHow: item.how !== undefined })),
    single?.id,
  );
  return slots.map(({ kind, id, item, named }) => {
    const subject = namedTitle(item.name, noun);
    if (kind === "how")
      return {
        id,
        ...(named ? howTitle(subject, verb) : { title: "How it works" }),
        content: item.how,
      };
    return {
      id,
      ...(named || !single ? subject : { title: single.title }),
      content: item.scale,
    };
  });
}
