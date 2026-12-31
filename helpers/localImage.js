import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Platform } from 'react-native';

// Expo's fetch rejects React Native's { uri, name, type } parts
// ("Unsupported FormDataPart implementation"). A File has bytes() and is accepted.
export function appendLocalImage(formData, field, uri) {
  formData.append(field, new File(uri));
}

// Square crop uses the old iOS picker, which reads the whole library before it
// appears. A phone library takes several seconds; the simulator's does not.
// The current picker opens immediately. Avatars crop to a circle on screen.
export async function pickSquareImage() {
  if (Platform.OS === 'android') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Please allow photo library access to choose a photo.');
      return null;
    }
  }
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.8,
    });
    if (result.canceled) return null;
    // iPhone library photos stay HEIC; the server rejects those as not an image.
    return resizeGalleryImage(result.assets[0].uri);
  } catch {
    Alert.alert('Error', 'Failed to pick image');
    return null;
  }
}

// Matches the size the server stores, and keeps uploads under its 2048 px limit.
const GALLERY_MAX_SIZE = 1600;

/** Shrink a picked photo and re-encode it as JPEG, which also converts HEIC. */
export async function resizeGalleryImage(uri) {
  const context = ImageManipulator.manipulate(uri, { maxWidth: GALLERY_MAX_SIZE, maxHeight: GALLERY_MAX_SIZE });
  const image = await context.renderAsync();
  const result = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return result.uri;
}
