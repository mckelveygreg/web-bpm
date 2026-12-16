# Web BPM

## Agent skills

### Issue tracker

Specs and tickets live as GitHub issues in `mckelveygreg/web-bpm`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Checking a change

- **In a browser**: add the behaviour to `e2e/` and run `yarn test:browser`. It is headless and needs nobody to approve a preview.
- **Tempo tracking** (`src/tempo-tracker.ts`, `src/onset-envelope.ts`): run `yarn accuracy`, which CI can't. Recordings are private: keep their names and audio out of commits, issues and PRs.

## Reviewing

Standards: `CODING_STANDARDS.md`.
