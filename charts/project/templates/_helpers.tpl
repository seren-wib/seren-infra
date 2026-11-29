{{/*
Deny-all, kube-dns and egressTo policies for one namespace (FR-9, FR-10).
The project namespace and its build namespace (NFR-26) both start from this.
Takes a dict: ns, egressTo.
*/}}
{{- define "project.egressPolicies" -}}
# Deny everything in and out (FR-9, FR-10).
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: {{ .ns }}
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
# Only kube-dns on 53 goes out (FR-10).
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns
  namespace: {{ .ns }}
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              k8s-app: kube-dns
      ports:
        - port: 53
          protocol: UDP
        - port: 53
          protocol: TCP
{{- $cidrs := list }}
{{- $fqdns := list }}
{{- range .egressTo }}
{{- if .cidr }}{{ $cidrs = append $cidrs .cidr }}{{ end }}
{{- if .fqdn }}{{ $fqdns = append $fqdns .fqdn }}{{ end }}
{{- end }}
{{- if $cidrs }}
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-egress-cidr
  namespace: {{ .ns }}
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        {{- range $cidrs }}
        - ipBlock:
            cidr: {{ . }}
        {{- end }}
{{- end }}
{{- if $fqdns }}
---
# FQDN egress needs the DNS proxy to see lookups, so this policy also carries a DNS rule.
apiVersion: cilium.io/v2
kind: CiliumNetworkPolicy
metadata:
  name: allow-egress-fqdn
  namespace: {{ .ns }}
spec:
  endpointSelector: {}
  egress:
    - toEndpoints:
        - matchLabels:
            k8s:io.kubernetes.pod.namespace: kube-system
            k8s-app: kube-dns
      toPorts:
        - ports:
            - port: "53"
              protocol: ANY
          rules:
            dns:
              - matchPattern: "*"
    - toFQDNs:
        {{- range $fqdns }}
        {{- if contains "*" . }}
        - matchPattern: {{ . | quote }}
        {{- else }}
        - matchName: {{ . | quote }}
        {{- end }}
        {{- end }}
{{- end }}
{{- end }}
