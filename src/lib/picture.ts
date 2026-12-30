import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

// Lets someone choose a photo, then crops and shrinks it to a small square.
// Returns base64 JPEG, or null if they changed their mind.
export async function pickPicture(): Promise<string | null> {
  const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  const a = got.canceled ? null : got.assets[0];
  if (!a) return null;
  const size = Math.min(a.width, a.height);
  const edit = ImageManipulator.manipulate(a.uri);
  if (size > 0) edit.crop({ originX: Math.floor((a.width - size) / 2), originY: Math.floor((a.height - size) / 2), width: size, height: size });
  edit.resize({ width: 320, height: 320 });
  const small = await (await edit.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!small.base64) throw new Error('That picture didn’t work. Try another one.');
  return small.base64.replace(/^data:[^,]*,/, '');
}
