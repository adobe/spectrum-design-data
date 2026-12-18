// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  DialogTrigger,
  Popover,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { Dialog, Heading } from "react-aria-components";
import { useAtomValue, useSetAtom } from "jotai";
import { CategoryIcon } from "./CategoryIcon";
import { popoverDialogStyles } from "./popoverLayout";
import { rulesAtom } from "../features/logic/library";
import type { BindingRuleNote } from "../features/structures/bindingRuleNotes";
import { showRuleTypeAtom } from "../state/view/logicView";
import { ruleDetailAtom } from "../state/view/authoringPages";

const contentStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 16,
  font: "ui",
});
const headingStyles = style({ font: "title-sm", margin: 0 });
const linesStyles = style({
  margin: 0,
  paddingStart: 0,
  listStyleType: "none",
  font: "code-sm",
});

/** Rule icon beside a field whose value a sizing rule changes from size to size. */
export function RuleIndicator({
  notes,
}: {
  notes: readonly BindingRuleNote[];
}) {
  const library = useAtomValue(rulesAtom);
  const showRuleType = useSetAtom(showRuleTypeAtom);
  const openRule = useSetAtom(ruleDetailAtom);
  if (!notes.length) return null;
  const properties = notes.map((note) => note.property).join(", ");
  return (
    <DialogTrigger>
      <ActionButton
        size="XS"
        isQuiet
        aria-label={`Rule for ${properties}`}
        data-component="RuleIndicator"
      >
        <CategoryIcon category="rules" />
      </ActionButton>
      <Popover size="S" padding="none">
        <Dialog
          aria-label={`Rule for ${properties}`}
          className={popoverDialogStyles}
        >
          {({ close }) => (
            <div className={contentStyles}>
              {notes.map((note) => (
                <section key={`${note.property}-${note.ruleId}`}>
                  <Heading level={3} className={headingStyles}>
                    {note.property}: {note.ruleName}
                  </Heading>
                  <Text>{note.summary}</Text>
                  {note.lines.length > 0 && (
                    <ul className={linesStyles}>
                      {note.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {library.some((rule) => rule.id === note.ruleId) && (
                    <Button
                      size="S"
                      variant="secondary"
                      onPress={() => {
                        close();
                        showRuleType(note.ruleType);
                        openRule({ kind: "edit", id: note.ruleId });
                      }}
                    >
                      Open in Rules
                    </Button>
                  )}
                </section>
              ))}
            </div>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
