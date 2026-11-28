const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  extractChangelogSectionForVersion,
  changelogBulletLineToText,
  shouldShowVersionChangelog,
  shouldPromptVersionChangelog,
  parseInlineMarkdownSegments,
} = require("../changelog-parser.js");

const SAMPLE = `# Changelog

## [Unreleased 1.x.x] — started 2026-03-09

## 1.5.6 — 2026-09-15

- First bullet for 1.5.6
- Second bullet for 1.5.6

## 1.5.5 — 2026-08-06

- Only for 1.5.5

`;

const REAL_CHANGELOG = fs.readFileSync(
  path.join(__dirname, "..", "CHANGELOG.md"),
  "utf8"
);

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

  it("parses the real CHANGELOG.md heading format (em dash date)", () => {
    const result = extractChangelogSectionForVersion(REAL_CHANGELOG, "1.5.7");
    assert.equal(result.found, true);
    assert.equal(result.bullets.length, 2);
    const text = changelogBulletLineToText(result.bullets[0]);
    assert.match(text, /What's new/);
    assert.match(text, /Fill tab/);
    const second = changelogBulletLineToText(result.bullets[1]);
    assert.match(second, /Got it/);
  });
});

describe("shouldShowVersionChangelog", () => {
  it("is true when bullets exist", () => {
    const section = extractChangelogSectionForVersion(REAL_CHANGELOG, "1.5.7");
    assert.equal(shouldShowVersionChangelog(section), true);
  });

  it("is false when section is missing or empty", () => {
    assert.equal(
      shouldShowVersionChangelog(extractChangelogSectionForVersion(SAMPLE, "9.9.9")),
      false
    );
    assert.equal(shouldShowVersionChangelog({ found: true, bullets: [] }), false);
    assert.equal(shouldShowVersionChangelog(null), false);
  });
});

describe("shouldPromptVersionChangelog", () => {
  it("prompts until the user dismisses the current version", () => {
    assert.equal(shouldPromptVersionChangelog("1.5.7", ""), true);
    assert.equal(shouldPromptVersionChangelog("1.5.7", "1.5.6"), true);
    assert.equal(shouldPromptVersionChangelog("1.5.7", "1.5.7"), false);
    assert.equal(shouldPromptVersionChangelog("", "1.5.7"), false);
  });
});

describe("parseInlineMarkdownSegments", () => {
  it("parses bold from a real 1.5.7 bullet", () => {
    const section = extractChangelogSectionForVersion(REAL_CHANGELOG, "1.5.7");
    const line = changelogBulletLineToText(section.bullets[0]);
    const segments = parseInlineMarkdownSegments(line);
    assert.ok(segments.some((s) => s.type === "bold" && s.value === "What's new"));
    const joined = segments.map((s) => s.value).join("");
    assert.doesNotMatch(joined, /\*\*/);
  });

  it("parses inline code in changelog bullets", () => {
    const segments = parseInlineMarkdownSegments("Packaged `CHANGELOG.md` file.");
    assert.ok(
      segments.some((s) => s.type === "code" && s.value === "CHANGELOG.md")
    );
  });

  it("parses https links safely", () => {
    const segments = parseInlineMarkdownSegments(
      "See [docs](https://example.com/page) here."
    );
    const link = segments.find((s) => s.type === "link");
    assert.ok(link);
    assert.equal(link.href, "https://example.com/page");
    assert.equal(link.value, "docs");
  });

  it("leaves unknown markdown as plain text", () => {
    const segments = parseInlineMarkdownSegments("# not a heading");
    assert.deepEqual(segments, [{ type: "text", value: "# not a heading" }]);
  });
});