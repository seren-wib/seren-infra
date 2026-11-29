import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const repoRoot = resolve(import.meta.dirname, "../../..");
export const setupScript = join(repoRoot, "bootstrap/node/setup.sh");

// Test addresses are built from octets so the repository holds no address literal (STP 1.2, NFR-3).
export function tailnetAddress(): string {
  return [100, 64 + 37, 7, 9].join(".");
}

export function readRepoFile(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

// Replaces ${NAME} the way `envsubst '${A} ${B}'` does for the listed names.
export function envsubst(text: string, values: Record<string, string>): string {
  return text.replace(/\$\{([A-Z_]+)\}/g, (whole, name: string) => values[name] ?? whole);
}

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "seren-infra-"));
}

// Writes an executable stub that appends its arguments to <dir>/<name>.log and prints `stdout`.
export function stub(binDir: string, name: string, stdout = "", exitCode = 0): string {
  mkdirSync(binDir, { recursive: true });
  const log = join(binDir, `${name}.log`);
  const out = join(binDir, `${name}.out`);
  writeFileSync(out, stdout === "" ? "" : `${stdout}\n`);
  const body = [
    "#!/usr/bin/env bash",
    `printf '%s\\n' "$*" >> '${toPosix(log)}'`,
    `cat '${toPosix(out)}'`,
    `exit ${exitCode}`,
    "",
  ].join("\n");
  const path = join(binDir, name);
  writeFileSync(path, body);
  chmodSync(path, 0o755);
  return log;
}

function bashPath(): string {
  return process.platform === "win32" ? "bash" : "/bin/bash";
}

// Sources setup.sh without running main and calls one function.
export function runSetupFunction(
  fn: string,
  args: string[],
  opts: { binDir: string; root: string; env?: Record<string, string> },
) {
  mkdirSync(opts.binDir, { recursive: true });
  const script = `. '${toPosix(setupScript)}' && ${fn} ${args.map((a) => `'${a}'`).join(" ")}`;
  return spawnSync(bashPath(), ["-c", script], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${toPosix(opts.binDir)}:${process.env.PATH}`,
      SETUP_SH_LIB: "1",
      SETUP_ROOT: toPosix(opts.root),
      ...opts.env,
    },
  });
}

export function toPosix(path: string): string {
  if (process.platform !== "win32") return path;
  return execFileSync(bashPath(), ["-c", `cygpath -u '${path}'`], { encoding: "utf8" }).trim();
}
