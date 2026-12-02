export type BumpLevel = "none" | "patch" | "minor" | "major";

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

export interface CommitInput {
  subject: string;
  body?: string;
}

export interface NextRelease {
  bump: Exclude<BumpLevel, "none">;
  previousTag: string | null;
  tag: string;
}

const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const BREAKING_SUBJECT_RE = /^[a-z]+(\([^)]+\))?!:/;
const BREAKING_BODY_RE = /(^|\n)BREAKING[ -]CHANGE:/;
const FEAT_RE = /^feat(\([^)]+\))?:/;
const PATCH_RE = /^(fix|perf|refactor|revert)(\([^)]+\))?:/;

const RANK: Record<BumpLevel, number> = {
  none: 0,
  patch: 1,
  minor: 2,
  major: 3,
};

export function parseTag(tag: string): SemVer | null {
  const match = TAG_RE.exec(tag.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function formatTag(version: SemVer): string {
  return `v${version.major}.${version.minor}.${version.patch}`;
}

export function classifyCommit(subject: string, body = ""): BumpLevel {
  const trimmed = subject.trim();
  if (trimmed.startsWith("Merge ")) return "none";
  if (BREAKING_SUBJECT_RE.test(trimmed) || BREAKING_BODY_RE.test(body)) return "major";
  if (FEAT_RE.test(trimmed)) return "minor";
  if (PATCH_RE.test(trimmed)) return "patch";
  return "none";
}

export function computeNextVersion(
  previousTag: string | null,
  commits: CommitInput[],
): NextRelease | null {
  let highest: BumpLevel = "none";
  for (const commit of commits) {
    const level = classifyCommit(commit.subject, commit.body);
    if (RANK[level] > RANK[highest]) highest = level;
  }
  if (highest === "none") return null;

  if (previousTag === null) {
    return { bump: highest, previousTag: null, tag: "v0.1.0" };
  }

  const parsed = parseTag(previousTag);
  if (!parsed) {
    throw new Error(`Invalid previous tag: ${previousTag}`);
  }

  const next: SemVer =
    highest === "major"
      ? { major: parsed.major + 1, minor: 0, patch: 0 }
      : highest === "minor"
        ? { major: parsed.major, minor: parsed.minor + 1, patch: 0 }
        : { major: parsed.major, minor: parsed.minor, patch: parsed.patch + 1 };

  return {
    bump: highest,
    previousTag,
    tag: formatTag(next),
  };
}
