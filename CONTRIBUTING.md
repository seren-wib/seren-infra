# Contributing

## Where a change goes

| Change | Goes to |
| --- | --- |
| Scope, schedule, cost, risk | `docs/specs/spmp/` (decision in `8-decisions.md`) |
| Requirement (`DR`, `FR`, `NFR`, `UC`) | `docs/specs/srs/` (policy in `7-decisions.md`) |
| Design or technical choice | `docs/specs/sdd/` (reason in `12-rationale.md`) |
| Test, CI, rehearsal or acceptance plan | `docs/specs/stp/` |
| Environments, installation and deploy steps | `docs/specs/sip/` |
| Routine work, change requests, incident procedures | `docs/specs/smp/` |
| System architecture picture | `docs/images/system-architecture.drawio.svg` |
| Something only one project uses (its build, its content, its Cache Rules) | That project's repo. This repo holds what every project shares. |

## Documentation

- The Markdown in `docs/specs/` is the source of truth: one folder per document, one file
  per numbered section. Start from [docs/specs/README.md](docs/specs/README.md).
- Requirement IDs are never renumbered or reused. A dropped requirement stays with
  "(삭제, date, reason)".
- A later change keeps the old wording next to the new one, with its date.
- `docs-sync` builds each stage document with
  [build-docs.mjs](.github/scripts/build-docs.mjs) and overwrites its Google Doc once
  `.github/google-docs.json` maps each document to its Doc. Until then it only builds the
  HTML as a run artifact. Never edit those Google Docs.

## Language

- Code, comments, commit messages, issue and pull request titles and bodies, config files,
  `README.md`, `CLAUDE.md` and this file are in English.
- Stage documents in `docs/specs/` are in Korean.

## Do not commit

This is a public repository.

- Secrets, tokens, keys, kubeconfig files, `.env` files, unencrypted Secret manifests and
  age private keys.
- Hostnames, IP addresses, tailnet addresses, tunnel IDs, account IDs and operator runbooks.
