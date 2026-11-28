const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { extractChangelogSectionForVersion } = require("../changelog-parser.js");

const SAMPLE = `# Changelog

## [Unreleased 1.x.x] — started 2026-03-09

## 1.5.6 — 2026-09-15

- First bullet for 1.5.6
- Second bullet for 1.5.6

## 1.5.5 — 2026-08-06

- Only for 1.5.5

`;

describe("extractChangelogSectionForVersion", () => {
  it("returns bullets for an existing version section", () => {
    const result = extractChangelogSectionForVersion(SAMPLE, "1.5.6");
    assert.equal(result.found, true);
    assert.equal(result.bullets.length, 2);
    assert.match(result.bullets[0], /First bullet/);
    assert.match(result.body, /Second bullet/);
  });

  it("does not include bullets from another version", () => {
    const result = extractChangelogSectionForVersion(SAMPLE, "1.5.5");
    assert.equal(result.found, true);
    assert.equal(result.bullets.length, 1);
    assert.match(result.bullets[0], /Only for 1.5.5/);
  });

  it("returns found:false when the version is missing", () => {
    const result = extractChangelogSectionForVersion(SAMPLE, "9.9.9");
    assert.equal(result.found, false);
    assert.deepEqual(result.bullets, []);
  });

  it("handles empty or invalid input safely", () => {
    assert.deepEqual(extractChangelogSectionForVersion("", "1.0.0").found, false);
    assert.deepEqual(extractChangelogSectionForVersion(SAMPLE, "").found, false);
    assert.deepEqual(extractChangelogSectionForVersion(null, "1.0.0").found, false);
  });

  it("ignores non-version headings like Unreleased", () => {
    const unreleasedOnly = `# Changelog

## [Unreleased 1.x.x] — started 2026-03-09

- should not match as 1.x.x
`;
    const result = extractChangelogSectionForVersion(unreleasedOnly, "1.x.x");
    assert.equal(result.found, false);
  });
});