// Locale-coherent address presets (shared by content script and Node tests).

const ADDRESS_LOCALES = ["US", "BY", "PL"];

/** Stored/UI values for the locale setting (includes random). */
const ADDRESS_LOCALE_STORED_VALUES = ["random", ...ADDRESS_LOCALES];

const ADDRESS_LOCALE_UI_CHOICES = [
  ["random", "Random locale"],
  ["US", "United States (US)"],
  ["BY", "Belarus (BY)"],
  ["PL", "Poland (PL)"],
];

const ADDRESS_PRESETS = {
  US: [
    {
      street: "742 Main St",
      city: "New York",
      region: "NY",
      postal: "10001",
      country: "United States",
    },
    {
      street: "1200 Oak Ave",
      city: "Los Angeles",
      region: "CA",
      postal: "90012",
      country: "United States",
    },
    {
      street: "88 Maple Blvd Apt 4",
      city: "Chicago",
      region: "IL",
      postal: "60601",
      country: "United States",
    },
    {
      street: "501 Cedar Ln",
      city: "Houston",
      region: "TX",
      postal: "77002",
      country: "United States",
    },
    {
      street: "300 Pine Rd",
      city: "Phoenix",
      region: "AZ",
      postal: "85004",
      country: "United States",
    },
  ],
  BY: [
    {
      street: "ул. Независимости, 12-34",
      city: "Минск",
      region: "Минская область",
      postal: "220030",
      country: "Беларусь",
    },
    {
      street: "пр-т Победителей, 89",
      city: "Минск",
      region: "Минская область",
      postal: "220004",
      country: "Беларусь",
    },
    {
      street: "ул. Советская, 15",
      city: "Гродно",
      region: "Гродненская область",
      postal: "230023",
      country: "Беларусь",
    },
    {
      street: "ул. Ленина, 42",
      city: "Брест",
      region: "Брестская область",
      postal: "224016",
      country: "Беларусь",
    },
    {
      street: "ул. Карла Маркса, 7",
      city: "Витебск",
      region: "Витебская область",
      postal: "210001",
      country: "Беларусь",
    },
  ],
  PL: [
    {
      street: "ul. Marszałkowska 10/5",
      city: "Warszawa",
      region: "mazowieckie",
      postal: "00-001",
      country: "Polska",
    },
    {
      street: "ul. Floriańska 18",
      city: "Kraków",
      region: "małopolskie",
      postal: "31-019",
      country: "Polska",
    },
    {
      street: "ul. Piotrkowska 92/4",
      city: "Łódź",
      region: "łódzkie",
      postal: "90-004",
      country: "Polska",
    },
    {
      street: "ul. Długa 22",
      city: "Gdańsk",
      region: "pomorskie",
      postal: "80-827",
      country: "Polska",
    },
    {
      street: "ul. Świdnicka 6",
      city: "Wrocław",
      region: "dolnośląskie",
      postal: "50-068",
      country: "Polska",
    },
  ],
};

function defaultRandom() {
  return Math.random();
}

function sanitizeAddressLocaleStoredValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === "random") {
    return { value: "random", migrated: false };
  }
  const upper = raw.toUpperCase();
  if (ADDRESS_LOCALES.includes(upper)) {
    return { value: upper, migrated: false };
  }
  return { value: "random", migrated: true, previous: raw };
}

function normalizeAddressLocale(value) {
  const { value: stored } = sanitizeAddressLocaleStoredValue(value);
  if (stored === "random") {
    return null;
  }
  return stored;
}

function pickAddressLocale(localeValue, randomFn = defaultRandom) {
  const normalized = normalizeAddressLocale(localeValue);
  if (normalized) {
    return normalized;
  }
  const index = Math.floor(randomFn() * ADDRESS_LOCALES.length);
  return ADDRESS_LOCALES[index];
}

function pickAddress(localeValue, randomFn = defaultRandom) {
  const locale = pickAddressLocale(localeValue, randomFn);
  const pool = ADDRESS_PRESETS[locale];
  if (!pool || !pool.length) {
    return {
      street: "",
      city: "",
      region: "",
      postal: "",
      country: "",
      locale: "US",
    };
  }
  const index = Math.floor(randomFn() * pool.length);
  const chosen = pool[index];
  return {
    street: chosen.street,
    city: chosen.city,
    region: chosen.region,
    postal: chosen.postal,
    country: chosen.country,
    locale,
  };
}

function resolveAddressLocaleFromDefs(defs) {
  const list = Array.isArray(defs) ? defs : [];
  for (const def of list) {
    if (!def || def.type !== "addressLocale") continue;
    return pickAddressLocale(def.value);
  }
  return pickAddressLocale("random");
}

const ADDRESS_VAR_TYPES = new Set([
  "addressLocale",
  "randomAddressStreet",
  "randomAddressCity",
  "randomAddressRegion",
  "randomAddressPostal",
  "randomAddressCountry",
]);

function valueForAddressVarType(type, shared) {
  switch (type) {
    case "addressLocale":
      return shared.locale;
    case "randomAddressStreet":
      return shared.street;
    case "randomAddressCity":
      return shared.city;
    case "randomAddressRegion":
      return shared.region;
    case "randomAddressPostal":
      return shared.postal;
    case "randomAddressCountry":
      return shared.country;
    default:
      return null;
  }
}

/**
 * Expand address-related custom var defs into values using one coherent preset per call.
 */
function buildAddressRelatedVarValues(defs, randomFn = defaultRandom) {
  const list = Array.isArray(defs) ? defs : [];
  const localeVar = list.find((d) => d && d.type === "addressLocale");
  const localeHint =
    localeVar && localeVar.value != null ? localeVar.value : "random";
  const shared = pickAddress(localeHint, randomFn);
  const values = {};

  list.forEach((def) => {
    if (!def || !ADDRESS_VAR_TYPES.has(def.type)) return;
    const key = (def.key || "").trim();
    if (!key) return;
    const v = valueForAddressVarType(def.type, shared);
    if (v != null) values[key] = v;
  });

  return { values, shared };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ADDRESS_LOCALES,
    ADDRESS_LOCALE_STORED_VALUES,
    ADDRESS_LOCALE_UI_CHOICES,
    ADDRESS_PRESETS,
    ADDRESS_VAR_TYPES,
    sanitizeAddressLocaleStoredValue,
    normalizeAddressLocale,
    pickAddressLocale,
    pickAddress,
    resolveAddressLocaleFromDefs,
    buildAddressRelatedVarValues,
    valueForAddressVarType,
  };
}

const addressProfilesGlobal =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (addressProfilesGlobal) {
  addressProfilesGlobal.AddressProfiles = {
    ADDRESS_LOCALES,
    ADDRESS_LOCALE_STORED_VALUES,
    ADDRESS_LOCALE_UI_CHOICES,
    ADDRESS_PRESETS,
    ADDRESS_VAR_TYPES,
    sanitizeAddressLocaleStoredValue,
    normalizeAddressLocale,
    pickAddressLocale,
    pickAddress,
    resolveAddressLocaleFromDefs,
    buildAddressRelatedVarValues,
    valueForAddressVarType,
  };
}