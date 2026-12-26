import 'server-only';
import sharp from 'sharp';

export const MAX_UPLOAD_BYTES = 1_500_000;

/**
 * Refaz a imagem do zero: descarta EXIF (que traz posição, aparelho e hora), recusa o que não é foto
 * e garante um tamanho pequeno, venha de onde vier.
 */
export async function cleanPhoto(input: Uint8Array): Promise<Buffer | null> {
  try {
    const img = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' });
    const { format } = await img.metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) return null;
    return await img.rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 70, mozjpeg: true }).toBuffer();
  } catch { return null; }
}
