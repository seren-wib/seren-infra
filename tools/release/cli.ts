// Computes the next SemVer release tag from git history since the latest vX.Y.Z tag.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { computeNextVersion, parseTag, type CommitInput } from "./version.ts";

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function findLatestTag(): string | null {
  const out = git(["tag", "--list", "v*.*.*", "--sort=-v:refname"]);
  if (!out) return null;
  for (const line of out.split(/\r?\n/)) {
    if (parseTag(line)) return line.trim();
  }
  return null;
}

function readCommits(previousTag: string | null): CommitInput[] {
  const range = previousTag ? `${previousTag}..HEAD` : "HEAD";
  const raw = git(["log", range, "--no-merges", "--format=%x1e%s%x1f%b"]);
  if (!raw) return [];
  return raw
    .split("\x1e")
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [subject = "", body = ""] = entry.split("\x1f");
      return { subject: subject.trim(), body: body.trim() };
    });
}

const ghOutputIndex = process.argv.indexOf("--github-output");
const ghOutputPath = ghOutputIndex >= 0 ? process.argv[ghOutputIndex + 1] : undefined;

const previousTag = findLatestTag();
const commits = readCommits(previousTag);
const next = computeNextVersion(previousTag, commits);

if (ghOutputPath) {
  const lines = next
    ? [
        "release=true",
        `tag=${next.tag}`,
        `bump=${next.bump}`,
        `previous_tag=${next.previousTag ?? ""}`,
      ]
    : ["release=false", "tag=", "bump=none", `previous_tag=${previousTag ?? ""}`];
  appendFileSync(ghOutputPath, `${lines.join("\n")}\n`, "utf8");
}

console.log(
  JSON.stringify(
    next ?? { release: false, previousTag, bump: "none" },
    null,
    2,
  ),
);
