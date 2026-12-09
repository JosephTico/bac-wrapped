import { useEffect, useRef, type CSSProperties } from 'react'
// The pure module, not the kit's index: that one brings GSAP into the first paint.
import { BAND_GAP, BAND_WIDTH, type BandKind } from '../stories/kit/livery-paths'
import { KICK_EVENT, type KickDetail } from './kick'

/**
 * How each band travels, in units (a hundredth of the frame's width): a cut
 * of `cut` every `every`, one period per `seconds`. Neighbours run in opposite
 * directions and at different speeds, so the set reads as depth.
 */
const BANDS: { kind: BandKind; every: number; cut: number; seconds: number }[] = [
  { kind: 'thick', every: 62, cut: 2.6, seconds: 9 },
  { kind: 'medium', every: 47, cut: 2, seconds: 6.5 },
  { kind: 'pin', every: 36, cut: 1.6, seconds: 4.2 },
]

/** How much faster the bands travel while the Wrapped is being built. */
const WORKING_RATE = 2.6
/** The forward surge that leads into the working screen: how much wider a band gets at its peak, how far the set runs (units), and for how long. */
const KICK_SWELL = 1.15
const KICK_SURGE = 8
const KICK_SURGE_MS = 900
/** A shove toward the control that caused it: slight and sudden (units), settling back past rest once. */
const KICK_SHOVE = 3
const KICK_SHOVE_MS = 520

interface LiveryProps {
  /** `rest`: behind the form, the ground taken darker. `working`: full stripe colours, faster. `opening`: full stripe colours, while the page opens on the wordmark alone. */
  mode: 'rest' | 'working' | 'opening'
}

/**
 * The shell's livery: the story kit's band set (thick, medium, pinstripe)
 * along the `sweep` line, with the viewport as its frame, and a second,
 * smaller set far behind it. Cuts travel along every band without end.
 *
 * All of it is transforms on plain boxes, so it runs on the compositor while
 * the page parses PDFs: travel and arrival are CSS animations, a kick is one
 * Web Animation, the speed change is a playback rate. Reduced motion leaves
 * the bands composed and still.
 */
export function Livery({ mode }: LiveryProps) {
  const root = useRef<HTMLDivElement>(null)

  // Speed up in place: a playback rate keeps every band where it is.
  useEffect(() => {
    for (const animation of root.current?.getAnimations({ subtree: true }) ?? []) {
      if (animation instanceof CSSAnimation && animation.animationName === 'livery-travel') {
        animation.updatePlaybackRate(mode === 'working' ? WORKING_RATE : 1)
      }
    }
  }, [mode])

  useEffect(() => {
    const element = root.current
    if (!element) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    let running: Animation[] = []
    function kick(event: Event) {
      if (still.matches || document.hidden) return
      const { x } = (event as CustomEvent<KickDetail>).detail
      const unit = Math.min(window.innerWidth / 100, 8)
      // Which side of the page it came from; something in the middle, or no source at all, pushes forward.
      const side = x === null || Math.abs(x - window.innerWidth / 2) < window.innerWidth * 0.04 ? 1 : Math.sign(x - window.innerWidth / 2)
      const peak = x === null ? `translateX(${KICK_SURGE * unit}px) scaleY(${KICK_SWELL})` : `translateX(${side * KICK_SHOVE * unit}px)`
      const back = x === null ? 'none' : `translateX(${-side * KICK_SHOVE * unit * 0.18}px)`
      const sets = [...element!.querySelectorAll('.livery-kick')]
      // A kick during a kick takes over from where the bands are, so two never stack.
      const from = sets.map((set) => getComputedStyle(set).transform)
      for (const animation of running) animation.cancel()
      running = sets.map((set, index) =>
        set.animate(
          [
            { transform: from[index], easing: 'cubic-bezier(0.2, 0.9, 0.1, 1)' },
            { transform: peak, offset: 0.22, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' },
            { transform: back, offset: 0.68, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
            { transform: 'none' },
          ],
          { duration: x === null ? KICK_SURGE_MS : KICK_SHOVE_MS },
        ),
      )
    }
    // Nothing runs behind a hidden tab.
    const pause = () => element.toggleAttribute('data-paused', document.hidden)
    window.addEventListener(KICK_EVENT, kick)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.removeEventListener(KICK_EVENT, kick)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])

  return (
    <div ref={root} className="livery" data-mode={mode} aria-hidden="true">
      {(['near', 'far'] as const).map((set) => (
        <div key={set} className="livery-set" data-set={set}>
          <div className="livery-kick">
            {BANDS.map((band, index) => (
              <div
                key={band.kind}
                className="livery-arrive"
                style={
                  {
                    '--i': index,
                    '--top': BANDS.slice(0, index).reduce((above, other) => above + BAND_WIDTH[other.kind] + BAND_GAP, 0),
                    '--size': BAND_WIDTH[band.kind],
                    '--every': band.every,
                    '--cut': band.cut,
                    '--time': `${band.seconds}s`,
                  } as CSSProperties
                }
              >
                <div className="livery-band" data-band={band.kind} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
