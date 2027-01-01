import { Contact, ContactField, getPermissionsAsync, requestPermissionsAsync } from 'expo-contacts';
import { Platform } from 'react-native';

const APPLE_IMPORT_FIELDS = [
  ContactField.GIVEN_NAME,
  ContactField.FAMILY_NAME,
  ContactField.FULL_NAME,
  ContactField.COMPANY,
  ContactField.EMAILS,
  ContactField.PHONES,
  ContactField.BIRTHDAY,
  ContactField.IMAGE,
  ContactField.NOTE,
];

export const MAX_CONTACT_EMAILS = 500;

export async function getContactPermission() {
  if (Platform.OS === 'web') return { granted: false, canAskAgain: false };
  return getPermissionsAsync();
}

export async function requestContactPermission() {
  if (Platform.OS === 'web') return { granted: false, canAskAgain: false };
  return requestPermissionsAsync();
}

// shortcut: phones are not matched, stored numbers are not normalized
export async function readContactEmails() {
  const details = await Contact.getAllDetails([ContactField.EMAILS]);
  const emails = [];
  const seen = new Set();
  for (const contact of details) {
    for (const entry of contact.emails || []) {
      const email = (entry.address || '').trim().toLowerCase();
      if (!email.includes('@') || seen.has(email)) continue;
      seen.add(email);
      emails.push(email);
      if (emails.length >= MAX_CONTACT_EMAILS) return emails;
    }
  }
  return emails;
}

/** Open the iOS contact picker and read the fields the manual form stores. */
export async function pickAppleContact() {
  if (Platform.OS !== 'ios') return null;
  const contact = await Contact.presentPicker();
  if (!contact) return null;
  // shortcut: iOS notes stay empty until Apple grants the contacts-notes entitlement
  return contact.getDetails(APPLE_IMPORT_FIELDS);
}
