const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
require("../address-profiles.js");
const { ADDRESS_PRESETS } = require("../address-profiles.js");
require("../custom-var-values.js");
const { buildCustomVarValues, BUILTIN_VAR_DEFS } = require("../custom-var-values.js");

function seqRandom(seq) {
  let i = 0;
  return () => {
    const v = seq[i] ?? seq[seq.length - 1];
    i += 1;
    return v;
  };
}

describe("buildCustomVarValues built-in address variables", () => {
  it("includes address fields in built-in defs", () => {
    const keys = BUILTIN_VAR_DEFS.map((d) => d.key);
    assert.ok(keys.includes("addressStreet"));
    assert.ok(keys.includes("addressCity"));
    assert.ok(keys.includes("addressLocale"));
  });

  it("resolves {{addressStreet}} and {{addressCity}} without manual custom var rows", () => {
    const values = buildCustomVarValues([]);
    assert.ok(values.addressStreet);
    assert.ok(values.addressCity);
    assert.ok(values.addressPostal);
    assert.ok(Object.keys(ADDRESS_PRESETS).includes(values.addressLocale));
    assert.equal(values.addressCity, values.addressCity);
  });

  it("respects stored addressLocale BY for built-in address keys", () => {
    const values = buildCustomVarValues([
      { key: "addressLocale", type: "addressLocale", value: "BY" },
    ]);
    assert.equal(values.addressLocale, "BY");
    const streets = ADDRESS_PRESETS.BY.map((p) => p.street);
    assert.ok(streets.includes(values.addressStreet));
    const cities = ADDRESS_PRESETS.BY.map((p) => p.city);
    assert.ok(cities.includes(values.addressCity));
  });
});