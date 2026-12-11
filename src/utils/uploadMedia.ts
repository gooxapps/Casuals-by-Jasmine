import type { MediaAsset } from '../types/store';
import { apiUrl } from '../lib/apiBase';

async function optimizeOversizedImage(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  // Never rasterize SVGs or small files; preserve animated GIFs unless huge
  if (mime === 'image/svg+xml') return file;
  if (mime === 'image/gif' && file.size <= 3.5 * 1024 * 1024) return file;
  if (file.size <= 2.2 * 1024 * 1024) return file;

  try {
    let width = 0;
    let height = 0;
    let drawSource: CanvasImageSource | null = null;
    let cleanup: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        drawSource = bitmap;
        cleanup = () => bitmap.close();
      } catch {
        // Fallback to HTMLImageElement below
      }
    }

    if (!drawSource) {
      const objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
      cleanup = () => URL.revokeObjectURL(objectUrl);
    }

    if (!width || !height || !drawSource) {
      cleanup?.();
      return file;
    }

    const attempts: { maxDim: number; type: string; quality: number }[] = [
      { maxDim: 2200, type: mime === 'image/png' ? 'image/png' : 'image/jpeg', quality: 0.88 },
      { maxDim: 1800, type: 'image/jpeg', quality: 0.85 },
      { maxDim: 1400, type: 'image/jpeg', quality: 0.78 },
    ];

    try {
      for (const attempt of attempts) {
        let w = width;
        let h = height;
        if (w > attempt.maxDim || h > attempt.maxDim) {
          const ratio = Math.min(attempt.maxDim / w, attempt.maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        if (attempt.type === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(drawSource, 0, 0, w, h);

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, attempt.type, attempt.quality)
        );
        if (blob && blob.size <= 3.2 * 1024 * 1024) {
          const baseName = (file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
          const ext = attempt.type === 'image/png' ? '.png' : '.jpg';
          return new File([blob], `${baseName}${ext}`, { type: attempt.type });
        }
      }
    } finally {
      cleanup?.();
    }

    return file;
  } catch {
    return file;
  }
}

export async function uploadAdminImage(
  rawFile: File,
  adminToken: string | null,
  options?: { folder?: string; altText?: string }
): Promise<MediaAsset> {
  const file = await optimizeOversizedImage(rawFile);
  const form = new FormData();
  const safeFileName = rawFile.name && rawFile.name.trim() ? rawFile.name : file.name || 'upload.jpg';
  form.append('file', file, file.name || safeFileName);
  form.append('alt_text', options?.altText || safeFileName.replace(/\.[^.]+$/, '') || 'CBJ Image');
  form.append('folder', options?.folder || 'uploads');

  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }

  const res = await fetch(apiUrl('/api/admin/media/upload'), {
    method: 'POST',
    credentials: 'include',
    headers,
    body: form,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (res.status === 413) {
      throw new Error('Image is too large for upload (limit ~4MB). Please select a smaller image.');
    }
    throw new Error(res.ok ? 'Invalid server response' : `Upload failed (HTTP ${res.status})`);
  }

  if (!res.ok || !data?.asset) {
    throw new Error(data?.error || `Upload failed (HTTP ${res.status})`);
  }

  return data.asset as MediaAsset;
}
