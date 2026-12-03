// PSK Studio client helpers. Pure functions (unit-tested) plus thin wrappers around the database and the Studio edge function.
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_BYTES = 8 * 1024 * 1024
export type StudioItem = { id: string; file_name: string; caption: string; alt_text: string; sort_order: number; status: 'draft' | 'publishing' | 'published' | 'deleting'; public_copy: boolean; created_at: string; published_at: string | null }
export function checkFile(f: { type: string; size: number }): string | null {
  if (!(ALLOWED_TYPES as readonly string[]).includes(f.type)) return 'Use a JPEG, PNG or WebP photo.'
  if (f.size > MAX_BYTES) return 'This photo is larger than 8 MB. Choose a smaller one.'
  if (f.size === 0) return 'This file is empty.'
  return null
}
export function newFileName(uuid: string): string { return `${uuid}.jpg` }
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
  forbidden: 'You do not have permission to do that.', unauthorised: 'Please sign in again.', copy_failed: 'The photo could not be published. Nothing changed; try again.',
  storage_failed_retry: 'The files could not be removed yet. The photo is still marked for deletion; press Delete again to retry.', failed: 'Something went wrong. Please try again.',
  'A reason of at least 5 characters is required': 'Please give a reason (at least 5 characters).', 'Unpublish the photo before deleting it': 'Unpublish the photo before deleting it.',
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
