/**
 * Development only. Every use sits behind `import.meta.env.DEV`, so nothing
 * here reaches a production build.
 */

import { STORY_IDS, type StoryId } from '../stories/ids'

/**
 * The owner's local statements, served by the `local-demo-statements` Vite
 * plugin from the git-ignored `demo-data/`: BAC's folders, or the other banks'.
 */
export async function loadDemoStatements(set: 'bac' | 'others'): Promise<File[]> {
  const response = await fetch(`/__demo/manifest.json?set=${set}`)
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

export type DemoLink =
  /** `/?demo=sample&story=<id>&paused=1`: the sample, at a story, optionally held at its settled state. */
  | { demo: 'sample'; story?: StoryId; paused: boolean }
  /** `/?demo=local&ai=0|1&story=<id>`: the local statements through the whole pipeline, everyone included. */
  | { demo: 'local'; ai: boolean; story?: StoryId; paused: boolean }
  /** `/?demo=empty`: starts with no statement, to look at the nothing-usable state. */
  | { demo: 'empty' }

export function readDemoLink(search: string): DemoLink | null {
  const params = new URLSearchParams(search)
  const id = params.get('story')
  const story = STORY_IDS.find((known) => known === id)
  const paused = params.get('paused') === '1'
  switch (params.get('demo')) {
    case 'sample':
      return { demo: 'sample', story, paused }
    case 'local':
      return { demo: 'local', ai: params.get('ai') === '1', story, paused }
    case 'empty':
      return { demo: 'empty' }
    default:
      return null
  }
}
