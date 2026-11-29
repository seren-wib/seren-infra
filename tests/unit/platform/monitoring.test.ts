// SDD 4.6: kube-prometheus-stack, Pushgateway, alert rules and local-path storage. Alert behaviour is in tests/rules/.
import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

const docs = (path: string): any[] => parseAllDocuments(readRepoFile(path)).map((d) => d.toJS());
const doc = (path: string): any => parse(readRepoFile(path));
const onHomelab = { provider: "homelab" };

describe("platform/storage", () => {
  it("FR-7 makes local-path the default class on local-disk nodes under the storage partition", () => {
    const all = docs("platform/storage/local-path.yaml");
    const storageClass = all.find((d) => d.kind === "StorageClass");
    expect(storageClass.metadata.name).toBe("local-path");
    expect(storageClass.metadata.annotations["storageclass.kubernetes.io/is-default-class"]).toBe("true");
    expect(storageClass.volumeBindingMode).toBe("WaitForFirstConsumer");
    // Velero file system backup skips hostPath volumes and still reports Completed (FR-43, FR-44).
    expect(storageClass.metadata.annotations.defaultVolumeType).toBe("local");
    expect(storageClass.allowedTopologies).toEqual([{ matchLabelExpressions: [{ key: "storage", values: ["local-disk"] }] }]);
    const config = JSON.parse(all.find((d) => d.kind === "ConfigMap").data["config.json"]);
    expect(config.nodePathMap).toEqual([{ node: "DEFAULT_PATH_FOR_NON_LISTED_NODES", paths: ["/srv/local-path/volumes"] }]);
    for (const image of readRepoFile("platform/storage/local-path.yaml").matchAll(/image: (\S+)/g)) {
      expect(image[1]).toMatch(/:v?\d+\.\d+/);
    }
  });
});

describe("platform/monitoring", () => {
  it("FR-36 FR-38 keeps the stack on the homelab node with 15 days on a local-path volume", () => {
    const v = doc("platform/monitoring/values.yaml");
    const spec = v.prometheus.prometheusSpec;
    for (const selector of [spec.nodeSelector, v.alertmanager.alertmanagerSpec.nodeSelector, v.grafana.nodeSelector,
      v["kube-state-metrics"].nodeSelector, v.prometheusOperator.nodeSelector,
      doc("platform/monitoring/pushgateway-values.yaml").nodeSelector]) {
      expect(selector).toEqual(onHomelab);
    }
    expect(spec).toMatchObject({ retention: "15d", scrapeInterval: "30s", replicas: 1 });
    expect(spec.storageSpec.volumeClaimTemplate.spec).toMatchObject({
      storageClassName: "local-path", resources: { requests: { storage: "20Gi" } },
    });
    expect(spec.ruleSelectorNilUsesHelmValues).toBe(false);
    expect(spec.serviceMonitorSelectorNilUsesHelmValues).toBe(false);
  });

  it("NFR-11 NFR-4 takes the alert mail and Grafana password from SOPS Secrets", () => {
    const v = doc("platform/monitoring/values.yaml");
    expect(v.alertmanager.alertmanagerSpec).toMatchObject({ useExistingSecret: true, configSecret: "alertmanager-config" });
    expect(v.grafana.admin).toMatchObject({ existingSecret: "grafana-admin" });
    expect(v.grafana.ingress?.enabled ?? false).toBe(false);
    expect(doc("platform/monitoring/ksops.yaml").files).toEqual(["alertmanager.sops.yaml", "grafana-admin.sops.yaml"]);
    for (const file of ["alertmanager.sops.yaml", "grafana-admin.sops.yaml"]) {
      const [secret] = docs(`platform/monitoring/${file}`);
      expect(secret.metadata.namespace).toBe("monitoring");
      for (const value of Object.values(secret.stringData)) expect(value).toMatch(/^ENC\[/);
    }
  });

  it("FR-47 installs pinned charts and lets Prometheus keep the pushed labels", () => {
    const [app] = docs("platform/argocd/monitoring.yaml");
    expect(app.spec.sources.slice(0, 2).map((s: any) => [s.chart, s.targetRevision])).toEqual([
      ["kube-prometheus-stack", "94.2.2"], ["prometheus-pushgateway", "3.11.2"],
    ]);
    expect(app.spec.syncPolicy.syncOptions).toContain("ServerSideApply=true");
    const project = docs("platform/argocd/projects.yaml").find((d) => d.metadata.name === "platform");
    expect(project.spec.sourceRepos).toContain(app.spec.sources[0].repoURL);
    const push = doc("platform/monitoring/pushgateway-values.yaml");
    expect(push.fullnameOverride).toBe("pushgateway");
    expect(push.serviceMonitor).toMatchObject({ enabled: true, honorLabels: true });
  });

  it("FR-39 FR-41 lists every alert of SDD 4.6.3 and has a promtool case for each", () => {
    const rules = doc("platform/monitoring/rules/alerts.yaml");
    expect(rules.kind).toBe("PrometheusRule");
    const names = rules.spec.groups.flatMap((g: any) => g.rules.map((r: any) => r.alert)).sort();
    expect(names).toEqual(["ArgoAppUnhealthy", "ControlPlaneMemoryHigh", "JobFailed", "LastSuccessTooOld", "NodeDiskHigh",
      "NodeMemoryHigh", "NodeNotReady", "PodUnschedulable", "VeleroBackupTooOld"]);
    const cases = readRepoFile("tests/rules/alerts.test.yaml");
    for (const name of names) expect(cases).toContain(`alertname="${name}"`);
  });
});
