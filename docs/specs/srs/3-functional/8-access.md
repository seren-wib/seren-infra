### 3.8 운영 접근

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-48 | 운영자는 tailnet에 붙은 운영자 노트북에서 Tailscale을 거쳐 kube-apiserver 6443으로 `kubectl`을 쓴다. | tailnet에 붙은 운영자 노트북에서 `kubectl get nodes`가 성공하고, 그 노트북을 tailnet에서 끊으면 같은 명령이 연결되지 않는다. |
| FR-49 | 운영자는 노드에 Tailscale을 거쳐서만 원격 접속한다. | tailnet에 붙은 기기에서 노드 SSH 접속이 되고, 노드의 공인 주소로는 SSH가 연결되지 않는다 (NFR-1, NFR-2). |
