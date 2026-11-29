// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

/** Page one of a stored PDF, drawn small. Decorative: the tile's name says what it is. */
export default function PdfThumbnail({
  url,
  fallback,
  onFailure,
}: {
  url: string
  fallback: ReactNode
  onFailure: () => void
}) {
  return (
    <span className="file-thumb-page" aria-hidden="true">
      <Document file={url} loading={fallback} error={fallback} onLoadError={onFailure}>
        <Page pageNumber={1} width={220} renderAnnotationLayer={false} renderTextLayer={false} loading={fallback} />
      </Document>
    </span>
  )
}
