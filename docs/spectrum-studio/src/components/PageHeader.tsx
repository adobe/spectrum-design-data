// Copyright 2026 Adobe. All rights reserved.
import { ActionButton, Button, TextArea } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Edit from "@react-spectrum/s2/icons/Edit";
import { useAtomValue, useStore } from "jotai";
import { useEffect, useState, type ReactNode } from "react";
import {
  pageDescriptionsAtom,
  setPageDescriptionAtom,
  type DescribedPage,
} from "../features/pageDescriptions";
import { editModeAtom } from "../state/view/editMode";
import { useNotify } from "./notifications/notificationContext";
import "./PageHeader.css";

/** Class for the padded body of every top-level page. */
export const PAGE_BODY_CLASS = "studioPageBody";

const titleStyles = style({ font: "heading-xl", margin: 0 });
const descriptionStyles = style({
  font: "body",
  color: "neutral-subdued",
  margin: 0,
});

/** The title (always an H1), optional description and actions of a top-level page. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="studioPageHeader">
      <div className="studioPageHeading">
        <h1 className={titleStyles}>{title}</h1>
        {typeof description === "string" ? (
          <p className={descriptionStyles}>{description}</p>
        ) : (
          description
        )}
      </div>
      {actions && <div className="studioPageHeaderActions">{actions}</div>}
    </header>
  );
}

/** The description and actions at the top of a tab or section inside a page, without a second H1. */
export function SectionHeader({
  description,
  actions,
}: {
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="studioPageHeader">
      <div className="studioPageHeading">
        {description && <p className={descriptionStyles}>{description}</p>}
      </div>
      {actions && <div className="studioPageHeaderActions">{actions}</div>}
    </header>
  );
}

/** A page description stored in Studio data. In Edit mode a pencil button opens a text area. */
export function EditablePageDescription({
  page,
  title,
}: {
  page: DescribedPage;
  title: string;
}) {
  const description = useAtomValue(pageDescriptionsAtom).descriptions[page];
  const isEditing = useAtomValue(editModeAtom);
  const store = useStore();
  const notify = useNotify();
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    if (!isEditing) setDraft(null);
  }, [isEditing]);

  if (draft !== null)
    return (
      <div className="studioPageDescriptionEditor">
        <TextArea
          label={`${title} description`}
          value={draft}
          onChange={setDraft}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- focus follows the user's explicit Edit action
          autoFocus
          styles={style({ width: "full" })}
        />
        <div className="studioPageDescriptionButtons">
          <Button
            variant="accent"
            onPress={() => {
              notify.edit(() =>
                store.set(setPageDescriptionAtom, { page, description: draft }),
              );
              setDraft(null);
            }}
          >
            Save edits
          </Button>
          <Button
            variant="secondary"
            fillStyle="outline"
            onPress={() => setDraft(null)}
          >
            Cancel
          </Button>
        </div>
      </div>
    );

  return (
    <div className="studioPageDescription">
      <p className={descriptionStyles}>{description}</p>
      {isEditing && (
        <ActionButton
          isQuiet
          size="S"
          aria-label={`Edit ${title} description`}
          onPress={() => setDraft(description)}
        >
          <Edit />
        </ActionButton>
      )}
    </div>
  );
}
