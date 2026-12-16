# Domain docs

This repo is single-context:

- **`GLOSSARY.md`** (repo root): the project's vocabulary.
- **`docs/adr/`**: one file per decision.

Before exploring, read the glossary and the ADRs that touch your area. Either may not exist yet: proceed silently, since `/domain-modeling` creates them when a term or decision is settled.

## Vocabulary

Name domain concepts (issue titles, refactor proposals, hypotheses, test names) with the glossary's terms. A concept it lacks means either you are inventing language, so reconsider, or there is a real gap, so note it for `/domain-modeling`.

## ADR conflicts

Surface a contradiction with an ADR explicitly:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
