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

## Workflow: GitHub Flow

1. Open an issue for the work, or pick up an existing one. A one-line fix nobody else needs
   to know about (a typo, one link) can go straight to a pull request.
2. Branch off `main`. Branch names start with the kind of work and describe it:
   `docs/…`, `feat/…`, `fix/…` ([STP 7](docs/specs/stp/7-ci.md)).
3. Open a pull request that links the issue (`Fixes #N`, or `Part of #N` when the issue
   spans several pull requests).
4. Merge with a merge commit into `main`, then delete the branch.

- Keep branches short-lived: one task per pull request, merged before the next one opens.
  Documentation-only pull requests that touch different files may be open together; the
  later one states the merge order.
- Never push directly to `main`. The one planned exception is the Argo CD Image Updater,
  which commits image tag changes to `main` itself ([SDD 4.5.5](docs/specs/sdd/4-components/5-gitops.md)).
- No cluster configuration is committed before the SRS and SDD are confirmed (both are).

## Pull requests

- A pull request is required for every change to `main`, and the developer approves each
  merge.
- The `main` ruleset requires the `unit`, `sops`, `manifests` and `cluster` checks on a branch
  that is up to date with `main`. [STP 7](docs/specs/stp/7-ci.md) also plans `secrets` and
  `cidr`; they have no job yet.
- Fill in the "Remaining work and temporary measures" section of the
  [pull request template](.github/pull_request_template.md), or write "None". A pull request
  opened from the command line keeps the same section.
- The PR title follows the commit message format below. The body cites the requirement IDs
  it touches (`FR-22`, `NFR-19`).

## Commit messages

Conventional Commits format:

```
<type>(<scope>): <summary>
```

- `type` is one of: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`
- `scope`: the only area that exists today is the `docs-sync` workflow. Scopes for
  `bootstrap`, `platform`, `charts`, `projects`, `workers`, `cloudflare` and `tools` are
  added when those folders are created (not implemented yet). Omit the scope for
  `docs/`, root files or changes touching several areas.
- `summary`: English, imperative verb, lowercase, no trailing period.
- Implementation follows TDD: a failing `test` commit, then `feat`, then `refactor`
  ([STP 1](docs/specs/stp/1-strategy.md)).

Examples:

```
docs: record the endpoint DNS record as created
chore: normalize line endings to LF with .gitattributes
ci(docs-sync): render Mermaid blocks before building
```

## CI and deploy

- `docs-sync` ([docs-sync.yml](.github/workflows/docs-sync.yml)) runs on a push to `main` that
  changes `docs/specs/**`, `docs/images/**` or `.github/google-docs.json`, and on manual
  dispatch. It renders Mermaid and SVG images, builds each stage document and overwrites its
  Google Doc.
- Nothing deploys automatically. The planned `check.yml` (checks) and `worker-deploy.yml`
  (maintenance Worker deploy) are not implemented yet ([STP 7](docs/specs/stp/7-ci.md)).
  Once the cluster exists, Argo CD applies `main` to it ([SIP 2](docs/specs/sip/2-deployment.md)).

## Documentation

- The Markdown in `docs/specs/` is the source of truth: one folder per document, one file
  per numbered section. Start from [docs/specs/README.md](docs/specs/README.md).
- Requirement IDs are never renumbered or reused. A dropped requirement stays with
  "(삭제, date, reason)". A requirement moved from another repo takes a new number here
  and names where it came from.
- A later change keeps the old wording next to the new one, with its date.
- `docs-sync` builds each stage document with
  [build-docs.mjs](.github/scripts/build-docs.mjs) and overwrites its Google Doc (IDs in
  [google-docs.json](.github/google-docs.json)). Never edit those Google Docs.

## Language

- Code, comments, commit messages, issue and pull request titles and bodies, config files,
  `README.md`, `CLAUDE.md` and this file are in English.
- Stage documents in `docs/specs/` are in Korean.

## Do not commit

This is a public repository.

- Secrets, tokens, keys, kubeconfig files, `.env` files, unencrypted Secret manifests and
  age private keys.
- Hostnames, IP addresses, tailnet addresses, tunnel IDs, account IDs and operator runbooks.
  Operator-only values belong in the private operator notes, not in documents.
- Filled-in copies of templated config (for example the `envsubst` output of
  `bootstrap/kubeadm/init.yaml`).
