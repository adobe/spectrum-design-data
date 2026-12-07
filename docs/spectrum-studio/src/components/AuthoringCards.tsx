// Copyright 2026 Adobe. All rights reserved.
import {
  ActionMenu,
  Breadcrumb,
  Breadcrumbs,
  Card,
  CardPreview,
  CardView,
  Content,
  MenuItem,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authoringCardGrid } from "./authoringCardGrid";

const cardViewStyles = style({ flexGrow: 1, minHeight: 0, minWidth: 0 });

/** Breadcrumbs for a drill-in page: the landing page, then the open item. */
export function AuthoringBreadcrumbs({
  root,
  current,
  onBack,
}: {
  root: string;
  current: string;
  onBack: () => void;
}) {
  return (
    <Breadcrumbs
      aria-label={`${root} navigation`}
      size="M"
      onAction={(key) => {
        if (key === "root") onBack();
      }}
    >
      <Breadcrumb id="root">{root}</Breadcrumb>
      <Breadcrumb id="current">{current}</Breadcrumb>
    </Breadcrumbs>
  );
}

export interface AuthoringCard {
  id: string;
  title: string;
  description?: string;
  preview: ReactNode;
  /** Menu actions, such as Delete, shown in the card's action menu. */
  actions?: { id: string; label: string; onAction: () => void }[];
}

/** Landing-page cards for Foundations, Structures and Styles. */
export function AuthoringCardView({
  label,
  cards,
  onOpen,
  focusId,
  onFocused,
}: {
  label: string;
  cards: readonly AuthoringCard[];
  onOpen: (id: string) => void;
  /** Card to focus after returning from its drill-in page. */
  focusId?: string | null;
  onFocused?: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    setAvailable(element.clientWidth);
    const observer = new ResizeObserver(() =>
      setAvailable(element.clientWidth),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const grid = authoringCardGrid(available);
  useEffect(() => {
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      container.current
        ?.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusId)}"]`)
        ?.focus();
      onFocused?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, onFocused]);
  return (
    <div className="authoringCardView" ref={container}>
      <CardView
        aria-label={label}
        items={cards}
        // XL sets the grid's width limits; each Card stays size M.
        size="XL"
        styles={cardViewStyles}
        UNSAFE_style={{
          width: grid.width,
          marginInlineStart: -grid.inlineInset,
          marginBlock: -grid.blockInset,
        }}
        onAction={(key) => onOpen(String(key))}
      >
        {(card) => (
          <Card id={card.id} textValue={card.title} size="M">
            <CardPreview>{card.preview}</CardPreview>
            <Content>
              <Text slot="title">{card.title}</Text>
              {card.actions?.length ? (
                <ActionMenu
                  aria-label={`${card.title} actions`}
                  onAction={(key) =>
                    card.actions
                      ?.find((action) => action.id === key)
                      ?.onAction()
                  }
                >
                  {card.actions.map((action) => (
                    <MenuItem key={action.id} id={action.id}>
                      {action.label}
                    </MenuItem>
                  ))}
                </ActionMenu>
              ) : null}
              {card.description && (
                <Text slot="description">{card.description}</Text>
              )}
            </Content>
          </Card>
        )}
      </CardView>
    </div>
  );
}
