// Copyright 2026 Adobe. All rights reserved.
import {
  ResponsivePopover,
  type PopoverCloseSource,
} from "../../overlays/ResponsivePopover";
import s from "../../site.module.css";
import type { SpecRule } from "../../types";
import c from "../SpecScene.module.css";

export interface ActiveRulePeek {
  id: string;
  anchor: HTMLElement;
}

export function severityVariant(
  severity: string,
): "negative" | "notice" | "informative" | "neutral" {
  if (severity === "error") return "negative";
  if (severity === "warning") return "notice";
  if (severity === "info") return "informative";
  return "neutral";
}

export function severityLabel(severity: string): string {
  if (!severity) return "Rule";
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

interface RulePeekProps {
  active: ActiveRulePeek;
  rule: SpecRule | undefined;
  onClose: (source?: PopoverCloseSource) => void;
  onOpenAllRules: (id: string) => void;
}

export function RulePeek({
  active,
  rule,
  onClose,
  onOpenAllRules,
}: RulePeekProps) {
  const badge = rule ? (
    <swc-badge size="s" variant={severityVariant(rule.severity)} subtle>
      {severityLabel(rule.severity)}
    </swc-badge>
  ) : null;

  const body = rule ? (
    <>
      <p className={c.rulePeekName}>{rule.name}</p>
      <p className={c.rulePeekAssert}>{rule.assert.trim()}</p>
      <p className={c.rulePeekMeta}>
        <span>{rule.category}</span>
        {rule.introducedIn ? (
          <span>Introduced in {rule.introducedIn}</span>
        ) : null}
      </p>
      <div className={c.rulePeekActions}>
        <button
          type="button"
          className={s.textButton}
          onClick={() => onOpenAllRules(rule.id)}
        >
          Open in all rules
        </button>
      </div>
    </>
  ) : (
    <p className={c.rulePeekAssert}>
      No catalog entry was found for {active.id}.
    </p>
  );

  return (
    <ResponsivePopover
      anchor={active.anchor}
      anchorKey={active.id}
      accessibleLabel={active.id}
      placement="bottom-start"
      popoverClassName={c.rulePopoverHost}
      modalTitle={active.id}
      modalTitleClassName={s.mono}
      modalHeaderMeta={badge}
      modalDataAttrs={{ "data-site-rule-peek": active.id }}
      restoreFocusTo={active.anchor}
      onClose={onClose}
      renderModalContent={() => <div className={c.ruleModalBody}>{body}</div>}
      renderPopoverContent={() => (
        <div className={c.rulePopover} data-site-rule-peek={active.id}>
          <div className={c.rulePeekHead}>
            <span className={c.rulePeekId}>{active.id}</span>
            {badge}
          </div>
          {body}
        </div>
      )}
    />
  );
}
