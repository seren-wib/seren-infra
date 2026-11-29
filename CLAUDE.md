# seren-infra

Kubernetes (kubeadm) cluster for the seren-wib projects: one GCP VM as the control plane, homelab worker nodes joined over Tailscale, visitor traffic through Cloudflare Tunnel, GitOps with Argo CD and SOPS + age. Stage documents live in `docs/specs/` (project-docs layout). Read `docs/specs/README.md` first, then only the files you need; find a requirement with `grep -rn "FR-12" docs/specs`.

| Document | Folder | Google Docs |
| --- | --- | --- |
| Project plan (SPMP) | `docs/specs/spmp/` | not created yet |
| Requirements (SRS) | `docs/specs/srs/` | not created yet |
| Design (SDD) | `docs/specs/sdd/` | not created yet |
| Test plan (STP) | `docs/specs/stp/` | not created yet |
| Installation plan (SIP) | `docs/specs/sip/` | not created yet |
| Maintenance plan (SMP) | `docs/specs/smp/` | not created yet |

Drive folder: `projects-docs/seren-infra`.

- Documents are written in this order, each confirmed before the next: SPMP, SRS, SDD + STP, SIP and SMP. No cluster configuration is committed before the SRS and SDD are confirmed.
- Requirement IDs start at `DR-1`, `FR-1`, `NFR-1`, `UC-1` in this repo. A requirement moved from another repo takes a new number here and keeps one line naming where it came from, for example "(2026-11-29 kibotos-blog FR-238에서 옮김)".
- Public repo: no hostnames, IP addresses, tailnet addresses, tunnel IDs, account IDs, secrets or operator runbooks in commits. Secret names in SOPS files are plaintext, so they carry no sensitive information either.
