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
  const versionHeadingRe = /^##\s+(\d+\.\d+\.\d+)(?:\s|$)/;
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

function changelogBulletLineToText(line) {
  return String(line || "")
    .replace(/^\s*-\s+/, "")
    .trim();
}

/** Whether the Fill-tab changelog panel should be shown (bullets only). */
function shouldShowVersionChangelog(section) {
  return Boolean(
    section &&
      section.found &&
      Array.isArray(section.bullets) &&
      section.bullets.length > 0
  );
}

/** True when the panel should appear for this manifest version (not yet dismissed). */
function shouldPromptVersionChangelog(version, dismissedVersion) {
  const v = String(version ?? "").trim();
  if (!v) {
    return false;
  }
  return String(dismissedVersion ?? "").trim() !== v;
}

/**
 * Parse minimal inline markdown (**bold**, `code`, [label](https://…)) into safe segments.
 * Used by the extension UI and Node tests (no HTML).
 */
function parseInlineMarkdownSegments(text) {
  const segments = [];
  let rest = String(text ?? "");

  while (rest.length > 0) {
    const linkMatch = rest.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/);
    if (linkMatch) {
      segments.push({ type: "link", value: linkMatch[1], href: linkMatch[2] });
      rest = rest.slice(linkMatch[0].length);
      continue;
    }

    const boldMatch = rest.match(/^\*\*([^*\n]+)\*\*/);
    if (boldMatch) {
      segments.push({ type: "bold", value: boldMatch[1] });
      rest = rest.slice(boldMatch[0].length);
      continue;
    }

    const codeMatch = rest.match(/^`([^`\n]+)`/);
    if (codeMatch) {
      segments.push({ type: "code", value: codeMatch[1] });
      rest = rest.slice(codeMatch[0].length);
      continue;
    }

    const nextSpecial = rest.search(/[\[`*]/);
    if (nextSpecial === -1) {
      if (rest) {
        segments.push({ type: "text", value: rest });
      }
      break;
    }
    if (nextSpecial > 0) {
      segments.push({ type: "text", value: rest.slice(0, nextSpecial) });
      rest = rest.slice(nextSpecial);
      continue;
    }

    segments.push({ type: "text", value: rest[0] });
    rest = rest.slice(1);
  }

  return segments;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    extractChangelogSectionForVersion,
    changelogBulletLineToText,
    shouldShowVersionChangelog,
    shouldPromptVersionChangelog,
    parseInlineMarkdownSegments,
  };
}

const changelogParserGlobal =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (changelogParserGlobal) {
  changelogParserGlobal.ChangelogParser = {
    extractChangelogSectionForVersion,
    changelogBulletLineToText,
    shouldShowVersionChangelog,
    shouldPromptVersionChangelog,
    parseInlineMarkdownSegments,
  };
}