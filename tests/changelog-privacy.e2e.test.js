const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const EXTENSION_PATH = path.resolve(__dirname, "..");

function readManifest() {
  return JSON.parse(
    fs.readFileSync(path.join(EXTENSION_PATH, "manifest.json"), "utf8")
  );
}

function manifestExposesChangelogToWeb(manifest) {
  const entries = manifest.web_accessible_resources;
  if (!Array.isArray(entries)) {
    return false;
  }
  return entries.some((entry) => {
    const resources = entry.resources || [];
    return resources.some((r) => String(r).includes("CHANGELOG"));
  });
}

async function launchExtensionContext() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "aff-ext-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    ignoreDefaultArgs: ["--disable-extensions", "--enable-automation"],
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
      "--no-sandbox",
    ],
  });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return { context, userDataDir };
}

async function getExtensionId(context) {
  const page = context.pages()[0] || (await context.newPage());
  const cdp = await context.newCDPSession(page);
  const { targetInfos } = await cdp.send("Target.getTargets");
  const sw = targetInfos.find(
    (t) =>
      t.type === "service_worker" &&
      typeof t.url === "string" &&
      /^chrome-extension:\/\/[^/]+\/background\.js$/.test(t.url)
  );
  assert.ok(sw, `extension service worker not found: ${JSON.stringify(targetInfos)}`);
  return sw.url.match(/^chrome-extension:\/\/([^/]+)\//)[1];
}

async function closeExtensionContext(context, userDataDir) {
  await context.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

describe("CHANGELOG privacy (issue #13)", () => {
  it("manifest does not expose CHANGELOG.md via web_accessible_resources", () => {
    const manifest = readManifest();
    assert.equal(manifestExposesChangelogToWeb(manifest), false);
  });

  describe("with loaded extension (requires xvfb-run)", () => {
    /** @type {import('playwright').BrowserContext | undefined} */
    let context;
    let userDataDir;
    /** @type {string | undefined} */
    let extensionId;

    before(async () => {
      ({ context, userDataDir } = await launchExtensionContext());
      extensionId = await getExtensionId(context);
    });

    after(async () => {
      if (context) {
        await closeExtensionContext(context, userDataDir);
      }
    });

    it("fetch(chrome-extension://<id>/CHANGELOG.md) from an https page is blocked", async () => {
      const page = await context.newPage();
      try {
        await page.goto("https://example.com/", {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });

        const outcome = await page.evaluate(async (id) => {
          const url = `chrome-extension://${id}/CHANGELOG.md`;
          try {
            const res = await fetch(url);
            const text = await res.text();
            return {
              kind: "response",
              ok: res.ok,
              status: res.status,
              looksLikeChangelog: text.includes("# Changelog"),
            };
          } catch (err) {
            return { kind: "error", message: String(err) };
          }
        }, extensionId);

        const leaked =
          outcome.kind === "response" &&
          outcome.ok &&
          outcome.looksLikeChangelog === true;
        assert.equal(
          leaked,
          false,
          `web page must not read packaged changelog; got ${JSON.stringify(outcome)}`
        );
      } finally {
        await page.close();
      }
    });

    it("popup and side panel show What's new via chrome.runtime.getURL", async () => {
      const page = await context.newPage();
      try {
        await page.goto(`chrome-extension://${extensionId}/popup.html`, {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });
        await page.locator("#version-changelog-panel").waitFor({
          state: "visible",
          timeout: 15_000,
        });
        const popupCount = await page.locator("#version-changelog-list li").count();
        assert.ok(popupCount > 0, "popup Fill tab should show changelog bullets");

        await page.goto(`chrome-extension://${extensionId}/sidepanel.html`, {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });
        await page.locator("#version-changelog-panel").waitFor({
          state: "visible",
          timeout: 15_000,
        });
        const sideCount = await page.locator("#version-changelog-list li").count();
        assert.ok(sideCount > 0, "side panel Fill tab should show changelog bullets");
      } finally {
        await page.close();
      }
    });
  });
});