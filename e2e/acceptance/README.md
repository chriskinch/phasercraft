# Acceptance tests

Executable specs, owned by the maintainer. One Given/When/Then scenario per test,
written in game terms (no selectors or internals in the scenario text).

- New scenarios land first, failing, in their own spec PR (agents may write it).
  Build PRs make them pass and never edit this folder.
- Any PR that changes this folder fails the `acceptance-guard` check until the
  maintainer adds the `spec-approved` label. A later push that changes the PR's
  own files here again removes the label; updating the branch from main doesn't.
- Agents never add the `spec-approved` label.
