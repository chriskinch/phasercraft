# Acceptance tests

Executable specs, owned by the maintainer. One Given/When/Then scenario per test,
written in game terms (no selectors or internals in the scenario text).

- New scenarios land first, failing, in their own PR. Build PRs make them pass and
  never edit this folder.
- Any PR that changes this folder fails the `acceptance-guard` check until the
  maintainer adds the `spec-approved` label. A later push that touches it again
  removes the label.
- Claude sessions are denied edits here by `.claude/settings.json`.
