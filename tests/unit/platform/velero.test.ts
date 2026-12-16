// SDD 4.7.1, 4.7.2: Velero through Argo CD, with the bucket name and key only in SOPS files.
import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

const docs = (path: string): any[] => parseAllDocuments(readRepoFile(path)).map((d) => d.toJS());
const doc = (path: string): any => parse(readRepoFile(path));

describe("platform/velero", () => {
  it("FR-43 runs the daily Schedule at 03:00 KST and keeps backups 30 days", () => {
    const [schedule] = docs("platform/velero/schedule.yaml");
    expect(schedule.kind).toBe("Schedule");
    expect(schedule.metadata).toMatchObject({ name: "daily", namespace: "velero" });
    expect(schedule.spec.schedule).toBe("0 18 * * *");
    expect(schedule.spec.template).toMatchObject({ ttl: "720h", includedNamespaces: ["*"], snapshotVolumes: false });
    // Only annotated PVs go through file system backup (SDD 4.7.1).
    expect(schedule.spec.template.defaultVolumesToFsBackup).toBe(false);
  });

  it("FR-43 keeps past failed Backups out of the Application health through the Schedule annotation", () => {
    const [schedule] = docs("platform/velero/schedule.yaml");
    // Velero copies Schedule annotations to each Backup. The value must be the string "true".
    expect(schedule.metadata.annotations["argocd.argoproj.io/ignore-healthcheck"]).toBe("true");
  });

  it("FR-43 DR-2 the bucket name and the key stay encrypted and KSOPS decrypts both files", () => {
    const gcs = docs("platform/velero/gcs.sops.yaml");
    const secret = gcs.find((d) => d.kind === "Secret");
    expect(secret.metadata).toMatchObject({ name: "velero-gcs", namespace: "velero" });
    expect(secret.stringData.cloud).toMatch(/^ENC\[/);
    const location = gcs.find((d) => d.kind === "BackupStorageLocation");
    expect(location.metadata.annotations?.["argocd.argoproj.io/sync-options"]).toBe(
      "SkipDryRunOnMissingResource=true",
    );
    expect(location.spec.objectStorage.bucket).toMatch(/^ENC\[/);
    expect(location.spec).toMatchObject({ provider: "gcp", default: true });
    const [repo] = docs("platform/velero/repo-credentials.sops.yaml");
    expect(repo.metadata).toMatchObject({ name: "velero-repo-credentials", namespace: "velero" });
    expect(repo.stringData["repository-password"]).toMatch(/^ENC\[/);
    expect(doc("platform/velero/ksops.yaml").files).toEqual(["gcs.sops.yaml", "repo-credentials.sops.yaml"]);
    const kustomization = doc("platform/velero/kustomization.yaml");
    expect(kustomization.generators).toEqual(["ksops.yaml"]);
    expect(kustomization.resources).toEqual(["namespace.yaml", "schedule.yaml"]);
    expect(doc(".sops.yaml").creation_rules[0].encrypted_regex).toContain("bucket");
  });

  it("FR-43 installs a pinned chart with the matching GCP plugin and the node agent", () => {
    const [app] = docs("platform/argocd/velero.yaml");
    expect(app.metadata).toMatchObject({ name: "velero-chart", namespace: "argocd" });
    expect(app.spec.project).toBe("platform");
    expect(app.spec.sources[0]).toMatchObject({ chart: "velero", targetRevision: "12.2.5" });
    expect(app.spec.syncPolicy.syncOptions).toContain("ServerSideApply=true");
    const project = docs("platform/argocd/projects.yaml").find((d) => d.metadata.name === "platform");
    expect(project.spec.sourceRepos).toContain(app.spec.sources[0].repoURL);
    const values = doc("platform/velero/values.yaml");
    expect(values.image.tag).toBe("v1.18.2");
    expect(values.initContainers[0].image).toMatch(/velero-plugin-for-gcp:v1\.14\.\d+$/);
    expect(values.credentials).toMatchObject({ useSecret: true, existingSecret: "velero-gcs" });
    expect(values).toMatchObject({ deployNodeAgent: true, snapshotsEnabled: false });
    expect(values.configuration.backupStorageLocation).toBeNull();
  });
});
