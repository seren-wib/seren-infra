### 4.8 운영 접근 (FR-48, FR-49)

| 항목 | 내용 |
| --- | --- |
| 책임 | 운영자가 Tailscale로만 kube-apiserver, Argo CD, Grafana, 노드 SSH에 닿게 한다. 노드의 공인 주소에는 열린 포트가 없다 |
| 제공 인터페이스 | kube-apiserver 6443, 노드 SSH 22(둘 다 Tailscale 주소에서만), Tailscale ACL. FR-48, FR-49 |
| 의존 | cluster와 노드(Tailscale을 노드 기본 설정에서 깐다) |
| 구현 모듈 | `bootstrap/node/setup.sh`(Tailscale, 방화벽), Tailscale ACL(tailnet 관리 화면, 레포 밖. 규칙 모양만 아래에), Google Cloud firewall rule과 AWS security group(레포 밖) |

#### 4.8.1 구성

Tailscale ACL의 모양이다. tag 이름만 쓰고 주소와 기기 이름은 레포에 없다.

```jsonc
{
  "tagOwners": { "tag:k8s-node": ["autogroup:admin"] },
  "acls": [
    // 노드끼리: kubelet, etcd 없음(stacked, control plane 하나), Cilium VXLAN 8472/udp, Hubble, NodePort 없음
    { "action": "accept", "src": ["tag:k8s-node"], "dst": ["tag:k8s-node:*"] },
    // 운영자 기기 → 노드: kube-apiserver, SSH
    { "action": "accept", "src": ["autogroup:owner", "autogroup:admin"], "dst": ["tag:k8s-node:6443,22"] }
  ]
}
```

- 노드끼리는 모든 포트를 연다. Cilium VXLAN, kubelet 10250, Hubble, metric 포트가 노드 사이를 오가고, 바깥에서는 Tailscale 자체가 막는다. 포트를 하나씩 좁히는 것은 노드가 늘 때 다시 본다.
- 운영자 기기는 tailnet Owner와 Admin 계정의 기기다. 다른 사람 기기가 tailnet에 들어오면 `autogroup:owner`, `autogroup:admin` 대신 운영자 tag를 둔다. (2026-11-30 변경. 이전에는 `src`가 `autogroup:admin` 하나였고 "운영자 기기는 tailnet 관리자 계정의 기기다"였다. 이유는 12.1)
- 위 모양은 cluster 몫이다. 실제 정책 파일에 있는 다른 기기의 규칙(ACL, Tailscale SSH)은 이 모양 밖이고 이 규칙을 넣으며 지우지 않는다.
- 실제 정책 파일의 `tests` 절이 운영자 → 노드 6443·22 허용과 10250 차단, 노드 → 노드 10250 허용, 노드에서 cluster 밖 서버 기기로 나가는 22 차단, 원래 있던 운영자 접속의 유지를 검사한다. 하나라도 실패하면 Tailscale이 저장을 거부한다.

#### 4.8.2 kubectl (FR-48)

- 경로: 운영자 노트북 → Tailscale → `<고정 DNS 이름>:6443`.
- 처리: endpoint DNS 이름은 control plane VM의 Tailscale 주소를 가리킨다. kube-apiserver 인증서의 SAN에 그 이름이 들어 있다. kubeconfig는 운영자 노트북에만 있고 레포에 없다.
- 오류: 노트북이 tailnet에서 빠지면 이름은 풀려도 주소에 닿지 않는다.
- Argo CD UI(`argocd-server`)와 Grafana는 `kubectl port-forward`로 연다. LoadBalancer나 HTTPRoute로 내지 않는다.

#### 4.8.3 노드 SSH와 공인 주소 (FR-49, NFR-1, NFR-2)

- homelab: 공유기 포트 포워딩 없음. 노드 sshd는 `ListenAddress`를 Tailscale 주소로만 둔다.
- Google Cloud: VPC firewall rule에 `0.0.0.0/0` 허용 ingress가 없다(기본 `default-allow-ssh` 같은 규칙을 지운다). Tailscale은 나가는 연결만 쓴다. Tailscale이 끊겼을 때의 비상 길은 직렬 콘솔이다(SRS 7.1).
- Google Cloud control plane VM의 첫 접속: VM이 tailnet에 붙기 전에는 Tailscale로 들어갈 수 없으므로, join하는 동안만 IAP TCP forwarding용 ingress rule 하나(tcp:22, source는 Google 문서가 정한 IAP 대역)를 두고 운영자 PC에서 `gcloud compute start-iap-tunnel`로 터널을 열고 OpenSSH로 들어간다(2026-11-30 변경. 이전에는 `gcloud compute ssh --tunnel-through-iap`이었다. `compute ssh`는 SSH 키를 project metadata에 올릴 수 있어 그 프로젝트의 다른 VM에도 키가 걸린다). rule 대상은 target tag로 그 VM 하나이고, SSH 공개 키는 그 VM의 instance metadata에만 둔다. tailnet으로 SSH가 되는 것을 본 뒤 그 rule을 지운다. rule이 있는 동안에도 `0.0.0.0/0` 허용은 없고, NFR-2 확인은 rule을 지운 뒤에 한다 (SIP 3.2의 8, 12.1). (2026-11-30 추가)
- AWS: security group에 ingress 규칙이 없다.
- 확인은 SIP의 설치 테스트(포트 스캔, 12.2)다.
