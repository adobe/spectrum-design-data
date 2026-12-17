// Copyright 2026 Adobe. All rights reserved.
import { Fragment, type ReactNode } from "react";
import { ExternalLink } from "./ExternalLink";

// Renders the inline Markdown that appears in short upstream snippets: **bold**, `code`, and
// [links](https://…). Anything else stays plain text.
export function InlineMarkdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:[^)]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    if (match[1] !== undefined)
      out.push(<strong key={match.index}>{match[1]}</strong>);
    else if (match[2] !== undefined)
      out.push(<code key={match.index}>{match[2]}</code>);
    else
      out.push(
        <ExternalLink key={match.index} href={match[4]}>
          {match[3]}
        </ExternalLink>,
      );
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <Fragment>{out}</Fragment>;
}
