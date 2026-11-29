import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { readRepoFile } from "../bootstrap/helpers";

describe("platform/storage", () => {
  it("DR-7 DR-8 the content PV points at the content folder on the content node, read only and kept, for the build claim", () => {
    const pv = parse(readRepoFile("platform/storage/kibotos-blog-content-pv.yaml"));
    // The backup CronJob reads the same folder (platform/backup-content/cronjob.yaml).
    const backup = parseAllDocuments(readRepoFile("platform/backup-content/cronjob.yaml"))
      .map((d) => d.toJS())
      .find((d) => d?.kind === "CronJob");
    const backupPath = backup.spec.jobTemplate.spec.template.spec.volumes.find((v: any) => v.name === "content").hostPath.path;

    expect(pv.kind).toBe("PersistentVolume");
    expect(pv.metadata.name).toBe("kibotos-blog-content");
    expect(pv.spec.local.path).toBe(backupPath);
    expect(pv.spec.accessModes).toEqual(["ReadOnlyMany"]);
    // Deleting the claim must never delete the only copy of the content.
    expect(pv.spec.persistentVolumeReclaimPolicy).toBe("Retain");
    expect(pv.spec.storageClassName).toBe("");
    expect(pv.spec.claimRef).toMatchObject({ namespace: "kibotos-blog-build", name: "blog-content" });
    // The node is chosen by label, never by name (DR-7).
    expect(pv.spec.nodeAffinity.required.nodeSelectorTerms).toEqual([
      { matchExpressions: [{ key: "content", operator: "In", values: ["kibotos-blog"] }] },
    ]);
  });
});
