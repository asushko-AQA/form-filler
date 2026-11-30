// Match form field hints (e.g. data-automation-id) to address components.

function normalizeFieldHint(hint) {
  return String(hint ?? "").toLowerCase();
}

const ADDRESS_KNOWN_FIELD_PATTERNS = [
  /address|street|addr/,
  /city|town/,
  /state|province|region|oblast|wojew/,
  /zip|postal|postcode|pocztowy|индекс/,
  /country/,
];

function isKnownAddressRelatedHint(hint) {
  const s = normalizeFieldHint(hint);
  if (!s) return false;
  return ADDRESS_KNOWN_FIELD_PATTERNS.some((re) => re.test(s));
}

function matchAddressComponent(hint, address) {
  if (!address) return null;
  const s = normalizeFieldHint(hint);
  const region = address.region ?? address.state;
  const postal = address.postal ?? address.zip;

  if (/zip|postal|postcode|pocztowy|индекс/.test(s)) return postal;
  if (/state|province|region|oblast|wojew/.test(s)) return region;
  if (/city|town|miejscowo/.test(s)) return address.city;
  if (/country/.test(s)) return address.country;
  if (/address|street|addr/.test(s)) return address.street;

  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ADDRESS_KNOWN_FIELD_PATTERNS,
    normalizeFieldHint,
    isKnownAddressRelatedHint,
    matchAddressComponent,
  };
}

const matcherGlobal =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (matcherGlobal) {
  matcherGlobal.AddressFieldMatcher = {
    ADDRESS_KNOWN_FIELD_PATTERNS,
    normalizeFieldHint,
    isKnownAddressRelatedHint,
    matchAddressComponent,
  };
}