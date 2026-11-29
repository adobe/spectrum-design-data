---
"@adobe/design-data-agent-mcp": minor
---

`query_tokens` and `suggest_token` now show the own resolved value of alias tokens, so agents no
longer chain `query uuid=` calls. A dark token shows its dark value; modes it does not name use
the defaults. Composite values are not shown. Pass `view: "full"` to also get the alias `chain`.
`query_tokens` no longer repeats `$schema` and `uuid` in `raw` or returns `schemaUrl`, and
`suggest_token` no longer returns the `file` path, so output is smaller than before.
