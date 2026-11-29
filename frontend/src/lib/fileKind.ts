// SPDX-License-Identifier: AGPL-3.0-or-later

import { File, FileCode2, FileSpreadsheet, FileText, Image, Link2, Presentation } from 'lucide-react'

const FILE_KINDS = [
  ['pdf', /\.pdf$/i, FileText],
  ['slides', /\.(pptx?|key|odp)$/i, Presentation],
  ['sheet', /\.(xlsx?|csv|ods)$/i, FileSpreadsheet],
  ['doc', /\.(docx?|odt|rtf|md|txt)$/i, FileText],
  ['code', /\.(py|java|c|cpp|h|js|ts|ipynb|zip)$/i, FileCode2],
  ['image', /\.(png|jpe?g|gif|svg|webp)$/i, Image],
] as const

/** What a row or tile shows as its icon: links and known file types get their own shape and colour. */
export function fileKind(resource: { kind: string; name: string; filename?: string | null }, mimeType?: string | null) {
  if (resource.kind === 'link') return { kind: 'link', Icon: Link2 } as const
  const name = resource.filename ?? resource.name
  const byMime = mimeType === 'application/pdf' ? 'x.pdf' : mimeType?.startsWith('image/') ? 'x.png' : ''
  const match = FILE_KINDS.find(([, pattern]) => pattern.test(name) || pattern.test(byMime))
  return match ? ({ kind: match[0], Icon: match[2] } as const) : ({ kind: 'file', Icon: File } as const)
}
