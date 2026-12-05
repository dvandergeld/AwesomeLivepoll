import fs from 'node:fs';
import { config } from './config.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// APP_VERSION/GIT_SHA/BUILD_DATE worden bij een Docker-build (GitHub Actions) meegegeven.
export const versionInfo = {
  // Op 'main' geeft de workflow geen semver mee (bijv. 'latest'); dan geldt de versie uit package.json.
  version: /^\d+\.\d+/.test(config.appVersion) ? config.appVersion : pkg.version,
  commit: config.gitSha ? config.gitSha.slice(0, 7) : null,
  buildDate: config.buildDate || null,
  node: process.versions.node,
};
