/**
 * Development only: the owner's local statements, served by the
 * `local-demo-statements` Vite plugin from the git-ignored `demo-data/`.
 */
export async function loadDemoStatements(): Promise<File[]> {
  const response = await fetch('/__demo/manifest.json')
  if (!response.ok) throw new Error(`Demo manifest: HTTP ${response.status}`)
  const { files } = (await response.json()) as { files: string[] }
  return Promise.all(
    files.map(async (url) => {
      const file = await fetch(url)
      if (!file.ok) throw new Error(`Demo statement ${url}: HTTP ${file.status}`)
      const name = decodeURIComponent(url.slice(url.lastIndexOf('/') + 1))
      return new File([await file.blob()], name, { type: 'application/pdf' })
    }),
  )
}
