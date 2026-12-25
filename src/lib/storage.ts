import { randomUUID } from 'crypto';

const BUCKET = 'side-effects';
const SIGN_SECONDS = 60 * 60;

// Vercel Serverless Functions (Node runtime) từ chối thẳng request body > 4.5MB bằng lỗi
// 413 không phải JSON (trước khi code route chạy), nên giới hạn client phải NẰM DƯỚI mốc đó
// (kèm biên an toàn cho phần header/boundary của multipart) — nếu không ảnh vẫn qua được
// validatePhoto() nhưng gửi lên Vercel sẽ bị chặn, trả về lỗi không phải JSON và vỡ res.json().
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Chưa cấu hình kho lưu ảnh (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).');
  }
  return { url: url.replace(/\/$/, ''), key };
}

export function validatePhoto(file: File): string | null {
  if (!EXTENSIONS[file.type]) return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.';
  if (file.size > MAX_PHOTO_BYTES) return 'Ảnh tối đa 4 MB.';
  return null;
}

// Nếu mạng tới Supabase Storage chậm/nghẽn, fetch() không có timeout sẽ treo cả request tới
// khi hệ điều hành tự bỏ cuộc (có thể hơn 1 phút) — bệnh nhân thấy "gửi mãi không xong" dù
// server chưa hề báo lỗi. Đặt timeout ngắn để thất bại nhanh, rõ ràng thay vì treo vô thời hạn.
const UPLOAD_TIMEOUT_MS = 15_000;
const SIGN_TIMEOUT_MS = 8_000;

export async function uploadSideEffectPhoto(patientId: string, file: File): Promise<string> {
  const { url, key } = config();
  const path = `${patientId}/${Date.now()}-${randomUUID()}.${EXTENSIONS[file.type]}`;
  let res: Response;
  try {
    res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
        'Content-Type': file.type,
        'x-upsert': 'false',
      },
      body: Buffer.from(await file.arrayBuffer()),
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
  } catch {
    throw new Error('Kho lưu ảnh phản hồi quá chậm, vui lòng thử lại.');
  }
  if (!res.ok) throw new Error('Không tải được ảnh lên kho lưu trữ.');
  return path;
}

/** Không bao giờ throw — một ảnh lỗi/timeout không được làm hỏng cả danh sách báo cáo. */
async function signedUrl(path: string): Promise<string | null> {
  try {
    const { url, key } = config();
    const res = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: SIGN_SECONDS }),
      signal: AbortSignal.timeout(SIGN_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: string };
    return data.signedURL ? `${url}/storage/v1${data.signedURL}` : null;
  } catch {
    return null;
  }
}

/** Thêm `photoSignedUrl` (đường dẫn tạm, hết hạn sau 1 giờ) cho các báo cáo có ảnh. */
export async function withPhotoUrls<T extends { photoUrl?: string | null }>(rows: T[]) {
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      photoSignedUrl: r.photoUrl && process.env.SUPABASE_URL ? await signedUrl(r.photoUrl) : null,
    }))
  );
}
