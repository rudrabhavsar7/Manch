import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/;
function validate(version) {
  if (typeof version !== 'string' || !semver.test(version)) throw new Error('A valid semver version is required.');
}
export function checkVersion(root) {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  validate(version);
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  if (!changelog.includes(`## [${version}]`)) throw new Error('Package version needs a matching changelog section.');
  return version;
}

/** No Git, publishing or hosted operations. Preview is the default. */
export function prepareRelease(root, version, write = false) {
  validate(version);
  const packagePath = join(root, 'package.json');
  const changelogPath = join(root, 'CHANGELOG.md');
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'));
  const changelog = readFileSync(changelogPath, 'utf8');
  const message = `Prepare ${packageJson.version} -> ${version}: package.json and CHANGELOG.md only.`;
  if (write) {
    packageJson.version = version;
    const updatedChangelog = changelog.includes(`## [${version}]`) ? changelog
      : changelog.replace(/^# Changelog\r?\n/, `# Changelog\n\n## [${version}] - Unreleased\n\n- Describe the release changes before staging validation.\n`);
    if (!updatedChangelog.includes(`## [${version}]`)) throw new Error('Changelog must start with # Changelog.');
    writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
    writeFileSync(changelogPath, updatedChangelog);
  }
  return message;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [command, version, ...flags] = process.argv.slice(2);
    if (command === 'check') console.log(`Version consistent: ${checkVersion(process.cwd())}`);
    else if (command === 'prepare' && flags.every(flag => flag === '--write')) console.log(prepareRelease(process.cwd(), version, flags.includes('--write')));
    else throw new Error('Usage: versioning.mjs check | prepare <semver> [--write]');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
