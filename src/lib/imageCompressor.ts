/**
 * Image compressor and document file validator for ActDrive.
 * Accepts JPG, PNG, WEBP, PDF up to 5MB.
 * Compresses images client-side before upload to speed up transfers and conserve storage.
 */

export interface ValidationResult {
  valid: boolean
  error?: string
}

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/jpg',
  'image/webp',
  'application/pdf',
]

export function validateDocumentFile(file: File): ValidationResult {
  if (!file) {
    return { valid: false, error: 'No file selected' }
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds 5 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
    }
  }

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  const isImage = file.type.startsWith('image/')

  if (!isPdf && !isImage) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload JPG, PNG, or PDF files only.',
    }
  }

  return { valid: true }
}

/**
 * Compresses an image client-side using an HTML canvas.
 * Preserves PDFs as-is.
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1600,
  maxHeight = 1600,
  quality = 0.82
): Promise<File> {
  // If PDF, do not compress, return as is
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return file
  }

  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)

    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target?.result as string

      img.onload = () => {
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width)
            width = maxWidth
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height)
            height = maxHeight
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height

        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(file)
          return
        }

        ctx.drawImage(img, 0, 0, width, height)

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file)
              return
            }
            const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, '.jpg'), {
              type: 'image/jpeg',
              lastModified: Date.now(),
            })
            resolve(compressedFile)
          },
          'image/jpeg',
          quality
        )
      }

      img.onerror = () => resolve(file)
    }

    reader.onerror = () => resolve(file)
  })
}
