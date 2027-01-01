import { isPhoneContactType } from "./common.js";

const fold = (value) => String(value || "").trim().toLowerCase();

const digitsOf = (value) => String(value || "").replace(/\D/g, "");

/** Last 10 digits when the number is long enough; otherwise the digits as stored. */
export function phoneMatchKey(value) {
  const digits = digitsOf(value);
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

const uniqueValues = (values) => {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const trimmed = String(value || "").trim();
    if (!trimmed) continue;
    const key = fold(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
};

const pad = (n) => String(n).padStart(2, "0");

// shortcut: a birthday with no year is left blank, the manual form requires a year
const birthdayFrom = (birthday) => {
  if (!birthday?.year || !birthday.month || !birthday.day) return null;
  return `${birthday.year}-${pad(birthday.month)}-${pad(birthday.day)}`;
};

/**
 * Map one Apple contact onto the fields the manual form already stores.
 * First email goes on the form; first phone and the rest go to contact methods.
 */
export function manualFieldsFromAppleContact(details = {}) {
  const given = String(details.givenName || "").trim();
  const family = String(details.familyName || "").trim();
  const company = String(details.company || "").trim();
  const full = String(details.fullName || "").trim();
  const emails = uniqueValues((details.emails || []).map((entry) => entry?.address));
  const phones = uniqueValues((details.phones || []).map((entry) => entry?.number));

  return {
    first_name: given || company || full.split(/\s+/)[0] || family,
    last_name: family,
    organization: company,
    email: emails[0] || "",
    birthday: birthdayFrom(details.birthday),
    notes: String(details.note || "").trim(),
    image: details.image || null,
    phone: phones[0] || "",
    extra_contacts: [
      ...phones.slice(1).map((value) => ({ type: "Phone", value })),
      ...emails.slice(1).map((value) => ({ type: "Email", value })),
    ],
  };
}

const collectEmailsAndPhones = (email, phone, extraContacts) => {
  const emails = [];
  const phones = [];
  const addEmail = (value) => {
    const key = fold(value);
    if (key.includes("@")) emails.push(key);
  };
  const addPhone = (value) => {
    const key = phoneMatchKey(value);
    if (key) phones.push(key);
  };

  addEmail(email);
  addPhone(phone);
  for (const entry of Array.isArray(extraContacts) ? extraContacts : []) {
    const type = fold(entry?.type);
    if (type.includes("email")) addEmail(entry?.value);
    else if (isPhoneContactType(entry?.type)) addPhone(entry?.value);
  }
  return { emails, phones };
};

/**
 * True when `incoming` shares an email or phone with an accepted saved contact.
 * `connections` is the list GET /api/connections/ already returns.
 */
export function savedContactSharesEmailOrPhone(connections, incoming) {
  const next = collectEmailsAndPhones(incoming?.email, incoming?.phone, incoming?.extra_contacts);
  if (!next.emails.length && !next.phones.length) return false;
  const emailSet = new Set(next.emails);
  const phoneSet = new Set(next.phones);

  for (const connection of connections || []) {
    if (connection?.status && connection.status !== "accepted") continue;
    const target = connection?.target || {};
    const saved = collectEmailsAndPhones(target.email, target.phone, target.extra_contacts);
    if (saved.emails.some((email) => emailSet.has(email))) return true;
    if (saved.phones.some((phone) => phoneSet.has(phone))) return true;
  }
  return false;
}
