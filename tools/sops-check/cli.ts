// npm run check:sops — fails on a Secret outside SOPS (NFR-4, DR-3) or a committed age secret key (FR-30).

import { findAgeSecretKeys, findUnencryptedSecrets, repoFiles } from "./check.ts";

const files = repoFiles();
const secrets = findUnencryptedSecrets(files);
const keys = findAgeSecretKeys(files);
for (const finding of secrets) console.error(finding);
for (const where of keys) console.error(`${where}: age secret key`);
console.log(`checked ${files.length} files, ${secrets.length} unencrypted secrets, ${keys.length} age secret keys`);
process.exit(secrets.length + keys.length === 0 ? 0 : 1);
