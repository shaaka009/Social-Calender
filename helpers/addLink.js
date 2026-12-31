const PERSON_ID = /^[1-9]\d{0,17}$/;

export function parseAddPersonId(value) {
  const text = Array.isArray(value) ? value[0] : value;
  const id = String(text ?? "").trim();
  return PERSON_ID.test(id) ? id : null;
}

export function addContactUrl(personId) {
  const id = parseAddPersonId(personId);
  return id ? `https://join-social.com/add/${id}` : null;
}

let pendingAddId = null;

export function rememberAddLink(personId) {
  pendingAddId = parseAddPersonId(personId);
}

export function takeAddLink() {
  const id = pendingAddId;
  pendingAddId = null;
  return id;
}
