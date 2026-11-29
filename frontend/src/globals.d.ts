// SPDX-License-Identifier: AGPL-3.0-or-later

/** Newest released version in CHANGELOG.md, set by the build (vite.config.ts). */
declare const __UNIOS_RELEASE__: string

declare module 'virtual:unios-changelog' {
  const markdown: string
  export default markdown
}
