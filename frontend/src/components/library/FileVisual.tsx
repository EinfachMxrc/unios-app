// SPDX-License-Identifier: AGPL-3.0-or-later

import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { fileBadge, type LibraryFile } from '@/lib/library'
import { fileKind } from '@/lib/fileKind'

const PdfThumbnail = lazy(() => import('./PdfThumbnail'))

/** The coloured type icon of a file or link. */
export function FileSymbol({ file, size }: { file: LibraryFile; size: number }) {
  const { kind, Icon } = fileKind({
    kind: file.type,
    name: file.name,
    filename: file.filename,
  })
  return (
    <span className="file-symbol" data-kind={kind} aria-hidden="true">
      <Icon size={size} strokeWidth={1.7} />
    </span>
  )
}

/** True once the element has come near the visible area; thumbnails load only then. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || seen || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true)
      },
      { rootMargin: '200px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [seen])
  return { ref, seen }
}

/** The square above a tile's name: a picture of the file where possible, its type icon otherwise. */
export function FileThumbnail({ file }: { file: LibraryFile }) {
  const { ref, seen } = useSeen<HTMLSpanElement>()
  const [broken, setBroken] = useState(false)
  const preview = broken ? null : file.preview
  const badge = fileBadge(file)
  const symbol = <FileSymbol file={file} size={30} />
  return (
    <span ref={ref} className="file-thumb" data-preview={preview?.kind}>
      {preview?.kind === 'image' ? (
        <img src={preview.url} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      ) : preview?.kind === 'pdf' && seen ? (
        <Suspense fallback={symbol}>
          <PdfThumbnail url={preview.url} fallback={symbol} onFailure={() => setBroken(true)} />
        </Suspense>
      ) : (
        symbol
      )}
      {badge && <span className="file-badge">{badge}</span>}
    </span>
  )
}
