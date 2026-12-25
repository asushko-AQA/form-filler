const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const {
  getVersionSectionInfo,
  verifyManifestChangelogVersion,
  defaultRepoPaths,
} = require("../scripts/changelog-version-check.js");

const repoRoot = path.join(__dirname, "..");

describe("getVersionSectionInfo", () => {
  it("matches ## X.Y.Z with em dash date suffix", () => {
    const changelog = [
      "## [Unreleased 1.x.x] — started 2026-03-09",
      "",
      "## 1.5.11 — 2026-11-30",
      "",
      "- First bullet",
      "- Second",
      "",
      "## 1.5.10 — 2026-11-29",
      "- older",
    ].join("\n");
    const info = getVersionSectionInfo(changelog, "1.5.11");
    assert.equal(info.found, true);
    assert.equal(info.bulletCount, 2);
  });

  it("does not treat Unreleased as the shipped version section", () => {
    const changelog = [
      "## [Unreleased 1.5.11] — started 2026-03-09",
      "- only unreleased note",
    ].join("\n");
    const info = getVersionSectionInfo(changelog, "1.5.11");
    assert.equal(info.found, false);
    assert.equal(info.bulletCount, 0);
  });

  it("requires at least one bullet in the version section", () => {
    const changelog = [
      "## 2.0.0 — 2026-01-01",
      "",
      "Some prose without bullets.",
      "",
      "## 1.0.0",
      "- old",
    ].join("\n");
    const info = getVersionSectionInfo(changelog, "2.0.0");
    assert.equal(info.found, true);
    assert.equal(info.bulletCount, 0);
  });

  it("accepts heading with only version and newline (no suffix)", () => {
    const changelog = "## 3.4.5\n\n- note\n";
    const info = getVersionSectionInfo(changelog, "3.4.5");
    assert.equal(info.found, true);
    assert.equal(info.bulletCount, 1);
  });

  it("does not treat version glued to em dash as a valid section heading", () => {
    const changelog = "## 1.2.3—2026-01-01\n\n- bullet\n";
    const info = getVersionSectionInfo(changelog, "1.2.3");
    assert.equal(info.found, false);
    assert.equal(info.bulletCount, 0);
  });
});

describe("verifyManifestChangelogVersion", () => {
  it("passes for this repository manifest and CHANGELOG on disk", () => {
    const paths = defaultRepoPaths(repoRoot);
    const manifest = JSON.parse(fs.readFileSync(paths.manifestPath, "utf8"));
    const expectedVersion = manifest.version;

    const result = verifyManifestChangelogVersion(paths);
    assert.equal(result.ok, true);
    assert.equal(result.version, expectedVersion);
  });

  it("passes for a temp copy after a version bump with a new CHANGELOG section", () => {
    const bumpedVersion = "1.5.12";
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aff-changelog-"));
    const manifestPath = path.join(dir, "manifest.json");
    const changelogPath = path.join(dir, "CHANGELOG.md");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ version: bumpedVersion }),
      "utf8"
    );
    fs.writeFileSync(
      changelogPath,
      [
        "## [Unreleased] — started 2026-12-25",
        "",
        `- WIP for ${bumpedVersion}`,
        "",
        `## ${bumpedVersion} — 2026-12-25`,
        "",
        "- Shipped after bump",
      ].join("\n"),
      "utf8"
    );

    const result = verifyManifestChangelogVersion({ manifestPath, changelogPath });
    assert.equal(result.ok, true);
    assert.equal(result.version, bumpedVersion);
  });

  it("fails when manifest version has no CHANGELOG section", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aff-changelog-"));
    const manifestPath = path.join(dir, "manifest.json");
    const changelogPath = path.join(dir, "CHANGELOG.md");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ version: "9.9.9" }),
      "utf8"
    );
    fs.writeFileSync(
      changelogPath,
      "## [Unreleased]\n\n- wip\n\n## 1.0.0\n\n- shipped\n",
      "utf8"
    );

    const result = verifyManifestChangelogVersion({ manifestPath, changelogPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /9\.9\.9/);
  });

  it("fails when section exists but has no bullets", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aff-changelog-"));
    const manifestPath = path.join(dir, "manifest.json");
    const changelogPath = path.join(dir, "CHANGELOG.md");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ version: "4.0.0" }),
      "utf8"
    );
    fs.writeFileSync(
      changelogPath,
      "## 4.0.0 — 2026-12-25\n\n(nothing listed yet)\n",
      "utf8"
    );

    const result = verifyManifestChangelogVersion({ manifestPath, changelogPath });
    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /at least one/i);
  });
});