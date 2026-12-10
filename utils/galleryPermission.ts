import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/**
 * אנדרואיד: הבחירה מהגלריה עוברת דרך Photo Picker של המערכת, שלא דורש הרשאה.
 * הרשאות READ_MEDIA_* הוסרו מהמניפסט (מדיניות Google Play), לכן לא מבקשים אותן.
 */
const ANDROID_GRANTED = {
  status: 'granted',
  granted: true,
  canAskAgain: true,
  expires: 'never',
  accessPrivileges: 'all',
} as unknown as ImagePicker.MediaLibraryPermissionResponse;

export function requestGalleryPermission(): Promise<ImagePicker.MediaLibraryPermissionResponse> {
  if (Platform.OS === 'android') return Promise.resolve(ANDROID_GRANTED);
  return ImagePicker.requestMediaLibraryPermissionsAsync();
}

export function getGalleryPermission(): Promise<ImagePicker.MediaLibraryPermissionResponse> {
  if (Platform.OS === 'android') return Promise.resolve(ANDROID_GRANTED);
  return ImagePicker.getMediaLibraryPermissionsAsync();
}

/**
 * Gallery access for a picker: «selected photos only» (iOS limited) counts as yes. A refusal opens the app's dialog
 * with «Open Settings» — iOS never shows its own prompt again once denied, so a plain alert left the user in a loop.
 */
export async function ensureGalleryAccess(): Promise<boolean> {
  if (Platform.OS === 'android') return true;
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (perm.granted || perm.accessPrivileges === 'limited') return true;
  const { promptPermissionSettings } = await import('../lib/cameraSession');
  await promptPermissionSettings('photos');
  return false;
}

/** Camera for ImagePicker.launchCameraAsync — a refusal opens the «Open Settings» dialog (no dead-end alert). */
export async function ensureCameraAccess(): Promise<boolean> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (perm.granted) return true;
  const { promptPermissionSettings } = await import('../lib/cameraSession');
  await promptPermissionSettings('camera');
  return false;
}
