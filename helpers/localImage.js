import { File } from 'expo-file-system';

// Expo's fetch rejects React Native's { uri, name, type } parts
// ("Unsupported FormDataPart implementation"). A File has bytes() and is accepted.
export function appendLocalImage(formData, field, uri) {
  formData.append(field, new File(uri));
}
