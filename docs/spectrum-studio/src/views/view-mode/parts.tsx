// Copyright 2026 Adobe. All rights reserved.
// Shared parts for View mode pages. Follow the `view-mode-pages` skill
// (docs/spectrum-studio/.agents/skills/view-mode-pages/SKILL.md) before adding to them.
import { Button } from "@react-spectrum/s2";
import {
  focusRing,
  style,
} from "@react-spectrum/s2/style" with { type: "macro" };
import { useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { termWords } from "../../features/taxonomy/termPresentation";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";

/** A system name shown as a name: words, each capitalized by CSS ("Illustrator Orange"). */
export function Term({ name }: { name: string }) {
  return <span className="viewModeTerm">{termWords(name)}</span>;
}

/** Copies a token name and confirms it in the button label. */
export function CopyNameButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Button
      size="S"
      variant="secondary"
      fillStyle="outline"
      onPress={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch {
          setState("failed");
        }
      }}
    >
      {state === "copied"
        ? "Copied"
        : state === "failed"
          ? "Could not copy"
          : "Copy token name"}
    </Button>
  );
}

export function ViewDetailsButton({
  name,
  details,
}: {
  name: string;
  details: { find: (name: string) => unknown; open: (name: string) => void };
}) {
  if (!details.find(name)) return null;
  return (
    <Button
      size="S"
      variant="secondary"
      fillStyle="outline"
      onPress={() => details.open(name)}
    >
      View details
    </Button>
  );
}

const tokenLinkFocusStyles = style(focusRing());

/** Inline text that opens a details dialog, underlined like a link. */
export function DetailsLink({
  label,
  onPress,
  children,
}: {
  /** Accessible name when the visible text does not say what opens. */
  label?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <AriaButton
      className={(state) => `viewModeTokenLink ${tokenLinkFocusStyles(state)}`}
      aria-label={label}
      aria-haspopup="dialog"
      onPress={onPress}
    >
      {children}
    </AriaButton>
  );
}

/** Text that opens a token's details dialog; plain text when the token is not in the token set. */
export function TokenLink({
  name,
  details,
  label,
  children,
}: {
  name: string;
  details: {
    find: (name: string) => { name: string } | undefined;
    open: (name: string) => void;
  };
  /** Accessible name when the visible text is not the token name. */
  label?: string;
  children?: ReactNode;
}) {
  const token = details.find(name);
  // Show the token's published name, which can differ from the generator's name after a rename.
  const content = children ?? <TokenNameTag name={token?.name ?? name} />;
  if (!token) return <>{content}</>;
  return (
    <DetailsLink label={label} onPress={() => details.open(name)}>
      {content}
    </DetailsLink>
  );
}
