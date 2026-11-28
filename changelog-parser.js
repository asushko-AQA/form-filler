// Extract the CHANGELOG.md section for a given semver (shared by UI and Node tests).
function extractChangelogSectionForVersion(changelogText, version) {
  const empty = { found: false, bullets: [], body: "" };
  if (changelogText == null || version == null) {
    return empty;
  }

  const targetVersion = String(version).trim();
  if (!targetVersion) {
    return empty;
  }

  const lines = String(changelogText).split(/\r?\n/);
  const versionHeadingRe = /^##\s+(\d+\.\d+\.\d+)\b/;
  let capturing = false;
  const sectionLines = [];

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+/);
    if (headingMatch) {
      const versionMatch = line.match(versionHeadingRe);
      if (versionMatch) {
        if (versionMatch[1] === targetVersion) {
          capturing = true;
          continue;
        }
        if (capturing) {
          break;
        }
      } else if (capturing) {
        break;
      }
      continue;
    }

    if (capturing) {
      sectionLines.push(line);
    }
  }

  if (!capturing) {
    return empty;
  }

  while (sectionLines.length && sectionLines[0].trim() === "") {
    sectionLines.shift();
  }
  while (sectionLines.length && sectionLines[sectionLines.length - 1].trim() === "") {
    sectionLines.pop();
  }

  const bullets = sectionLines.filter((l) => /^\s*-\s+/.test(l));

  return {
    found: true,
    bullets,
    body: sectionLines.join("\n"),
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { extractChangelogSectionForVersion };
}

const changelogParserGlobal =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (changelogParserGlobal) {
  changelogParserGlobal.ChangelogParser = { extractChangelogSectionForVersion };
}