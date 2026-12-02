# seren-infra

**[Why](#why)** | **[Status](#status)** | **[How it works](#how-it-works)** | **[Repository layout](#repository-layout)** | **[Documents](#documents)** | **[Contribution](#contribution)**

seren-infra is **one Kubernetes cluster for the seren-wib projects** (the blog kibotos-blog, and Stairno later). It runs **upstream Kubernetes built with kubeadm**. **One Google Cloud VM in Seoul is the control plane only**, and **homelab computers join as worker nodes over Tailscale**. Visitors come in through **Cloudflare Tunnel**, so no router port is opened. Everything after the bootstrap is applied by **Argo CD** from this repository, and secrets are encrypted with **SOPS + age**. Implementation orders 1 through 5 are live, serving kibotos-blog with automated GitOps deployments.

[![check](https://github.com/seren-wib/seren-infra/actions/workflows/check.yml/badge.svg)](https://github.com/seren-wib/seren-infra/actions/workflows/check.yml)
[![release](https://img.shields.io/github/v/release/seren-wib/seren-infra)](https://github.com/seren-wib/seren-infra/releases)
[![docs-sync](https://github.com/seren-wib/seren-infra/actions/workflows/docs-sync.yml/badge.svg)](https://github.com/seren-wib/seren-infra/actions/workflows/docs-sync.yml)
![status](https://img.shields.io/badge/status-live-brightgreen)
![Kubernetes](https://img.shields.io/badge/Kubernetes-kubeadm-326CE5?logo=kubernetes&logoColor=white)
![Cilium](https://img.shields.io/badge/CNI-Cilium-F8C517?logo=cilium&logoColor=black)
![Argo CD](https://img.shields.io/badge/GitOps-Argo%20CD-EF7B4D?logo=argo&logoColor=white)

![Tailscale](https://img.shields.io/badge/overlay-Tailscale-242424?logo=tailscale&logoColor=white)
![Cloudflare](https://img.shields.io/badge/edge-Cloudflare%20Tunnel-F38020?logo=cloudflare&logoColor=white)
![Google Cloud](https://img.shields.io/badge/control%20plane-Google%20Cloud-4285F4?logo=googlecloud&logoColor=white)

## Updates

- [2026/12/02] **v0.1.0, automated SemVer releases and Tailscale pod-CIDR fix.** Added SemVer git tagging and GitHub Releases on `main` ([#122](https://github.com/seren-wib/seren-infra/pull/122)), dropped Tailscale UDP 41641 to the pod CIDR in `ufw` `before.rules` so peers never switch onto the Cilium tunnel ([#120](https://github.com/seren-wib/seren-infra/pull/120), 0 pod-CIDR switches over 51m vs 1,098/1,377 over 48h before), and deduplicated failed Job alerts with poll retries ([#118](https://github.com/seren-wib/seren-infra/pull/118)).
- [2026/12/01] **Automated blog deployments live.** Pushes to `kibotos-blog` `main` trigger the 5-minute `blog-build-poll` job, push to GHCR, write back through Argo CD Image Updater, and sync via Argo CD ([#110](https://github.com/seren-wib/seren-infra/pull/110), [#112](https://github.com/seren-wib/seren-infra/pull/112); measured end-to-end: 10m 01s and 13m 25s).
- [2026/11/30] **Implementation orders 1 through 5 live.** Bootstrapped the control plane VM and homelab worker node with Cilium, deployed Argo CD + KSOPS + Image Updater, configured Cloudflare Tunnel + Cilium Gateway + shared maintenance Worker, enabled monitoring + Velero + rclone content backup (808/808 files matched), and moved kibotos-blog onto the cluster.
- [2026/11/30] **External preparation started.** The control plane VM exists in Seoul and has joined the tailnet. The tailnet policy ([#20](https://github.com/seren-wib/seren-infra/pull/20)) and the endpoint DNS record ([#27](https://github.com/seren-wib/seren-infra/pull/27)) are in place. The spike leftovers on the homelab laptop are removed ([#26](https://github.com/seren-wib/seren-infra/pull/26)). The Cloudflare spike resources are still there.
- [2026/11/30] **Maintenance page requirements moved in from kibotos-blog.** The page is now shared by every project ([#22](https://github.com/seren-wib/seren-infra/pull/22)).
- [2026/11/30] **All six stage documents merged.** The SDD and STP ([#12](https://github.com/seren-wib/seren-infra/pull/12), [#14](https://github.com/seren-wib/seren-infra/pull/14)) and the SIP and SMP ([#18](https://github.com/seren-wib/seren-infra/pull/18)) went in.
- [2026/11/29] **Plan and requirements merged.** The SPMP ([#6](https://github.com/seren-wib/seren-infra/pull/6)) and SRS ([#10](https://github.com/seren-wib/seren-infra/pull/10)) went in, along with the system architecture diagram ([#2](https://github.com/seren-wib/seren-infra/pull/2)).

## Star History

<a href="https://www.star-history.com/#seren-wib/seren-infra&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=seren-wib/seren-infra&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=seren-wib/seren-infra&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=seren-wib/seren-infra&type=Date" />
 </picture>
</a>

## Table of Contents

- [Why](#why)
- [Status](#status)
- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Documents](#documents)
- [Contribution](#contribution)
- [License](#license)

## Why

- **Each project used to carry its own server work.** kibotos-blog had its own node scripts, Tunnel and failover plan. With one shared cluster, a project only states what it needs (port, hostname, backup folder) through a workload contract. The cluster side lives here.
- **Homelab hardware is cheap but not reachable from outside.** Nodes join over Tailscale, and visitors arrive through an outbound Cloudflare Tunnel. No router port is opened (NFR-1), and the cloud VMs accept no inbound connections from the internet (NFR-2).
- **A control plane at home goes down with the house.** The control plane runs on a small Google Cloud VM. Workloads already running keep serving if it stops (NFR-9).
- **Hand-made servers drift.** After the bootstrap, every change is a pull request that Argo CD applies (DR-1). An empty cluster can be rebuilt from this repository, the age key and the last Velero backup (NFR-17).

## Status

Implementation orders 1 through 5 are live as of 2026-12-02, serving kibotos-blog with automated GitOps deployments.

| Step (SPMP 3) | Contents | State |
| --- | --- | --- |
| Stage documents | SPMP, SRS, SDD, STP, SIP, SMP | Merged |
| External preparation (SIP 3) | Google Cloud project and control plane VM, tailnet policy, endpoint DNS record, homelab spike cleanup | Done (Cloudflare spike cleanup remaining) |
| Implementation order 1 | control plane VM, `kubeadm init`, homelab worker join, Cilium | Done |
| 2 | Argo CD, SOPS + age, namespace template | Done |
| 3 | `cloudflared`, Gateway, maintenance Worker, zone settings | Done |
| 4 | monitoring, Velero, content backup | Done |
| 5 | move kibotos-blog onto the cluster | Done |
| 6 | Stairno, Google Cloud and AWS worker nodes | Planned |

> [!IMPORTANT]
> This is a public repository. Hostnames, IP addresses, tailnet addresses, tunnel IDs, account IDs and secrets never go into it, not even in documents. Operator-only values are kept outside the repository.

## How it works

<p align="center"><img src="docs/images/system-architecture.drawio.svg" alt="System architecture: visitors reach Cloudflare edge and the shared maintenance Worker, go through Cloudflare Tunnel to cloudflared inside the cluster and the Gateway, and reach Pods on homelab worker nodes. A Google Cloud VM runs only the control plane, Argo CD applies this repository, and monitoring and backups run in the cluster." width="860"></p>

A visitor request takes this path. The control plane is not on it.

```mermaid
flowchart LR
  V[Visitor] --> E[Cloudflare edge]
  E --> W[Maintenance Worker]
  W --> T[Cloudflare Tunnel]
  T --> C[cloudflared Pods]
  C --> G[Gateway API]
  G --> P[Project Pods on worker nodes]
```

A few details:

- **Nodes:** the kubelet node IP is the node's Tailscale address. Cilium runs with an MTU below the Tailscale MTU (SDD 4.1, 4.2).
- **Operator access:** `kubectl` and SSH reach the nodes only over the tailnet. The kube-apiserver is not exposed publicly (FR-48, FR-49).
- **Projects:** each project gets a namespace from one Helm chart, with default-deny network policies and quotas. Adding a folder under `projects/` creates its Argo CD Application (FR-8, FR-27).
- **Maintenance page:** when a project's origin cannot answer and the page is not in the edge cache, one shared Cloudflare Worker returns a 503 maintenance page (FR-22, FR-52).
- **Backups:** Velero writes cluster backups to a Cloud Storage bucket. An rclone CronJob copies the blog content to Google Drive (FR-43, FR-45).

Design details are in the [SDD](docs/specs/sdd/README.md).

## Repository layout

This is the planned layout from [SDD 2](docs/specs/sdd/2-directories.md), abridged (SDD 2 also lists `spikes/`, `.sops.yaml`, `package.json` and the planned workflows). Only `docs/` and `.github/` exist today.

```
bootstrap/    applied once by hand before Argo CD: kubeadm, node setup, Cilium, Argo CD
platform/     shared components applied by Argo CD: cloudflared, Gateway, monitoring, Velero, backup, storage
charts/       the project namespace Helm chart and its values schema
projects/     one folder per workload project: values, encrypted hostnames, manifests
workers/      the shared maintenance Worker and its per-project config
cloudflare/   zone default settings
tools/        check and release scripts (zone drift, CIDR overlap, SOPS, maintenance HTML, SemVer release)
tests/        unit, policy, rule and cluster tests
docs/         stage documents (docs/specs/) and images
.github/      CI, SemVer release, Worker deploy and docs-sync workflows
```

## Documents

The stage documents are written in Korean in [docs/specs/](docs/specs/README.md), which is the source of truth. Each one is copied one way to a Google Doc in the Drive folder [projects-docs/seren-infra](https://drive.google.com/drive/folders/1EMScYgi_HBPHhR4hkRyPrc4_UIWO8YLS) on every push to `main`.

| Document | Source | Google Docs |
| --- | --- | --- |
| Project plan (SPMP) | [docs/specs/spmp/](docs/specs/spmp/README.md) | [Docs](https://docs.google.com/document/d/1w-F4-2speX5EdQvcQ5kxhEETOMW0FFCSJceNX0n8EBo/edit) |
| Requirements (SRS) | [docs/specs/srs/](docs/specs/srs/README.md) | [Docs](https://docs.google.com/document/d/1nPV8rzFeuULTaM9shlBd0Cha8CgZ7akYndyVVLclJdM/edit) |
| Design (SDD) | [docs/specs/sdd/](docs/specs/sdd/README.md) | [Docs](https://docs.google.com/document/d/1EvInOu4HD53x1tSdN-zT_yDj-tyvDaHgY4Oyq5Satsk/edit) |
| Test plan (STP) | [docs/specs/stp/](docs/specs/stp/README.md) | [Docs](https://docs.google.com/document/d/16jXyk_p-YMkuNNwNZsP8iUA3nUEAZ-00O_wZGP2QOuY/edit) |
| Installation plan (SIP) | [docs/specs/sip/](docs/specs/sip/README.md) | [Docs](https://docs.google.com/document/d/1kl7p4QIgMbx7XdvVhgg25ouxbC_pZ776WCDGXSY63T0/edit) |
| Maintenance plan (SMP) | [docs/specs/smp/](docs/specs/smp/README.md) | [Docs](https://docs.google.com/document/d/1x8F_uqiihAdnw7PwWtxT0Q7ILgoKpciKZmyBTxsja_M/edit) |

Find a requirement with `grep -rn "FR-12" docs/specs`.

## Contribution

Reports of wrong facts in the documents (a version, a free-tier limit, a command that no longer works) are welcome as issues. The workflow, commit format and what must never be committed are in [CONTRIBUTING.md](CONTRIBUTING.md). If the setup is useful to you, a star helps.

## License

All rights reserved. This repository is public so the setup can be read; no license is granted to reuse it.
