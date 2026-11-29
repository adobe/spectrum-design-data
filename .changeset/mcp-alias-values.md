---
"@adobe/design-data-agent-mcp": minor
---

`query_tokens` and `suggest_token` now show the final value of alias tokens in the default
modes, so agents no longer chain `query uuid=` calls. Pass `view: "full"` to also get the
alias `chain`.
