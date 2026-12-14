---
"@adobe/design-data-spec": minor
---

Add an optional `lifecycle.moves` to token and component records.

An array of move records (`direction` promote or demote, `from`, `to`, `version`, `proposal`, and
optional `date`, `decidedBy`, `evidence`, `comment`), as described in the artifact moves chapter.
One shared `moves` definition in `token.schema.json` serves both schemas. Additive: records without
`lifecycle.moves` validate as before.
