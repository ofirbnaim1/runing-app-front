// Reads the medical certificate the athlete picked (photo or PDF) into the upload shape. Browser only
// (FileReader, canvas), so the pure rules live in healthDeclaration.ts.
import {
  CERTIFICATE_MAX_BYTES,
  certificateFileError,
  decodedBase64Size,
  stripDataUrlPrefix,
  type CertificateFile,
  type CertificateFileError,
} from './healthDeclaration.ts';

/** A photo larger than this on its long side is scaled down; a phone photo is 4000 px or more. */
const MAX_IMAGE_SIDE = 2000;
const JPEG_QUALITY = 0.85;
/** Photos under this size and under the side limit are sent as they are. */
const KEEP_AS_IS_BYTES = 1.5 * 1024 * 1024;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('decode failed'));
    image.src = url;
  });
}

async function downscaleToJpeg(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const longSide = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longSide) return null;
    const scale = Math.min(1, MAX_IMAGE_SIDE / longSide);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    // A transparent PNG would turn black as a JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type ReadCertificateResult = { file: CertificateFile } | { error: CertificateFileError };

/** JPEG, PNG and PDF are accepted; other photo formats (HEIC, WebP) are converted to JPEG when the browser can decode them. */
export async function readCertificateFile(file: File): Promise<ReadCertificateResult> {
  const type = (file.type || '').toLowerCase();
  const isPdf = type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImage = type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name);

  let blob: Blob = file;
  let contentType: string = isPdf ? 'application/pdf' : type;
  let fileName = file.name || (isPdf ? 'certificate.pdf' : 'certificate.jpg');

  if (!isPdf && isImage) {
    const plain = type === 'image/jpeg' || type === 'image/png';
    if (!plain || file.size > KEEP_AS_IS_BYTES) {
      const scaled = await downscaleToJpeg(file);
      if (scaled && (!plain || scaled.size < file.size)) {
        blob = scaled;
        contentType = 'image/jpeg';
        fileName = fileName.replace(/\.[^.]+$/, '') + '.jpg';
      }
    }
  }

  const early = certificateFileError({ contentType, sizeBytes: blob.size });
  if (early) return { error: early };

  const contentBase64 = stripDataUrlPrefix(await readAsDataUrl(blob));
  const sizeBytes = decodedBase64Size(contentBase64);
  if (sizeBytes > CERTIFICATE_MAX_BYTES) return { error: 'size' };
  return { file: { contentBase64, contentType: contentType as CertificateFile['contentType'], fileName, sizeBytes } };
}
