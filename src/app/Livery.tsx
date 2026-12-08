interface LiveryProps {
  /** `soft`: stripes mixed toward the ground, still. `full`: stripe colours, drifting. */
  tone: 'soft' | 'full'
}

/**
 * The `sweep` livery across the bottom of the viewport: one thick band, one
 * medium and one pinstripe on a straight diagonal. Coordinates are
 * percentages of the box so the band widths stay in CSS lengths.
 */
export function Livery({ tone }: LiveryProps) {
  return (
    <svg className="livery" data-tone={tone} aria-hidden="true" focusable="false">
      <g className="livery-set">
        <line className="livery-band livery-band-thick" x1="-10%" y1="82.4%" x2="110%" y2="5.6%" />
        <line className="livery-band livery-band-medium" x1="-10%" y1="82.4%" x2="110%" y2="5.6%" />
        <line className="livery-band livery-band-pin" x1="-10%" y1="82.4%" x2="110%" y2="5.6%" />
      </g>
    </svg>
  )
}
