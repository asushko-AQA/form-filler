// Address locale helpers shared by popup/sidepanel UI (testable in Node).

const ADDRESS_LOCALE_VAR_KEY = "addressLocale";

function listSanitizeAddressLocaleValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === "random") {
    return { value: "random", migrated: false };
  }
  const upper = raw.toUpperCase();
  if (["US", "BY", "PL"].includes(upper)) {
    return { value: upper, migrated: false };
  }
  return { value: "random", migrated: true, previous: raw };
}

function addressLocaleValueFromVarList(vars, defaultValue = "random") {
  const list = Array.isArray(vars) ? vars : [];
  const localeVar = list.find((v) => v && v.key === ADDRESS_LOCALE_VAR_KEY);
  const raw =
    localeVar && localeVar.value != null ? localeVar.value : defaultValue;
  return listSanitizeAddressLocaleValue(raw).value;
}

function mergeAddressLocaleIntoVarList(vars, localeValue) {
  const list = Array.isArray(vars) ? vars.slice() : [];
  const value = localeValue || "random";
  const existingIdx = list.findIndex((v) => v && v.key === ADDRESS_LOCALE_VAR_KEY);
  const entry = {
    key: ADDRESS_LOCALE_VAR_KEY,
    type: "addressLocale",
    value,
  };
  if (existingIdx >= 0) {
    list[existingIdx] = { ...list[existingIdx], ...entry };
  } else {
    list.push(entry);
  }
  return list;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ADDRESS_LOCALE_VAR_KEY,
    listSanitizeAddressLocaleValue,
    addressLocaleValueFromVarList,
    mergeAddressLocaleIntoVarList,
  };
}

const globalRef =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : this;

if (globalRef) {
  globalRef.CustomVarsLocale = {
    ADDRESS_LOCALE_VAR_KEY,
    listSanitizeAddressLocaleValue,
    addressLocaleValueFromVarList,
    mergeAddressLocaleIntoVarList,
  };
}