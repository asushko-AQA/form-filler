// Built-in custom variable resolution (content script + Node tests).

const FIRST_NAMES = [
  "Alice", "Bob", "Carol", "David", "Emma", "Frank", "Grace", "Henry", "Iris", "James",
  "Karen", "Liam", "Mia", "Noah", "Olivia", "Paul", "Quinn", "Rachel", "Samuel", "Tina",
  "Umar", "Vera", "Walter", "Xena", "Yara", "Zachary", "Amanda", "Brian", "Chloe", "Derek",
  "Elaine", "Felix", "Gina", "Harold", "Ingrid", "Jake", "Kara", "Louis", "Monica", "Nathan",
  "Ophelia", "Peter", "Queenie", "Rita", "Scott", "Teresa", "Uma", "Victor", "Wendy", "Xavier",
  "Yvonne", "Zoe", "Aaron", "Bella", "Charles", "Diana", "Ethan", "Fiona", "George", "Hannah",
];
const LAST_NAMES = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Wilson", "Taylor",
  "Anderson", "Thomas", "Jackson", "White", "Harris", "Martin", "Thompson", "Moore", "Young", "Allen",
  "King", "Wright", "Scott", "Torres", "Nguyen", "Hill", "Flores", "Green", "Adams", "Nelson",
  "Baker", "Hall", "Rivera", "Campbell", "Mitchell", "Carter", "Roberts", "Gomez", "Phillips", "Evans",
  "Turner", "Diaz", "Parker", "Cruz", "Edwards", "Collins", "Reyes", "Stewart", "Morris", "Sanchez",
  "Rogers", "Reed", "Cook", "Morgan", "Bell", "Murphy", "Bailey", "Cooper", "Richardson", "Cox",
];

const AddressProfilesApi =
  typeof AddressProfiles !== "undefined" ? AddressProfiles : null;

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

function formatTimestamp(now) {
  const pad = (n) => String(n).padStart(2, "0");
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
}

const BUILTIN_VAR_DEFS = [
  { key: "randomFirstName", type: "randomFirstName", value: "" },
  { key: "randomLastName", type: "randomLastName", value: "" },
  { key: "timestamp", type: "timestamp", value: "" },
  { key: "addressLocale", type: "addressLocale", value: "random" },
  { key: "addressStreet", type: "randomAddressStreet", value: "" },
  { key: "addressCity", type: "randomAddressCity", value: "" },
  { key: "addressRegion", type: "randomAddressRegion", value: "" },
  { key: "addressPostal", type: "randomAddressPostal", value: "" },
  { key: "addressCountry", type: "randomAddressCountry", value: "" },
];

function buildCustomVarValues(defs) {
  const values = {};
  let list = Array.isArray(defs) ? defs.slice() : [];

  BUILTIN_VAR_DEFS.forEach(({ key, type, value }) => {
    if (!list.some((d) => d && (d.key || "").trim() === key)) {
      list.push({ key, type, value });
    }
  });

  const now = new Date();
  const ts = formatTimestamp(now);

  const addressBundle =
    AddressProfilesApi && AddressProfilesApi.buildAddressRelatedVarValues
      ? AddressProfilesApi.buildAddressRelatedVarValues(list)
      : { values: {}, shared: null };

  list.forEach((def) => {
    if (!def) return;
    const key = (def.key || "").trim();
    if (!key) return;

    if (Object.prototype.hasOwnProperty.call(addressBundle.values, key)) {
      values[key] = addressBundle.values[key];
      return;
    }

    switch (def.type) {
      case "randomFirstName":
        values[key] = rand(FIRST_NAMES);
        break;
      case "randomLastName":
        values[key] = rand(LAST_NAMES);
        break;
      case "timestamp":
        values[key] = ts;
        break;
      case "manual":
      default:
        values[key] = def.value || "";
        break;
    }
  });

  return values;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BUILTIN_VAR_DEFS,
    buildCustomVarValues,
    formatTimestamp,
  };
}

const globalRef =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (globalRef) {
  globalRef.CustomVarValues = {
    FIRST_NAMES,
    LAST_NAMES,
    rand,
    BUILTIN_VAR_DEFS,
    buildCustomVarValues,
    formatTimestamp,
  };
}