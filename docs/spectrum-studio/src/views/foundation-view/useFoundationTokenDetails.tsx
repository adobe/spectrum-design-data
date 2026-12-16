// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { browserTokensAtom } from "../../features/tokens/browserState";
import type { BrowserToken } from "../../features/tokens/browserModel";
import { tokenNameIndex } from "../../features/tokens/tokenNameIndex";
import { TokenInspectorContainer } from "../../panels/tokens/TokenInspectorContainer";

/** Finds tokens by name and opens the Tokens page details dialog for them. */
export function useFoundationTokenDetails() {
  const tokens = useAtomValue(browserTokensAtom);
  const index = useMemo(() => tokenNameIndex(tokens), [tokens]);
  const [openId, setOpenId] = useState<string | null>(null);
  const find = useCallback(
    (name: string): BrowserToken | undefined => index.get(name),
    [index],
  );
  const open = useCallback(
    (name: string) => {
      const token = index.get(name);
      if (token) setOpenId(token.id);
    },
    [index],
  );
  const dialog = openId ? (
    <TokenInspectorContainer
      key={openId}
      id={openId}
      onClose={() => setOpenId(null)}
      onOpenToken={setOpenId}
    />
  ) : null;
  return { find, open, dialog };
}
