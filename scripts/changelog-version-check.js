"use strict";

const fs = require("node:fs");
const path = require("node:path");

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
const UNRELEASED_HEADING_RE = /^##\s*\[Unreleased/i;
const ANY_HEADING_RE = /^##\s+/;
const BULLET_RE = /^\s*-\s+.+/;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function versionHeadingRe(version) {
  return new RegExp(`^##\\s+${escapeRegExp(version)}(?:\\s|$|[—\\-])`);
}

/**
 * @param {string} changelog
 * @param {string} version X.Y.Z from manifest.json
 * @returns {{ found: boolean, bulletCount: number }}
 */
function getVersionSectionInfo(changelog, version) {
  if (!SEMVER_PATTERN.test(version)) {
    throw new Error(`Invalid manifest version (expected X.Y.Z): ${version}`);
  }

  const lines = changelog.split(/\r?\n/);
  const headingRe = versionHeadingRe(version);
  let inTarget = false;
  let bulletCount = 0;

  for (const line of lines) {
    if (ANY_HEADING_RE.test(line)) {
      if (inTarget) {
        break;
      }
      if (UNRELEASED_HEADING_RE.test(line)) {
        continue;
      }
      if (headingRe.test(line)) {
        inTarget = true;
      }
      continue;
    }
    if (inTarget && BULLET_RE.test(line)) {
      bulletCount++;
    }
  }

  return { found: inTarget, bulletCount };
}

/**
 * @param {{ manifestPath: string, changelogPath: string }} paths
 * @returns {{ ok: true, version: string } | { ok: false, errors: string[] }}
 */
function verifyManifestChangelogVersion(paths) {
  const errors = [];
  let version;

  try {
    const manifest = JSON.parse(
      fs.readFileSync(paths.manifestPath, "utf8")
    );
    version = manifest.version;
  } catch (err) {
    return {
      ok: false,
      errors: [`Failed to read manifest.json: ${err.message}`],
    };
  }

  if (!version || typeof version !== "string") {
    return { ok: false, errors: ["manifest.json has no string \"version\" field."] };
  }

  let changelog;
  try {
    changelog = fs.readFileSync(paths.changelogPath, "utf8");
  } catch (err) {
    return {
      ok: false,
      errors: [`Failed to read CHANGELOG.md: ${err.message}`],
    };
  }

  let info;
  try {
    info = getVersionSectionInfo(changelog, version);
  } catch (err) {
    return { ok: false, errors: [err.message] };
  }

  if (!info.found) {
    errors.push(
      `CHANGELOG.md has no ## ${version} section (Unreleased headings do not count).`
    );
  } else if (info.bulletCount < 1) {
    errors.push(
      `CHANGELOG.md section ## ${version} must include at least one \"- \" bullet.`
    );
  }

  if (errors.length) {
    return { ok: false, errors, version };
  }
  return { ok: true, version };
}

function defaultRepoPaths(repoRoot = path.join(__dirname, "..")) {
  return {
    manifestPath: path.join(repoRoot, "manifest.json"),
    changelogPath: path.join(repoRoot, "CHANGELOG.md"),
  };
}

function main(repoRoot) {
  const result = verifyManifestChangelogVersion(defaultRepoPaths(repoRoot));
  if (result.ok) {
    console.log(
      `manifest.json version ${result.version} matches CHANGELOG.md section with bullets.`
    );
    return 0;
  }
  for (const msg of result.errors) {
    console.error(msg);
  }
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  SEMVER_PATTERN,
  UNRELEASED_HEADING_RE,
  BULLET_RE,
  versionHeadingRe,
  getVersionSectionInfo,
  verifyManifestChangelogVersion,
  defaultRepoPaths,
  main,
};