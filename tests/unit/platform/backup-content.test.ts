// STP 2.7: the content backup Job scripts run with sh against an rclone local-backend remote
// and a Pushgateway stand-in. BACKUP_NOW is fixed.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseAllDocuments } from "yaml";
import { readRepoFile, repoRoot, tempDir } from "../bootstrap/helpers";

const posix = (p: string) => p.replaceAll("\\", "/");
const scripts = posix(join(repoRoot, "platform/backup-content"));
const NOW = 1_796_000_000; // fixed Unix seconds
const DATE_KST = new Date((NOW + 9 * 3600) * 1000).toISOString().slice(0, 10);

let dir: string, content: string, remote: string, binDir: string, server: Server, url: string;
let pushes: { method: string; path: string; body: string }[];

beforeEach(async () => {
  dir = tempDir();
  content = join(dir, "content");
  remote = join(dir, "remote");
  binDir = join(dir, "bin");
  cpSync(join(repoRoot, "tests/fixtures/content"), content, { recursive: true });
  mkdirSync(remote, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  // The Job image has BusyBox wget. Hosts without wget (Git Bash) get a curl stand-in for the one call used.
  if (spawnSync("sh", ["-c", "command -v wget"]).status !== 0) {
    writeFileSync(
      join(binDir, "wget"),
      '#!/bin/sh\nfor a; do case "$a" in --post-file=*) f=${a#--post-file=};; http*) u=$a;; esac; done\nexec curl -fsS -o /dev/null --data-binary "@$f" "$u"\n',
      { mode: 0o755 },
    );
  }
  pushes = [];
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      pushes.push({ method: req.method!, path: req.url!, body });
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  url = `http://localhost:${(server.address() as { port: number }).port}`;
});

afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

// Asynchronous so the in-process Pushgateway stand-in can answer while the script runs.
function run(script: string, now = NOW): Promise<{ code: number; output: string }> {
  return new Promise((done) => {
    const sep = process.platform === "win32" ? ";" : ":";
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH")!;
    const child = spawn("sh", [`${scripts}/${script}`], {
      env: {
        ...process.env,
        [pathKey]: `${binDir}${sep}${process.env[pathKey]}`,
        CONTENT_DIR: posix(content),
        BACKUP_REMOTE: posix(remote),
        BACKUP_PROJECT: "test-smoke",
        PUSHGATEWAY_URL: url,
        BACKUP_NOW: String(now),
        RCLONE_CONFIG: posix(join(dir, "rclone.conf")),
      },
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => done({ code: code ?? -1, output }));
  });
}

function tree(root: string): Record<string, string> {
  if (!existsSync(root)) return {};
  const found: Record<string, string> = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    found[posix(relative(root, path))] = readFileSync(path, "utf8");
  }
  return found;
}

const lastCount = (n: number) => writeFileSync(join(remote, "last-count"), `${n}\n`);
function keepPosts(n: number) {
  readdirSync(join(content, "posts")).sort().slice(n).forEach((f) => rmSync(join(content, "posts", f)));
}

// CI installs rclone. A laptop where it cannot run (Windows application control) skips these there only.
const canRunRclone = spawnSync("rclone", ["version"]).status === 0;

describe.skipIf(!canRunRclone && !process.env.CI)("platform/backup-content", () => {
  it("FR-46 the check fails when the folder or category-tree.json is missing", async () => {
    expect((await run("check.sh")).code).toBe(0);
    rmSync(join(content, "category-tree.json"));
    const noTree = await run("check.sh");
    expect(noTree.code).toBe(1);
    expect(noTree.output).toContain("category-tree.json");
    rmSync(content, { recursive: true });
    const noFolder = await run("check.sh");
    expect(noFolder.code).toBe(1);
    expect(noFolder.output).toContain("content folder");
  });

  it("FR-46 the check fails when the post count drops below half of the last success", async () => {
    lastCount(10);
    keepPosts(4);
    expect((await run("check.sh")).code).toBe(1);
    writeFileSync(join(content, "posts", "extra.mdx"), "x\n");
    expect((await run("check.sh")).code).toBe(0);
  });

  it("FR-46 a failed check sends nothing to the remote", async () => {
    expect((await run("run.sh")).code).toBe(0);
    pushes.length = 0;
    const before = tree(remote);
    keepPosts(4);
    expect((await run("run.sh", NOW + 86400)).code).not.toBe(0);
    expect(tree(remote)).toEqual(before);
    expect(pushes).toHaveLength(0);
  });

  it("FR-45 a run mirrors the folder to current and keeps changed files under changed/<date>", async () => {
    expect((await run("run.sh", NOW - 86400)).code).toBe(0);
    const old = tree(content);
    writeFileSync(join(content, "posts", "post-01.mdx"), "rewritten with a different length\n");
    rmSync(join(content, "posts", "post-02.mdx"));
    expect((await run("run.sh")).code).toBe(0);
    expect(tree(join(remote, "current"))).toEqual(tree(content));
    expect(tree(join(remote, "changed", DATE_KST))).toEqual({
      "posts/post-01.mdx": old["posts/post-01.mdx"],
      "posts/post-02.mdx": old["posts/post-02.mdx"],
    });
  });

  it("FR-45 a run deletes nothing when more than 50 files would go", async () => {
    mkdirSync(join(content, "assets"));
    for (let i = 0; i < 60; i++) writeFileSync(join(content, "assets", `a-${i}.txt`), `${i}\n`);
    expect((await run("run.sh")).code).toBe(0);
    const before = tree(join(remote, "current"));
    for (let i = 0; i < 51; i++) rmSync(join(content, "assets", `a-${i}.txt`));
    pushes.length = 0;
    expect((await run("run.sh", NOW + 86400)).code).not.toBe(0);
    expect(tree(join(remote, "current"))).toEqual(before);
    expect(pushes).toHaveLength(0);
  });

  it("FR-47 a successful run pushes the last success time and the post count", async () => {
    expect((await run("run.sh")).code).toBe(0);
    expect(readFileSync(join(remote, "last-count"), "utf8").trim()).toBe("10");
    expect(pushes).toEqual([
      {
        method: "POST",
        path: "/metrics/job/content-backup/project/test-smoke",
        body: `# TYPE content_backup_last_success_timestamp_seconds gauge\ncontent_backup_last_success_timestamp_seconds ${NOW}\n`,
      },
    ]);
  });
});

describe("platform/backup-content CronJob", () => {
  const cronjob = () =>
    parseAllDocuments(readRepoFile("platform/backup-content/cronjob.yaml"))
      .map((d) => d.toJS())
      .find((d) => d.kind === "CronJob");

  it("FR-45 DR-7 runs once a day on the content node and catches up after downtime", () => {
    const job = cronjob();
    expect(job.metadata).toMatchObject({ name: "content-backup", namespace: "backup" });
    expect(job.spec).toMatchObject({ concurrencyPolicy: "Forbid", startingDeadlineSeconds: 86400, timeZone: "Asia/Seoul", schedule: "0 4 * * *" });
    const pod = job.spec.jobTemplate.spec.template.spec;
    expect(pod.nodeSelector).toEqual({ content: "kibotos-blog" });
    expect(pod.automountServiceAccountToken).toBe(false);
    expect(pod.containers[0].image).toMatch(/^rclone\/rclone:\d+\.\d+\.\d+$/);
    expect(pod.containers[0].volumeMounts.find((m: { name: string }) => m.name === "content")).toMatchObject({
      readOnly: true,
    });
    expect(pod.volumes.find((v: { name: string }) => v.name === "content").hostPath.type).toBe("Directory");
  });

  it("FR-45 stays suspended until the content folder is on the node (SPMP 3 order 5)", () => {
    expect(cronjob().spec.suspend).toBe(true);
  });

  it("FR-45 DR-3 ships the scripts as a ConfigMap and the rclone config as a SOPS Secret", () => {
    const [kustomization] = parseAllDocuments(readRepoFile("platform/backup-content/kustomization.yaml")).map((d) => d.toJS());
    expect(kustomization.configMapGenerator[0].files).toEqual(["check.sh", "run.sh"]);
    expect(kustomization.generators).toEqual(["ksops.yaml"]);
    const [secret] = parseAllDocuments(readRepoFile("platform/backup-content/rclone.sops.yaml")).map((d) => d.toJS());
    expect(secret.metadata).toMatchObject({ name: "rclone-drive", namespace: "backup" });
    expect(secret.stringData["rclone.conf"]).toMatch(/^ENC\[/);
  });
});
