const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const repoRoot = path.join(__dirname, "..");

function listContentScriptJsFiles() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "manifest.json"), "utf8")
  );
  const files = [];
  for (const block of manifest.content_scripts || []) {
    for (const js of block.js || []) {
      files.push(js);
    }
  }
  return files;
}

function createChromeContentScriptSandbox() {
  const sandbox = {
    console,
    Math,
    Date,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Error,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    setTimeout: (fn) => {
      if (typeof fn === "function") fn();
      return 0;
    },
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    Event: class Event {
      constructor(type, opts) {
        this.type = type;
        this.bubbles = opts && opts.bubbles;
      }
    },
    MouseEvent: class MouseEvent {
      constructor(type, opts) {
        this.type = type;
        this.bubbles = opts && opts.bubbles;
      }
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    location: { href: "https://example.com/form" },
    navigator: {},
    chrome: {
      storage: {
        local: {
          get: (_keys, cb) => cb({}),
          set: (_data, cb) => cb && cb(),
          remove: (_keys, cb) => cb && cb(),
        },
        sync: {
          get: (_keys, cb) => cb({}),
          remove: (_keys, cb) => cb && cb(),
        },
        onChanged: { addListener: () => {} },
      },
      runtime: {
        id: "test-ext",
        lastError: null,
        onMessage: { addListener: () => {} },
      },
      tabs: { onActivated: { addListener: () => {} }, onUpdated: { addListener: () => {} } },
    },
    document: {
      body: {
        appendChild: () => {},
        childList: [],
        contains: () => false,
      },
      documentElement: {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      createElement: () => ({
        style: {},
        appendChild: () => {},
        addEventListener: () => {},
        setAttribute: () => {},
        getAttribute: () => null,
        tagName: "DIV",
        classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      }),
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  return vm.createContext(sandbox);
}

describe("content script bundle (manifest order, single world)", () => {
  it("loads every content_scripts file in one VM context without redeclaration errors", () => {
    const files = listContentScriptJsFiles();
    assert.ok(files.includes("custom-var-values.js"));
    assert.ok(files.includes("content.js"));
    const context = createChromeContentScriptSandbox();

    for (const file of files) {
      const abs = path.join(repoRoot, file);
      const code = fs.readFileSync(abs, "utf8");
      assert.doesNotThrow(
        () => vm.runInContext(code, context, { filename: file }),
        `Failed loading ${file} in shared content-script world`
      );
    }

    assert.equal(typeof context.CustomVarValues.buildCustomVarValues, "function");
    assert.equal(typeof context.AddressProfiles.buildAddressRelatedVarValues, "function");
  });

  it("buildCustomVarValues fills addressStreet for BY locale after bundle load", () => {
    const context = createChromeContentScriptSandbox();
    for (const file of listContentScriptJsFiles()) {
      const code = fs.readFileSync(path.join(repoRoot, file), "utf8");
      vm.runInContext(code, context, { filename: file });
    }

    const values = context.CustomVarValues.buildCustomVarValues([
      { key: "addressLocale", type: "addressLocale", value: "BY" },
    ]);
    assert.equal(values.addressLocale, "BY");
    assert.ok(values.addressStreet);
    assert.ok(values.addressCity);
  });
});