import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { findAgeSecretKeys, findUnencryptedSecrets, repoFiles } from "../../../tools/sops-check/check.ts";
import { readRepoFile } from "../bootstrap/helpers.ts";

// A key-shaped string built at run time so the repository itself never holds one (FR-30).
const fakeAgeKey = () => ["AGE", "SECRET", "KEY", "1"].join("-") + "Q".repeat(58);

const plainSecret = `apiVersion: v1
kind: Secret
metadata:
  name: test-plain
stringData:
  token: not-encrypted
`;

const encryptedSecret = `apiVersion: v1
kind: Secret
metadata:
  name: test-encrypted
stringData:
  token: ENC[AES256_GCM,data:abc=,iv:def=,tag:ghi=,type:str]
sops:
  age:
    - recipient: age1test
  version: 3.13.3
`;

describe("SOPS check", () => {
  it("NFR-4, DR-3 findUnencryptedSecrets reports a Secret without sops metadata", () => {
    const found = findUnencryptedSecrets([
      { path: "platform/x/plain.yaml", text: plainSecret },
      { path: "platform/x/plain.sops.yaml", text: plainSecret.replace("token: not-encrypted", "token: x\nsops: {}") },
      { path: "platform/x/two-docs.yaml", text: `apiVersion: v1\nkind: ConfigMap\nmetadata: { name: a }\n---\n${plainSecret}` },
      { path: "platform/x/good.sops.yaml", text: encryptedSecret },
      { path: "platform/x/configmap.yaml", text: "apiVersion: v1\nkind: ConfigMap\nmetadata: { name: a }\n" },
      { path: ".sops.yaml", text: "creation_rules: []\n" },
    ]);
    expect(found.map((f) => f.split(":")[0]).sort()).toEqual([
      "platform/x/plain.sops.yaml",
      "platform/x/plain.yaml",
      "platform/x/two-docs.yaml",
    ]);
  });

  it("FR-30 the repository holds no age secret key", () => {
    expect(findAgeSecretKeys([{ path: "notes.txt", text: `key ${fakeAgeKey()}\n` }])).toEqual(["notes.txt:1"]);
    expect(findAgeSecretKeys([{ path: "docs.md", text: "the prefix `AGE-SECRET-KEY-` alone is fine\n" }])).toEqual([]);
    expect(findAgeSecretKeys(repoFiles())).toEqual([]);
  });

  it("NFR-4, DR-3 the repository Secrets are all encrypted", () => {
    expect(findUnencryptedSecrets(repoFiles())).toEqual([]);
  });

  it("DR-3 the sops rules encrypt only *.sops.yaml files and the listed fields", () => {
    const rules = parse(readRepoFile(".sops.yaml")).creation_rules;
    expect(rules).toHaveLength(1);
    const [rule] = rules;
    expect(rule.path_regex).toBe("\\.sops\\.yaml$");
    const fields = new RegExp(rule.encrypted_regex);
    for (const field of ["data", "stringData", "hostnames"]) expect(fields.test(field), field).toBe(true);
    for (const field of ["metadata", "name", "kind", "apiVersion", "type"]) expect(fields.test(field), field).toBe(false);
    expect(rule.age).toMatch(/^age1[02-9ac-hj-np-z]{58}$/);
  });
});
