# Issue model routing

Read before creating or routing implementation issues. This is the shared routing
policy for the Claude agent definitions in this directory.

Issues labelled `model:opus` (shared systems, cross-cutting
changes) are implemented by the `systems-implementer` agent (Opus) and QA-reviewed on
Opus; all other issues go to `spell-implementer` (Sonnet). Agent files live in
[agents/](agents/). Label new issues when they are created; when unsure, label
`model:opus`.
