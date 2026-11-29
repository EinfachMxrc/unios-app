// SPDX-License-Identifier: AGPL-3.0-or-later

const carriesFiles = (data: DataTransfer | null) => !!data && Array.from(data.types).includes('Files')

/**
 * A file dropped where nothing takes it must not make the window open the file
 * instead of the app. Elements that accept files call `preventDefault` first and
 * are left alone.
 */
export function guardStrayFileDrops(target: Window = window) {
  const refuse = (event: DragEvent) => {
    if (event.defaultPrevented || !carriesFiles(event.dataTransfer)) return
    event.preventDefault()
    if (event.type === 'dragover') event.dataTransfer!.dropEffect = 'none'
  }
  target.addEventListener('dragover', refuse)
  target.addEventListener('drop', refuse)
}
