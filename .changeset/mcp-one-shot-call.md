---
"@adobe/design-data-mcp": minor
---

Add one-shot `call` and `list` commands to the `design-data-mcp` CLI.

- `list` prints the tool names; `call <tool> [json-args]` prints the tool result as JSON on stdout.
- Image results (PNG renders) are written to a file and the path is printed.
- An unknown tool or invalid arguments exit non-zero with a message on stderr.
- With no command the CLI still starts the stdio server.
