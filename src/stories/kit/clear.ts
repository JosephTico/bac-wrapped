import { clearRange, KEEP_OUT_MARGIN, liveryBlockers, liveryGeometry, MIN_CLEAR_SHARE, type LiveryPattern } from './livery-paths'

/**
 * The legibility pass: no livery band may sit behind text. Every element
 * marked `[data-clear]` inside a story (the kit's `FittedBlock`, `Line`,
 * `Tag` and teaser carry it; add it to raw text of your own) gets inline
 * margins that pull it out of the keep-out zone of every `<Livery>` in the
 * story. Text on a board (any ancestor with a background) is left alone: the
 * board already covers the bands.
 *
 * A box that would have to give up more than 60% of its width is not
 * squeezed; the story's layout is at fault and a dev warning says so.
 */
export function clearText(root: HTMLElement): void {
  const width = root.clientWidth
  const height = root.clientHeight
  if (width === 0 || height === 0) return
  const all = Array.from(root.querySelectorAll<HTMLElement>('[data-clear]'))
  for (const element of all) element.style.marginInline = ''

  const blockers = Array.from(root.querySelectorAll<SVGElement>('svg[data-pattern]')).flatMap((svg) =>
    liveryBlockers(liveryGeometry(svg.dataset.pattern as LiveryPattern, width, height, Number(svg.dataset.sets) || 1), (KEEP_OUT_MARGIN * width) / 100),
  )
  if (blockers.length === 0) return
  const targets = all.filter((element) => !isOnBoard(element, root))
  const margins = targets.map((): [start: number, end: number] => [0, 0])

  // Squeezing a box can make it taller, which can cross another band: a few rounds, only ever tighter.
  for (let round = 0; round < 3; round++) {
    const boxes = targets.map((element) => boxIn(element, root))
    let changed = false
    targets.forEach((element, index) => {
      const box = boxes[index]
      if (!box) return
      const [start, end] = margins[index]
      const natural = { ...box, left: box.left - start, right: box.right + end }
      const clear = clearRange(blockers, natural)
      const full = natural.right - natural.left
      if (clear.right - clear.left < full * MIN_CLEAR_SHARE) {
        if (import.meta.env.DEV && round === 0) console.warn('[kit] text sits on a livery band and cannot move clear of it; move it in the layout', element)
        return
      }
      const next: [number, number] = [Math.max(start, Math.ceil(clear.left - natural.left)), Math.max(end, Math.ceil(natural.right - clear.right))]
      if (next[0] === start && next[1] === end) return
      margins[index] = next
      element.style.marginInlineStart = `${next[0]}px`
      element.style.marginInlineEnd = `${next[1]}px`
      changed = true
    })
    if (!changed) break
  }
}

/** Development only: names every tag that does not fit its box on one line, so its copy gets split or shortened. */
export function warnCutTags(root: HTMLElement): void {
  if (!import.meta.env.DEV) return
  for (const tag of root.querySelectorAll<HTMLElement>('.kit-tag')) {
    if (tag.scrollWidth > tag.clientWidth + 1) console.warn('[kit] a tag is too long for one line and is cut; split it into two elements or drop a fact', tag)
  }
}

/** The element's layout box inside the story, ignoring transforms (it may be mid-animation). */
function boxIn(element: HTMLElement, root: HTMLElement): { top: number; bottom: number; left: number; right: number } | null {
  if (element.offsetWidth === 0 && element.offsetHeight === 0) return null
  let left = 0
  let top = 0
  for (let node: HTMLElement | null = element; node && node !== root; node = node.offsetParent as HTMLElement | null) {
    left += node.offsetLeft
    top += node.offsetTop
  }
  return { top, bottom: top + element.offsetHeight, left, right: left + element.offsetWidth }
}

function isOnBoard(element: HTMLElement, root: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node && node !== root; node = node.parentElement) {
    const background = getComputedStyle(node).backgroundColor
    if (background !== 'transparent' && background !== 'rgba(0, 0, 0, 0)' && !/[,/]\s*0\)$/.test(background)) return true
  }
  return false
}

/**
 * Reduced motion keeps the teaser as a line that ends at y 13.4%, above the
 * composition. Where a story's content or the chrome is already there, the
 * line is not shown: nothing may overlap, and the text alternative carries
 * the teaser anyway. Call it again whenever the layout changes.
 */
export function settleTeaserLine(root: HTMLElement): void {
  const line = root.querySelector<HTMLElement>('.kit-teaser-line')
  if (!line) return
  line.hidden = false
  const frame = root.getBoundingClientRect()
  const box = line.getBoundingClientRect()
  const gap = frame.width * 0.01
  // Above y 9% it would sit on the wordmark and the close button.
  let free = box.height > 0 && box.top - frame.top >= frame.height * 0.09
  if (free) {
    for (const element of root.querySelectorAll<HTMLElement>('*')) {
      if (element === line || element.closest('.kit-livery, .kit-teaser-line, .kit-fit-ruler, .kit-counter-ruler, .kit-defs')) continue
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.bottom <= box.top - gap || rect.top >= box.bottom + gap || rect.right <= box.left || rect.left >= box.right) continue
      if (!paints(element)) continue
      free = false
      break
    }
  }
  line.hidden = !free
}

/** Whether the element itself puts ink on the frame: text of its own, a ground, a border or a picture. */
function paints(element: HTMLElement): boolean {
  const style = getComputedStyle(element)
  if (style.visibility === 'hidden' || style.opacity === '0') return false
  if (/^(svg|img|canvas|button)$/i.test(element.tagName)) return true
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true
  }
  const ground = style.backgroundColor
  return (ground !== 'transparent' && ground !== 'rgba(0, 0, 0, 0)' && !/[,/]\s*0\)$/.test(ground)) || parseFloat(style.borderBlockStartWidth) > 0
}
