import { useEffect, useState } from 'react';
import { apiBlob, type User } from './api';

// The picture needs the sign-in token, so it is fetched and shown from a blob URL. One fetch per picture version.
const cache = new Map<string, Promise<string | null>>();

function avatarUrl(user: User): Promise<string | null> {
  const key = `${user.id}:${user.avatar_updated_at}`;
  let url = cache.get(key);
  if (!url) {
    url = apiBlob('/api/me/avatar').then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null);
    cache.set(key, url);
  }
  return url;
}

export function useAvatarUrl(user: User | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!user?.avatar_updated_at) { setUrl(null); return; }
    let live = true;
    avatarUrl(user).then((u) => live && setUrl(u));
    return () => { live = false; };
  }, [user?.id, user?.avatar_updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

export function Avatar({ user, size = 40 }: { user: User; size?: number }) {
  const url = useAvatarUrl(user);
  const initial = (user.display_name || user.username).trim().charAt(0).toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {url ? <img src={url} alt="" /> : initial}
    </span>
  );
}

const SIZE = 256;

/**
 * Crops a chosen picture to a centred square, shrinks it to 256×256 and re-encodes it. Re-encoding drops the photo's
 * metadata (GPS position, camera details), so none of it leaves the device. Returns a data: URL for the server.
 */
export async function preparePicture(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error("Couldn't read that picture. Try a JPEG or PNG.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Couldn't process that picture");
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  // Browsers without WebP encoding hand back a PNG; JPEG is smaller for photos.
  const final = blob && blob.type === 'image/webp' ? blob : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!final) throw new Error("Couldn't process that picture");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't process that picture"));
    reader.readAsDataURL(final);
  });
}
