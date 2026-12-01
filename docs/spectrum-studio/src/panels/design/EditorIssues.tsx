// Copyright 2026 Adobe. All rights reserved.
import { Content, Heading, InlineAlert } from "@react-spectrum/s2";

export interface EditorIssuesProps {
  heading: string;
  /** Plain-language messages; duplicates are shown once. Renders nothing when empty. */
  issues: readonly string[];
  variant?: "negative" | "notice";
}

/** The InlineAlert every Objects editor uses to explain what needs repair. */
export function EditorIssues({
  heading,
  issues,
  variant = "negative",
}: EditorIssuesProps) {
  const messages = [...new Set(issues.filter((issue) => issue.trim()))];
  if (!messages.length) return null;
  return (
    <InlineAlert variant={variant}>
      <Heading>{heading}</Heading>
      <Content>{messages.join(" ")}</Content>
    </InlineAlert>
  );
}
