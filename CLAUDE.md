# seren-infra

Kubernetes (kubeadm) cluster for the seren-wib projects: one GCP VM as the control plane, homelab worker nodes joined over Tailscale, visitor traffic through Cloudflare Tunnel, GitOps with Argo CD and SOPS + age. Stage documents live in `docs/specs/` (project-docs layout). Read `docs/specs/README.md` first, then only the files you need; find a requirement with `grep -rn "FR-12" docs/specs`.

| Document | Folder | Google Docs |
| --- | --- | --- |
| Project plan (SPMP) | `docs/specs/spmp/` | [Docs](https://docs.google.com/document/d/1w-F4-2speX5EdQvcQ5kxhEETOMW0FFCSJceNX0n8EBo/edit) |
| Requirements (SRS) | `docs/specs/srs/` | [Docs](https://docs.google.com/document/d/1nPV8rzFeuULTaM9shlBd0Cha8CgZ7akYndyVVLclJdM/edit) |
| Design (SDD) | `docs/specs/sdd/` | [Docs](https://docs.google.com/document/d/1EvInOu4HD53x1tSdN-zT_yDj-tyvDaHgY4Oyq5Satsk/edit) |
| Test plan (STP) | `docs/specs/stp/` | [Docs](https://docs.google.com/document/d/16jXyk_p-YMkuNNwNZsP8iUA3nUEAZ-00O_wZGP2QOuY/edit) |
| Installation plan (SIP) | `docs/specs/sip/` | [Docs](https://docs.google.com/document/d/1kl7p4QIgMbx7XdvVhgg25ouxbC_pZ776WCDGXSY63T0/edit) |
| Maintenance plan (SMP) | `docs/specs/smp/` | [Docs](https://docs.google.com/document/d/1x8F_uqiihAdnw7PwWtxT0Q7ILgoKpciKZmyBTxsja_M/edit) |

Drive folder: `projects-docs/seren-infra`.

- Documents are written in this order, each confirmed before the next: SPMP, SRS, SDD + STP, SIP and SMP. No cluster configuration is committed before the SRS and SDD are confirmed.
- Requirement IDs start at `DR-1`, `FR-1`, `NFR-1`, `UC-1` in this repo. A requirement moved from another repo takes a new number here and keeps one line naming where it came from, for example "(2026-11-29 kibotos-blog FR-238에서 옮김)".
- Public repo: no hostnames, IP addresses, tailnet addresses, tunnel IDs, account IDs, secrets or operator runbooks in commits. Secret names in SOPS files are plaintext, so they carry no sensitive information either.
