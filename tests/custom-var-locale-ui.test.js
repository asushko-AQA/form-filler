const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.join(__dirname, "..");

describe("Custom tab address locale UI markup", () => {
  for (const file of ["popup.html", "sidepanel.html"]) {
    it(`${file} exposes an always-visible address locale select`, () => {
      const html = fs.readFileSync(path.join(repoRoot, file), "utf8");
      assert.match(html, /id="address-locale-select"/);
      assert.match(html, /for="address-locale-select"/);
      assert.match(html, /United States \(US\)/);
      assert.match(html, /Belarus \(BY\)/);
      assert.match(html, /Poland \(PL\)/);
      assert.match(html, /Random locale/);
      assert.match(html, /address-profiles\.js/);
    });
  }

  it("app-core uses locale select classes instead of free-text-only locale input", () => {
    const js = fs.readFileSync(path.join(repoRoot, "app-core.js"), "utf8");
    assert.match(js, /custom-var-locale-value/);
    assert.match(js, /addressLocaleOptionsHtml/);
    assert.match(js, /sanitizeAddressLocaleValue/);
    assert.doesNotMatch(js, /US, BY, PL, or random/);
    assert.match(
      js,
      /syncAddressLocaleBarFromVars\(baseMerged\)[\s\S]*mergeAddressLocaleFromBar\(baseMerged\)/
    );
  });

  for (const file of ["popup.html", "sidepanel.html"]) {
    it(`${file} defines .custom-var-error color in stylesheet`, () => {
      const html = fs.readFileSync(path.join(repoRoot, file), "utf8");
      assert.match(html, /\.custom-var-error[\s\S]*color:\s*#f97373/);
    });

    it(`${file} invalid locale hint uses aria-live polite`, () => {
      const html = fs.readFileSync(path.join(repoRoot, file), "utf8");
      assert.match(
        html,
        /id="address-locale-migrate-hint"[^>]*aria-live="polite"/
      );
    });
  }

  it("app-core links migrate hint to select with aria-describedby only when shown", () => {
    const js = fs.readFileSync(path.join(repoRoot, "app-core.js"), "utf8");
    assert.match(js, /setAddressLocaleMigrateHint/);
    assert.match(
      js,
      /setAttribute\("aria-describedby", ADDRESS_LOCALE_MIGRATE_HINT_ID\)/
    );
    assert.match(js, /removeAttribute\("aria-describedby"\)/);
    assert.match(js, /ADDRESS_LOCALE_MIGRATE_HINT_ID\s*=\s*"address-locale-migrate-hint"/);
  });
});