import type { MediaAsset } from '../types/store';

async function optimizeOversizedImage(file: File): Promise<File> {
  const compressible = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/bmp'];
  // Leave small files, GIFs, SVGs, AVIFs, and HEIC untouched unless huge & canvas-decodable
  if (file.size <= 3.5 * 1024 * 1024 || !compressible.includes(file.type.toLowerCase())) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const maxDim = 2200;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (!width || !height) return file;

    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outType, 0.88)
    );
    if (!blob) return file;

    const cleanName = file.name.replace(/\.[^.]+$/, '') + (outType === 'image/png' ? '.png' : '.jpg');
    return new File([blob], cleanName, { type: outType });
  } catch {
    return file;
  }
}

export async function uploadAdminImage(
  rawFile: File,
  adminToken: string,
  options?: { folder?: string; altText?: string }
): Promise<MediaAsset> {
  const file = await optimizeOversizedImage(rawFile);
  const form = new FormData();
  form.append('file', file);
  form.append('alt_text', options?.altText || rawFile.name.replace(/\.[^.]+$/, '') || 'CBJ Image');
  form.append('folder', options?.folder || 'uploads');

  const res = await fetch('/api/admin/media/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(res.ok ? 'Invalid server response' : `Upload failed (HTTP ${res.status})`);
  }

  if (!res.ok || !data?.asset) {
    throw new Error(data?.error || `Upload failed (HTTP ${res.status})`);
  }

  return data.asset as MediaAsset;
}
