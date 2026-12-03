// PSK Studio client helpers. Pure functions (unit-tested) plus thin wrappers around the database and the Studio edge function.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const VIDEO_TYPES = ['video/mp4', 'video/webm'] as const
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024
// Videos are uploaded as they are (the browser cannot shrink them). 40 MB stays under the free-plan hard limit of 50 MB per file.
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024
export const MAX_BATCH = 20
export const MAX_BYTES = MAX_PHOTO_BYTES
export type MediaType = 'image' | 'video'
export type StudioItem = { id: string; file_name: string; caption: string; alt_text: string; sort_order: number; status: 'draft' | 'publishing' | 'published' | 'deleting'; public_copy: boolean; created_at: string; published_at: string | null; media_type?: MediaType; size_bytes?: number }
export const mediaKind = (type: string): MediaType | null =>
  (PHOTO_TYPES as readonly string[]).includes(type) ? 'image' : (VIDEO_TYPES as readonly string[]).includes(type) ? 'video' : null
export function checkFile(f: { type: string; size: number }): string | null {
  const k = mediaKind(f.type)
  if (!k) return 'Use a JPEG, PNG or WebP photo, or an MP4 or WebM video.'
  if (f.size === 0) return 'This file is empty.'
  if (k === 'image' && f.size > MAX_PHOTO_BYTES) return 'This photo is larger than 8 MB. Choose a smaller one.'
  if (k === 'video' && f.size > MAX_VIDEO_BYTES) return 'This video is larger than 40 MB. Trim or compress it first.'
  return null
}
// Checks a whole selection at once. Valid files are kept; invalid ones are reported by name and never block the valid ones.
export function planBatch(files: { name: string; type: string; size: number }[]): { ok: number[]; rejected: { index: number; reason: string }[] } {
  const ok: number[] = [], rejected: { index: number; reason: string }[] = []
  files.forEach((f, index) => {
    if (ok.length >= MAX_BATCH) { rejected.push({ index, reason: `A batch holds at most ${MAX_BATCH} files.` }); return }
    const bad = checkFile(f); if (bad) rejected.push({ index, reason: bad }); else ok.push(index)
  })
  return { ok, rejected }
}
export function newFileName(uuid: string, type: MediaType = 'image', mime = ''): string {
  if (type === 'video') return `${uuid}.${mime === 'video/webm' ? 'webm' : 'mp4'}`
  return `${uuid}.jpg`
}
export const formatBytes = (n: number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`
// Moves item `id` one step up or down within the whole list and returns the new id order (unchanged at the ends).
export function moveItem(ids: string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id), j = i + dir
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const out = ids.slice(); [out[i], out[j]] = [out[j], out[i]]; return out
}
export function publicPhotoUrl(supabaseUrl: string, fileName: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/studio-public/${encodeURIComponent(fileName)}`
}
export const STUDIO_ERRORS: Record<string, string> = {
  forbidden: 'You do not have permission to do that.', unauthorised: 'Please sign in again.', copy_failed: 'The file could not be published. Nothing changed; try again.',
  storage_failed_retry: 'The files could not be removed yet. The item is still marked for deletion; press Delete again to retry.', failed: 'Something went wrong. Please try again.',
  'A reason of at least 5 characters is required': 'Please give a reason (at least 5 characters).', 'Unpublish the photo before deleting it': 'Unpublish it before deleting it.',
}
export const studioError = (e?: string) => (e && STUDIO_ERRORS[e]) || 'Something went wrong. Nothing was changed.'
// Re-encodes the photo in the browser: caps the size and drops all metadata (including GPS location) before anything is uploaded.
export async function cleanImage(file: File, maxEdge = 2400): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('canvas')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h)
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.86))
}
