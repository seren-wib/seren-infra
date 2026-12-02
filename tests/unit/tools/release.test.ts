import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { classifyCommit, computeNextVersion, parseTag } from "../../../tools/release/version.ts";
import { readRepoFile } from "../bootstrap/helpers.ts";

describe("release version calculation", () => {
  it("parses valid SemVer tags and rejects non-SemVer tags", () => {
    expect(parseTag("v0.1.0")).toEqual({ major: 0, minor: 1, patch: 0 });
    expect(parseTag("v12.34.56")).toEqual({ major: 12, minor: 34, patch: 56 });
    expect(parseTag("0.1.0")).toBeNull();
    expect(parseTag("v0.1.0-rc.1")).toBeNull();
    expect(parseTag("latest")).toBeNull();
  });

  it("ignores Image Updater build commits, docs, tests, chores, and merge commits", () => {
    expect(classifyCommit("build: automatic update of kibotos-blog")).toBe("none");
    expect(classifyCommit("docs(sdd): record release workflow decision")).toBe("none");
    expect(classifyCommit("test(release): add unit tests")).toBe("none");
    expect(classifyCommit("chore: tidy worktree")).toBe("none");
    expect(classifyCommit("ci: tune workflow timeout")).toBe("none");
    expect(classifyCommit("Merge pull request #120 from seren-wib/fix/tailscale")).toBe("none");
  });

  it("classifies fix, perf, refactor, feat, and breaking commits", () => {
    expect(classifyCommit("fix(bootstrap): deny Tailscale UDP to the pod CIDR")).toBe("patch");
    expect(classifyCommit("perf(monitoring): reduce scrape interval")).toBe("patch");
    expect(classifyCommit("refactor(tools): extract version helper")).toBe("patch");
    expect(classifyCommit("feat(release): automate SemVer tags")).toBe("minor");
    expect(classifyCommit("feat(cluster)!: switch pod CIDR")).toBe("major");
    expect(classifyCommit("fix(cluster): change layout", "BREAKING CHANGE: node rejoin required")).toBe("major");
  });

  it("starts at v0.1.0 when no previous tag exists and a releasable commit is present", () => {
    expect(
      computeNextVersion(null, [{ subject: "build: automatic update of kibotos-blog" }]),
    ).toBeNull();
    expect(
      computeNextVersion(null, [{ subject: "feat(release): automate SemVer tags" }]),
    ).toEqual({ bump: "minor", previousTag: null, tag: "v0.1.0" });
  });

  it("bumps patch, minor, or major from the latest tag using the highest commit level", () => {
    expect(
      computeNextVersion("v0.1.0", [
        { subject: "build: automatic update of kibotos-blog" },
        { subject: "docs(sdd): update rationale" },
      ]),
    ).toBeNull();

    expect(
      computeNextVersion("v0.1.0", [
        { subject: "fix(bootstrap): drop pod CIDR UDP" },
        { subject: "test(bootstrap): verify before.rules" },
      ]),
    ).toEqual({ bump: "patch", previousTag: "v0.1.0", tag: "v0.1.1" });

    expect(
      computeNextVersion("v0.1.1", [
        { subject: "fix(monitoring): tune alert" },
        { subject: "feat(release): add tag workflow" },
      ]),
    ).toEqual({ bump: "minor", previousTag: "v0.1.1", tag: "v0.2.0" });

    expect(
      computeNextVersion("v0.2.0", [
        { subject: "feat(network)!: remove Tailscale dependency" },
      ]),
    ).toEqual({ bump: "major", previousTag: "v0.2.0", tag: "v1.0.0" });
  });

  it("pins actions by SHA and runs with contents: write and full git history", () => {
    const workflow = parse(readRepoFile(".github/workflows/release.yml"));
    expect(workflow.permissions).toEqual({ contents: "write" });
    const steps = workflow.jobs.release.steps as Array<{ uses?: string; with?: Record<string, unknown> }>;
    const usesSteps = steps.filter((s) => s.uses);
    expect(usesSteps.length).toBeGreaterThanOrEqual(2);
    for (const step of usesSteps) {
      expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    }
    const checkout = usesSteps.find((s) => s.uses?.startsWith("actions/checkout@"));
    expect(checkout?.with?.["fetch-depth"]).toBe(0);
  });
});
