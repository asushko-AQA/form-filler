const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  addressLocaleValueFromVarList,
  mergeAddressLocaleIntoVarList,
} = require("../custom-vars-locale.js");

describe("address locale bar merge order (reopen + save)", () => {
  const storedBy = [
    { key: "addressLocale", type: "addressLocale", value: "BY" },
    { key: "addressStreet", type: "randomAddressStreet", value: "" },
  ];
  const storedPl = [
    { key: "addressLocale", type: "addressLocale", value: "PL" },
  ];

  it("reads BY/PL from storage before applying bar default Random", () => {
    assert.equal(addressLocaleValueFromVarList(storedBy), "BY");
    assert.equal(addressLocaleValueFromVarList(storedPl), "PL");
  });

  it("does not overwrite saved BY when bar HTML still defaults to random", () => {
    const barDefaultHtmlValue = "random";
    const wrongMerge = mergeAddressLocaleIntoVarList(storedBy, barDefaultHtmlValue);
    assert.equal(
      wrongMerge.find((v) => v.key === "addressLocale").value,
      "random",
      "documenting bug when bar is read before sync"
    );

    const barAfterSync = addressLocaleValueFromVarList(storedBy);
    const afterReopen = mergeAddressLocaleIntoVarList(storedBy, barAfterSync);
    assert.equal(afterReopen.find((v) => v.key === "addressLocale").value, "BY");

    const afterSave = mergeAddressLocaleIntoVarList(storedBy, barAfterSync);
    assert.equal(afterSave.find((v) => v.key === "addressLocale").value, "BY");
  });

  it("does not overwrite saved PL on simulated second save", () => {
    const synced = addressLocaleValueFromVarList(storedPl);
    const firstPaint = mergeAddressLocaleIntoVarList(storedPl, synced);
    const secondSave = mergeAddressLocaleIntoVarList(firstPaint, synced);
    assert.equal(secondSave.find((v) => v.key === "addressLocale").value, "PL");
  });
});