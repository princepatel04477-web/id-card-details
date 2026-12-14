import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const PRIVATE_PHOTOS_DIR = process.env.PRIVATE_PHOTOS_DIR
  ? path.resolve(ROOT_DIR, process.env.PRIVATE_PHOTOS_DIR)
  : path.resolve(ROOT_DIR, 'data', 'private_photos');

fs.mkdirSync(PRIVATE_PHOTOS_DIR, { recursive: true });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'student-photos';

export const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
    : null;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function parseDataUrlToBuffer(dataUrl: string): {
  buffer: Buffer;
  mimeType: string;
  ext: string;
} {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data format.');
  }
  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[mimeType];
  if (!ext) {
    throw new Error(`Unsupported image type "${mimeType}". Allowed: JPEG, PNG, WebP.`);
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Uploaded image is empty.');
  }
  if (buffer.byteLength > 10 * 1024 * 1024) {
    throw new Error('Image exceeds maximum 10 MB limit.');
  }
  return { buffer, mimeType: ext === 'jpg' ? 'image/jpeg' : mimeType, ext };
}

export async function savePrivatePhotoFile(params: {
  schoolId: string;
  studentId: string;
  photoId: string;
  buffer: Buffer;
  mimeType: string;
  ext: string;
}): Promise<string> {
  const relativePath = `${params.schoolId}/${params.studentId}/${params.photoId}.${params.ext}`;

  if (supabaseAdmin) {
    const { error } = await supabaseAdmin.storage
      .from(SUPABASE_BUCKET)
      .upload(relativePath, params.buffer, {
        contentType: params.mimeType,
        upsert: true,
      });
    if (error) {
      throw new Error(`Supabase private storage error: ${error.message}`);
    }
    return relativePath;
  }

  const fullPath = path.resolve(PRIVATE_PHOTOS_DIR, relativePath);
  if (!fullPath.startsWith(PRIVATE_PHOTOS_DIR)) {
    throw new Error('Invalid storage path.');
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, params.buffer);
  return relativePath;
}

export async function readPrivatePhotoFile(storagePath: string): Promise<Buffer | null> {
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.storage
      .from(SUPABASE_BUCKET)
      .download(storagePath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  const fullPath = path.resolve(PRIVATE_PHOTOS_DIR, storagePath);
  if (!fullPath.startsWith(PRIVATE_PHOTOS_DIR) || !fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath);
}
