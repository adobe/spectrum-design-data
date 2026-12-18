// Copyright 2026 Adobe. All rights reserved.
import {
  Button,
  ButtonGroup,
  Content,
  Dialog,
  Heading,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ReactNode } from "react";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import {
  ownerKindLabel,
  type GraphOwner,
} from "../../features/tokens/dependencyGraph";

const OWNER_EXPLANATIONS: Record<GraphOwner["kind"], string> = {
  structure:
    "A Structure lays out elements and binds their properties to tokens. Each binding creates an alias token named after the Structure, so every component that places it shares the same values.",
  style:
    "A Style describes an appearance, such as a background or text color, across its options and states. Studio creates a token for each combination the Style defines.",
  "color-role":
    "A color role gives a color scale a job, such as accent or negative. Studio creates one alias token for each step of the assigned scale, so changing the scale updates every token in the role.",
};

const bodyStyles = style({ display: "grid", gap: 16 });
const textStyles = style({ font: "body", margin: 0 });
const subduedStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const sectionHeadingStyles = style({
  font: "title-sm",
  margin: 0,
  marginBottom: 8,
});
const previewStyles = style({
  height: 160,
  borderWidth: 1,
  borderStyle: "solid",
  borderColor: "gray-200",
  borderRadius: "default",
  overflow: "hidden",
  display: "flex",
});
const tagListStyles = style({
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  maxHeight: 160,
  overflowY: "auto",
  padding: 0,
  margin: 0,
  listStyleType: "none",
});
const componentListStyles = style({ margin: 0, paddingStart: 20 });

export interface OwnerOverviewItem {
  id: string;
  name: string;
}

function TokenSection({
  title,
  empty,
  tokens,
}: {
  title: string;
  empty: string;
  tokens: readonly OwnerOverviewItem[];
}) {
  return (
    <section aria-label={title}>
      <h3 className={sectionHeadingStyles}>
        {title} ({tokens.length})
      </h3>
      {tokens.length ? (
        <ul className={tagListStyles}>
          {tokens.map((token) => (
            <li key={token.id}>
              <TokenNameTag name={token.name} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={subduedStyles}>{empty}</p>
      )}
    </section>
  );
}

/** Overview of a Structure, Style or color role: what it is, what it reads and creates, and where it is used. */
export function OwnerOverviewDialog({
  owner,
  description,
  preview,
  inputs,
  created,
  components,
  editorLabel,
  onOpenEditor,
}: {
  owner: GraphOwner;
  description?: string;
  /** Drawing of the Structure or Style, when one is available. */
  preview?: ReactNode;
  /** Tokens the owner's bindings read from. */
  inputs: readonly OwnerOverviewItem[];
  /** Tokens the owner creates. */
  created: readonly OwnerOverviewItem[];
  /** Components that place the Structure or use the tokens it creates. */
  components: readonly { id: string; label: string; places: boolean }[];
  editorLabel: string;
  onOpenEditor?: () => void;
}) {
  const kind = ownerKindLabel(owner.kind);
  // Used mid-sentence: "This color role", but "This Structure".
  const inline = owner.kind === "color-role" ? "color role" : kind;
  return (
    <Dialog size="L" isDismissible>
      {({ close }) => (
        <>
          <Heading slot="title">
            {kind}: {owner.label}
          </Heading>
          <Content>
            <div className={bodyStyles}>
              {description && <p className={textStyles}>{description}</p>}
              <p className={subduedStyles}>{OWNER_EXPLANATIONS[owner.kind]}</p>
              {preview && (
                <div className={previewStyles} aria-label={`${kind} preview`}>
                  {preview}
                </div>
              )}
              <TokenSection
                title="Reads from"
                empty={`This ${inline} does not read from other tokens.`}
                tokens={inputs}
              />
              <TokenSection
                title="Creates"
                empty={`This ${inline} creates no tokens yet.`}
                tokens={created}
              />
              <section aria-label="Used by components">
                <h3 className={sectionHeadingStyles}>
                  Used by components ({components.length})
                </h3>
                {components.length ? (
                  <ul className={componentListStyles}>
                    {components.map((component) => (
                      <li key={component.id} className={textStyles}>
                        {component.label}
                        {component.places
                          ? ` (places this ${inline})`
                          : " (uses its tokens)"}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={subduedStyles}>
                    No components use this {inline} yet.
                  </p>
                )}
              </section>
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
            {onOpenEditor && (
              <Button
                variant="accent"
                onPress={() => {
                  close();
                  onOpenEditor();
                }}
              >
                {editorLabel}
              </Button>
            )}
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}

/** Overview of a rule: what it does, where it is applied and the tokens it shapes. */
export function RuleOverviewDialog({
  label,
  description,
  usedBy,
  shaped,
  onOpenEditor,
}: {
  label: string;
  description?: string;
  /** Places that apply the rule, such as "Styles › Accent background". */
  usedBy: readonly string[];
  /** Tokens the rule shapes. */
  shaped: readonly OwnerOverviewItem[];
  onOpenEditor?: () => void;
}) {
  return (
    <Dialog size="L" isDismissible>
      {({ close }) => (
        <>
          <Heading slot="title">Rule: {label}</Heading>
          <Content>
            <div className={bodyStyles}>
              {description && <p className={textStyles}>{description}</p>}
              <p className={subduedStyles}>
                A rule decides how a Structure or Style turns its inputs into
                tokens, such as which color step a state uses or how sizes are
                rounded. Changing the rule updates every token it shapes.
              </p>
              <section aria-label="Applied by">
                <h3 className={sectionHeadingStyles}>
                  Applied by ({usedBy.length})
                </h3>
                {usedBy.length ? (
                  <ul className={componentListStyles}>
                    {usedBy.map((item) => (
                      <li key={item} className={textStyles}>
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={subduedStyles}>
                    Nothing applies this rule yet.
                  </p>
                )}
              </section>
              <TokenSection
                title="Shapes"
                empty="This rule shapes no tokens yet."
                tokens={shaped}
              />
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
            {onOpenEditor && (
              <Button
                variant="accent"
                onPress={() => {
                  close();
                  onOpenEditor();
                }}
              >
                Open in Rules
              </Button>
            )}
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}
