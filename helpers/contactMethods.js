import { isPhoneContactType } from "./common.js";

/**
 * Default contact-method types. Aliases match what people type (`inst`, `ig`)
 * and older stored labels (`Twitter`).
 */
export const CONTACT_TYPES = [
  { label: "Phone", aliases: ["phone", "mobile", "cell", "work phone"], kind: "phone", placeholder: "Enter phone" },
  { label: "Email", aliases: ["email", "e-mail", "mail", "contact email"], kind: "email", placeholder: "name@example.com" },
  { label: "WhatsApp", aliases: ["whatsapp", "whats app", "wa"], kind: "whatsapp", placeholder: "Phone number" },
  { label: "Website", aliases: ["website", "url", "site", "web"], kind: "website", placeholder: "example.com" },
  { label: "Instagram", aliases: ["instagram", "insta", "ig"], kind: "instagram", placeholder: "username or URL" },
  { label: "Snapchat", aliases: ["snapchat", "snap"], kind: "snapchat", placeholder: "Username or URL" },
  { label: "LinkedIn", aliases: ["linkedin", "linked in"], kind: "linkedin", placeholder: "Username or URL" },
  { label: "X", aliases: ["x", "twitter"], kind: "x", placeholder: "username or URL" },
  { label: "TikTok", aliases: ["tiktok", "tik tok"], kind: "tiktok", placeholder: "username or URL" },
  { label: "Facebook", aliases: ["facebook", "fb"], kind: "facebook", placeholder: "Username or URL" },
  { label: "Telegram", aliases: ["telegram", "tg"], kind: "telegram", placeholder: "username or URL" },
];

/** Kinds people write with a leading @. LinkedIn and Facebook usernames are not. */
const HANDLE_KINDS = new Set(["instagram", "snapchat", "x", "tiktok", "telegram"]);

const fold = (value) => String(value || "").trim().toLowerCase();

const TYPE_BY_KEY = new Map();
for (const entry of CONTACT_TYPES) {
  TYPE_BY_KEY.set(fold(entry.label), entry);
  for (const alias of entry.aliases) TYPE_BY_KEY.set(fold(alias), entry);
}

export function resolveContactType(type) {
  const key = fold(type);
  if (!key) return null;
  if (TYPE_BY_KEY.has(key)) return TYPE_BY_KEY.get(key);
  if (key.includes("email")) return TYPE_BY_KEY.get("email");
  if (isPhoneContactType(type)) return TYPE_BY_KEY.get("phone");
  return null;
}

/** Canonical label when `type` is a known name or alias; otherwise the trimmed input. */
export function canonicalContactType(type) {
  const trimmed = String(type || "").trim();
  return resolveContactType(trimmed)?.label || trimmed;
}

/**
 * Suggestions for the type field. Empty query returns the full default list.
 * An exact canonical match returns nothing so the list closes after a pick.
 */
export function matchContactTypes(query) {
  const q = fold(query);
  if (q && resolveContactType(query)?.label === String(query || "").trim()) return [];
  if (!q) return CONTACT_TYPES.map((entry) => entry.label);
  return CONTACT_TYPES.filter((entry) => {
    if (fold(entry.label).startsWith(q)) return true;
    return entry.aliases.some((alias) => fold(alias).startsWith(q));
  }).map((entry) => entry.label);
}

export function keyboardForContactType(type) {
  const kind = resolveContactType(type)?.kind;
  if (kind === "phone" || kind === "whatsapp") return "phone-pad";
  if (kind === "email") return "email-address";
  if (kind === "website") return "url";
  return "default";
}

export function placeholderForContactType(type) {
  return resolveContactType(type)?.placeholder || (type ? `Enter ${String(type).toLowerCase()}` : "Enter info");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}([/:?#].*)?$/i;

const httpUrl = (value) => {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
};

const asHttpUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return httpUrl(raw);
  if (DOMAIN.test(raw)) return httpUrl(`https://${raw}`);
  return null;
};

const handleOf = (value) => String(value || "").trim().replace(/^@+/, "").replace(/^\/+/, "");

const looksLikeTelegramPhone = (type, value) => (
  resolveContactType(type)?.kind === "telegram"
  && /^\+?\d{8,}$/.test(String(value || "").replace(/[\s()-]/g, ""))
);

/** True when this contact method should show a fixed, uneditable @. */
export function showsHandlePrefix(type, value) {
  if (!HANDLE_KINDS.has(resolveContactType(type)?.kind)) return false;
  const raw = String(value || "").trim();
  if (!raw) return true;
  if (asHttpUrl(raw)) return false;
  if (looksLikeTelegramPhone(type, raw)) return false;
  return true;
}

/** Handle text for the edit field: drop a typed or pasted leading @. */
export function handleFieldValue(type, value) {
  const raw = String(value ?? "");
  if (!showsHandlePrefix(type, raw)) return raw;
  return raw.replace(/^\s*@+/, "");
}

/** Read-only contact text, with one @ in front of a social handle. */
export function displayContactValue(type, value) {
  const raw = String(value || "").trim();
  if (!raw || !showsHandlePrefix(type, raw)) return raw;
  const handle = raw.replace(/^@+/, "");
  return handle ? `@${handle}` : "";
}

const digitsOf = (value) => String(value || "").replace(/[^\d+]/g, "");

const telHref = (value) => {
  const digits = digitsOf(value);
  return digits ? `tel:${digits}` : null;
};

const mailHref = (value) => {
  const email = String(value || "").trim();
  return EMAIL.test(email) ? `mailto:${email}` : null;
};

const pathHref = (base, value, { at = false } = {}) => {
  const existing = asHttpUrl(value);
  if (existing) return existing;
  const handle = handleOf(value);
  if (!handle || /\s/.test(handle)) return null;
  return `${base}${at ? "@" : ""}${handle}`;
};

/** Openable URL for a stored contact method, or null when it should stay plain text. */
export function contactHref(type, value) {
  const raw = String(value || "").trim();
  if (!raw || raw === "-" || raw === "—") return null;

  const existing = asHttpUrl(raw);
  const kind = resolveContactType(type)?.kind;

  if (kind === "phone") return telHref(raw);
  if (kind === "email") return mailHref(raw) || existing;
  if (kind === "whatsapp") {
    if (existing) return existing;
    const digits = digitsOf(raw).replace(/^\+/, "");
    return digits.length >= 8 ? `https://wa.me/${digits}` : null;
  }
  if (kind === "website") return existing;
  if (kind === "instagram") return pathHref("https://instagram.com/", raw);
  if (kind === "snapchat") return pathHref("https://www.snapchat.com/add/", raw);
  if (kind === "linkedin") {
    if (existing) return existing;
    const handle = handleOf(raw);
    if (!handle || /\s/.test(handle)) return null;
    if (/^(in|company|school)\//i.test(handle)) return `https://www.linkedin.com/${handle}`;
    return `https://www.linkedin.com/in/${handle}`;
  }
  if (kind === "x") return pathHref("https://x.com/", raw);
  if (kind === "tiktok") return pathHref("https://www.tiktok.com/", raw, { at: true });
  if (kind === "facebook") return pathHref("https://facebook.com/", raw);
  if (kind === "telegram") {
    if (existing) return existing;
    const digits = digitsOf(raw);
    if (/^\+?\d{8,}$/.test(raw.replace(/[\s()-]/g, ""))) return `https://t.me/${digits}`;
    return pathHref("https://t.me/", raw);
  }

  if (existing) return existing;
  if (EMAIL.test(raw)) return mailHref(raw);
  if (isPhoneContactType(type)) return telHref(raw);
  return null;
}
