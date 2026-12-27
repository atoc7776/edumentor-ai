export interface CompressedImageAttachment {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
  previewUrl: string;
}

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export async function compressImageFileForAi(
  file: File,
): Promise<CompressedImageAttachment> {
  if (!file.type.startsWith('image/')) {
    throw new Error('UNSUPPORTED_TYPE');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('READ_FAILED'));
      }
    };
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('DECODE_FAILED'));
    image.src = dataUrl;
  });

  let { width, height } = img;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const compressedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = compressedDataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? compressedDataUrl.slice(commaIdx + 1) : '';
  if (!base64) {
    throw new Error('ENCODE_FAILED');
  }

  return {
    fileName: file.name,
    mimeType: 'image/jpeg',
    base64,
    previewUrl: compressedDataUrl,
  };
}
