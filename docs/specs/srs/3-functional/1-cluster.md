### 3.1 cluster와 노드

kibotos-blog의 노드 요구사항(그쪽 SRS 3.12 "노드", kibotos-blog FR-238 ~ kibotos-blog FR-241)은 노드마다 배포 명령을 돌리는 구조의 것이었다. 이 cluster에서는 노드를 붙이고 빼는 일이 kubeadm과 Kubernetes의 일로 바뀌어, 같은 목적의 요구사항을 새 번호로 다시 적는다. 원래 ID는 각 행에 적었다.

| ID | 요구사항 | 검증 |
| --- | --- | --- |
| FR-1 | control plane은 레포의 kubeadm 설정 파일 하나로 만든다. `controlPlaneEndpoint`는 IP 주소가 아니라 DNS 이름이다. | 빈 Ubuntu VM에서 그 파일로 `kubeadm init`을 돌리면 control plane 노드가 `Ready`이고, `kube-system/kubeadm-config` ConfigMap의 `controlPlaneEndpoint`가 IP 형식이 아니다. |
| FR-2 | control plane 노드는 `node-role.kubernetes.io/control-plane:NoSchedule` taint를 유지한다. | 노드의 taint에 그 값이 있고, toleration 없는 시험 Deployment를 replica 3으로 띄우면 3개 모두 worker node에 배치된다. |
| FR-3 | 운영자는 같은 절차로 worker node를 붙인다. homelab 컴퓨터, Google Cloud VM, AWS EC2 instance가 다르지 않다. 붙은 노드의 kubelet node IP는 그 노드의 Tailscale 주소다. (2026-11-29 kibotos-blog FR-239에서 옮김. 그쪽은 블로그 전용 노드 붙이기 명령이었다) | 절차 뒤 그 노드가 `Ready`이고, `InternalIP`가 100.64.0.0/10 안에 있다. |
| FR-4 | worker node는 붙을 때 provider label과 storage label을 받는다. provider label 값은 집, Google Cloud, AWS를 구분한다. label 이름과 값은 SDD에서 정한다. | `kubectl get nodes -L <provider label>,<storage label>`에서 모든 worker node의 두 칸이 비어 있지 않다. |
| FR-5 | 운영자는 worker node를 뺀다. 빼기 전에 그 노드의 Pod를 다른 노드로 옮기고(drain) 그 뒤 cluster에서 지운다. (2026-11-29 kibotos-blog FR-240에서 옮김) | drain 뒤 그 노드에 DaemonSet 것 말고 Pod가 0개이고, 지운 뒤 `kubectl get nodes`에 그 노드가 없다. |
| FR-6 | control plane VM의 machine type을 바꿔도 cluster는 그대로 이어진다. | VM을 멈추고 machine type을 바꿔 다시 켠 뒤 모든 노드가 `Ready`이고, `controlPlaneEndpoint`와 Argo CD Application 목록이 바꾸기 전과 같다. |
| FR-7 | workload가 StorageClass 이름으로 PVC를 만들면 volume이 붙는다. | 기본 StorageClass 이름으로 만든 PVC가 `Bound`이고, 그 PVC를 mount한 Pod가 쓴 파일이 Pod를 지웠다 다시 띄운 뒤에도 남아 있다. |
