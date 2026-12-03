import type { AnchorHTMLAttributes, ImgHTMLAttributes, MouseEvent } from 'react'
import toast from 'react-hot-toast'
import { openStoredFile, useStorageUrl } from '@/lib/storageUrl'

/** <img> for a photo kept in private storage: loads it through a short-lived signed URL. */
export function StoredImage({ src, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const url = useStorageUrl(typeof src === 'string' ? src : undefined)
  if (!url) return <span className={`inline-block bg-white/60 animate-pulse ${rest.className || ''}`} aria-hidden />
  return <img src={url} {...rest} />
}

/** Link that opens a privately stored document with a fresh signed URL. */
export function StoredFileLink({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const onClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const ok = await openStoredFile(href)
    if (!ok) toast.error('This document is not available to you.')
  }
  return (
    <a href={href} onClick={onClick} {...rest}>
      {children}
    </a>
  )
}
