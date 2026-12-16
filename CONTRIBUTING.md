# Contributing to Web BPM

Thanks for your interest in contributing! This project is a realtime BPM tracker built for live musicians, and we welcome improvements of all kinds.

## Making changes

1. Fork and clone the repo, then follow [Getting Started](README.md#getting-started)
2. Create a branch from `main`
3. Make your changes, with tests beside the code they cover
4. Run the [checks](README.md#check). CI runs the same ones
5. Open a pull request against `main`

Reviewers also use [CODING_STANDARDS.md](CODING_STANDARDS.md).

## Commit Conventions

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add target BPM input field
fix: prevent audio context from leaking on unmount
docs: update browser compatibility table
chore: bump idb to 8.0.3
```

Prefix types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `style`, `perf`.

## Pull Requests

- Keep PRs focused — one feature or fix per PR
- Include a description of what changed and why
- If your PR includes UI changes, include a screenshot or screen recording

## Reporting Issues

Open an issue on [GitHub Issues](https://github.com/mckelveygreg/web-bpm/issues). Include:

- What you expected to happen
- What actually happened
- Browser + OS version
- Steps to reproduce

## License

By contributing, you agree that your contributions will be licensed under the [GPL-3.0 License](LICENSE).
