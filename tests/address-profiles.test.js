const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  ADDRESS_PRESETS,
  pickAddress,
  pickAddressLocale,
  normalizeAddressLocale,
  sanitizeAddressLocaleStoredValue,
  buildAddressRelatedVarValues,
} = require("../address-profiles.js");

function seqRandom(seq) {
  let i = 0;
  return () => {
    const v = seq[i] ?? seq[seq.length - 1];
    i += 1;
    return v;
  };
}

describe("pickAddressLocale", () => {
  it("accepts US, BY, PL explicitly", () => {
    assert.equal(pickAddressLocale("US"), "US");
    assert.equal(pickAddressLocale("by"), "BY");
    assert.equal(pickAddressLocale("Pl"), "PL");
  });

  it("treats random and empty as unspecified", () => {
    assert.equal(normalizeAddressLocale("random"), null);
    assert.equal(normalizeAddressLocale(""), null);
  });

  it("picks a random locale for unknown stored values instead of forcing US", () => {
    const fromUsPool = pickAddressLocale("de", () => 0);
  assert.equal(fromUsPool, "US");
    const fromByPool = pickAddressLocale("Belarus", () => 0.45);
    assert.equal(fromByPool, "BY");
  });
});

describe("sanitizeAddressLocaleStoredValue", () => {
  it("keeps explicit random and country codes", () => {
    assert.deepEqual(sanitizeAddressLocaleStoredValue("random"), {
      value: "random",
      migrated: false,
    });
    assert.deepEqual(sanitizeAddressLocaleStoredValue("PL"), {
      value: "PL",
      migrated: false,
    });
  });

  it("migrates invalid free-text values to random", () => {
    assert.deepEqual(sanitizeAddressLocaleStoredValue("Belarus"), {
      value: "random",
      migrated: true,
      previous: "Belarus",
    });
    assert.deepEqual(sanitizeAddressLocaleStoredValue("de"), {
      value: "random",
      migrated: true,
      previous: "de",
    });
  });

  it("normalizes case without treating it as invalid", () => {
    assert.deepEqual(sanitizeAddressLocaleStoredValue("us"), {
      value: "US",
      migrated: false,
    });
  });
});

describe("buildAddressRelatedVarValues invalid locale storage", () => {
  it("does not force US when addressLocale value is invalid text", () => {
    const randomDefs = [
      { key: "addressLocale", type: "addressLocale", value: "Belarus" },
      { key: "addressPostal", type: "randomAddressPostal", value: "" },
    ];
    const { values, shared } = buildAddressRelatedVarValues(
      randomDefs,
      seqRandom([0.45, 0])
    );
    assert.equal(shared.locale, "BY");
    assert.equal(values.addressLocale, "BY");
  });
});

describe("pickAddress", () => {
  it("returns a full preset object for US without mixing locales", () => {
    const address = pickAddress("US", seqRandom([0, 0]));
    const expected = ADDRESS_PRESETS.US[0];
    assert.equal(address.street, expected.street);
    assert.equal(address.city, expected.city);
    assert.equal(address.region, expected.region);
    assert.equal(address.postal, expected.postal);
    assert.equal(address.country, expected.country);
    assert.equal(address.locale, "US");
  });

  it("includes Belarus example from issue #4", () => {
    const address = pickAddress("BY", seqRandom([0, 0]));
    assert.match(address.street, /Независимости/);
    assert.equal(address.city, "Минск");
    assert.equal(address.region, "Минская область");
    assert.match(address.postal, /^\d{6}$/);
    assert.equal(address.locale, "BY");
  });

  it("includes Poland example with hyphenated postal code", () => {
    const address = pickAddress("PL", seqRandom([0, 0]));
    assert.match(address.street, /Marszałkowska/);
    assert.equal(address.city, "Warszawa");
    assert.match(address.postal, /^\d{2}-\d{3}$/);
    assert.equal(address.locale, "PL");
  });
});

describe("buildAddressRelatedVarValues", () => {
  const defs = [
    { key: "addressLocale", type: "addressLocale", value: "BY" },
    { key: "addressStreet", type: "randomAddressStreet", value: "" },
    { key: "addressCity", type: "randomAddressCity", value: "" },
    { key: "addressRegion", type: "randomAddressRegion", value: "" },
    { key: "addressPostal", type: "randomAddressPostal", value: "" },
  ];

  it("uses one coherent address for all related variables in a fill", () => {
    const { values, shared } = buildAddressRelatedVarValues(defs, seqRandom([0, 0]));
    assert.equal(values.addressLocale, "BY");
    assert.equal(values.addressStreet, shared.street);
    assert.equal(values.addressCity, shared.city);
    assert.equal(values.addressRegion, shared.region);
    assert.equal(values.addressPostal, shared.postal);
    assert.equal(values.addressCity, shared.city);
    assert.notEqual(values.addressStreet, ADDRESS_PRESETS.US[0].street);
  });

  it("respects addressLocale variable value random", () => {
    const randomDefs = [
      { key: "addressLocale", type: "addressLocale", value: "random" },
      { key: "addressPostal", type: "randomAddressPostal", value: "" },
    ];
    const { values, shared } = buildAddressRelatedVarValues(
      randomDefs,
      seqRandom([0.99, 0])
    );
    assert.equal(values.addressLocale, shared.locale);
    assert.ok(ADDRESS_PRESETS[shared.locale].some((p) => p.postal === values.addressPostal));
  });
});