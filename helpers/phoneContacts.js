import { Contact, ContactField, getPermissionsAsync, requestPermissionsAsync } from 'expo-contacts';
import { Platform } from 'react-native';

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
