const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  matchAddressComponent,
  isKnownAddressRelatedHint,
  ADDRESS_KNOWN_FIELD_PATTERNS,
} = require("../address-field-matcher.js");
const { pickAddress } = require("../address-profiles.js");

describe("matchAddressComponent", () => {
  const us = pickAddress("US", () => 0);
  const by = pickAddress("BY", () => 0);
  const pl = pickAddress("PL", () => 0);

  it("keeps US state and zip matching", () => {
    assert.equal(matchAddressComponent("mailing_state", us), us.region);
    assert.equal(matchAddressComponent("billing_zip", us), us.postal);
    assert.equal(matchAddressComponent("home_street", us), us.street);
  });

  it("matches Belarus oblast and index hints", () => {
    assert.equal(matchAddressComponent("home_oblast", by), by.region);
    assert.equal(matchAddressComponent("addr_индекс", by), by.postal);
    assert.equal(matchAddressComponent("shipping_street", by), by.street);
  });

  it("matches Poland województwo and kod pocztowy", () => {
    assert.equal(matchAddressComponent("addr_wojewodztwo", pl), pl.region);
    assert.equal(matchAddressComponent("kod_pocztowy", pl), pl.postal);
    assert.equal(matchAddressComponent("city_name", pl), pl.city);
  });

  it("supports legacy profile field names state and zip", () => {
    const legacy = {
      street: "1 Main",
      city: "X",
      state: "NY",
      zip: "10001",
      country: "United States",
    };
    assert.equal(matchAddressComponent("province", legacy), "NY");
    assert.equal(matchAddressComponent("postcode", legacy), "10001");
  });
});

describe("isKnownAddressRelatedHint", () => {
  it("recognizes extended QA field ids for Fields tab scan", () => {
    assert.equal(isKnownAddressRelatedHint("user_oblast"), true);
    assert.equal(isKnownAddressRelatedHint("addr_wojewodztwo"), true);
    assert.equal(isKnownAddressRelatedHint("kod_pocztowy"), true);
    assert.equal(isKnownAddressRelatedHint("field_индекс"), true);
    assert.equal(isKnownAddressRelatedHint("unrelated_widget"), false);
  });

  it("exports patterns used by the Fields tab known-field list", () => {
    assert.ok(Array.isArray(ADDRESS_KNOWN_FIELD_PATTERNS));
    assert.ok(ADDRESS_KNOWN_FIELD_PATTERNS.some((re) => re.test("oblast")));
    assert.ok(ADDRESS_KNOWN_FIELD_PATTERNS.some((re) => re.test("wojew")));
    assert.ok(ADDRESS_KNOWN_FIELD_PATTERNS.some((re) => re.test("pocztowy")));
    assert.ok(ADDRESS_KNOWN_FIELD_PATTERNS.some((re) => re.test("индекс")));
  });
});