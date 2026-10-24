import { uploadSupabaseStorageFile, deleteSupabaseStorageFile } from '@/services/supabaseService'

export interface UploadResult {
  storagePath: string
  downloadUrl: string
  fileName: string
  fileSize: number
  fileType: string
}

/**
 * Uploads a file to Supabase Storage.
 * Reports progress if needed and resolves with public/download URL.
 */
export async function uploadFile(
  path: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  onProgress?.(30)
  const url = await uploadSupabaseStorageFile(path, file)
  onProgress?.(100)
  return url
}

/**
 * Uploads a driver private document or profile photo to Supabase Storage.
 * Returns metadata including the storagePath (e.g. driver-docs/{uid}/{docType}/...).
 */
export async function uploadPrivateDoc(
  path: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<UploadResult> {
  onProgress?.(40)
  const downloadUrl = await uploadSupabaseStorageFile(path, file)
  onProgress?.(100)

  return {
    storagePath: path,
    downloadUrl,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type || 'application/octet-stream',
  }
}

/**
 * Fetches the download URL for a stored storagePath.
 */
export async function getDocDownloadUrl(storagePath: string): Promise<string> {
  return storagePath.startsWith('http') || storagePath.startsWith('blob:')
    ? storagePath
    : storagePath
}

/**
 * Deletes a file from Supabase Storage.
 */
export async function deleteFileFromStorage(storagePath: string): Promise<void> {
  await deleteSupabaseStorageFile(storagePath)
}
