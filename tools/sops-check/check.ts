// NFR-4, DR-3: every Secret in the repository is a SOPS file. FR-30: no age secret key is committed.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseAllDocuments } from "yaml";

export type RepoFile = { path: string; text: string };

const root = resolve(import.meta.dirname, "../..");

// The bech32 shape of an age X25519 secret key. The bare prefix in docs is not a key.
const AGE_SECRET_KEY = /AGE-SECRET-KEY-1[02-9AC-HJ-NP-Z]{58}/;

const isYaml = (path: string) => /\.ya?ml$/.test(path);
const isSopsFile = (path: string) => path.endsWith(".sops.yaml") && path.split("/").pop() !== ".sops.yaml";
// Helm templates are Go templates, not YAML, until rendered. check:manifests sees the rendered output.
const isTemplate = (path: string) => /^charts\/[^/]+\/templates\//.test(path);

/** Tracked text files of the repository. */
export function repoFiles(): RepoFile[] {
  const paths = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  const files: RepoFile[] = [];
  for (const path of paths) {
    let buffer: Buffer;
    try {
      buffer = readFileSync(join(root, path));
    } catch {
      continue; // deleted in the work tree
    }
    if (buffer.includes(0)) continue; // binary
    files.push({ path, text: buffer.toString("utf8") });
  }
  return files;
}

/** `<path>: <reason>` for each Secret without sops metadata and each *.sops.yaml without encrypted values. */
export function findUnencryptedSecrets(files: RepoFile[]): string[] {
  const found: string[] = [];
  for (const { path, text } of files) {
    if (!isYaml(path) || isTemplate(path)) continue;
    if (isSopsFile(path) && !text.includes("ENC[")) found.push(`${path}: SOPS file has no encrypted value`);
    for (const doc of parseAllDocuments(text)) {
      if (doc.errors.length > 0) continue;
      const value = doc.toJS() as { kind?: unknown; sops?: unknown } | null;
      if (value && typeof value === "object" && value.kind === "Secret" && !value.sops) {
        found.push(`${path}: Secret without sops metadata`);
      }
    }
  }
  return [...new Set(found)];
}

/** `<path>:<line>` for each line that holds an age secret key. */
export function findAgeSecretKeys(files: RepoFile[]): string[] {
  const found: string[] = [];
  for (const { path, text } of files) {
    text.split("\n").forEach((line, i) => {
      if (AGE_SECRET_KEY.test(line)) found.push(`${path}:${i + 1}`);
    });
  }
  return found;
}
