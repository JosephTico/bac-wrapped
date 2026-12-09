import type { ReactNode } from 'react'

/** Authored icons: 24 units, one 2px stroke, round caps. Sized by the text beside them. */

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

export function CloseIcon() {
  return (
    <Icon>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  )
}

export function AlertIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.4v.1" />
    </Icon>
  )
}

export function CheckIcon() {
  return (
    <Icon>
      <path d="M5.5 12.5l4.2 4.2L18.5 7.5" />
    </Icon>
  )
}

/** Something that leaves the device. */
export function SendIcon() {
  return (
    <Icon>
      <path d="M7 17L17 7M9 7h8v8" />
    </Icon>
  )
}

/** The way back. */
export function BackIcon() {
  return (
    <Icon>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </Icon>
  )
}

/** Something that stays on the device. */
export function LockIcon() {
  return (
    <Icon>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  )
}

/** A file: a statement as it was loaded. */
export function FileIcon() {
  return (
    <Icon>
      <path d="M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
      <path d="M13.5 3.5V8H18M9 12.5h6M9 16h4" />
    </Icon>
  )
}

/** GitHub's mark, as GitHub draws it (Octicons, `mark-github-16`): a filled shape, not one of the stroke icons. */
export function GitHubIcon() {
  return (
    <svg className="icon icon-filled" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
    </svg>
  )
}

/** Costa Rica's flag, flat: five bands, the red one double. A picture in its own colours, not an icon in the page's ink. */
export function CostaRicaFlag() {
  return (
    <svg className="flag" viewBox="0 0 30 18" role="img" aria-label="Costa Rica">
      <rect width="30" height="18" fill="#002b7f" />
      <rect y="3" width="30" height="12" fill="#fff" />
      <rect y="6" width="30" height="6" fill="#ce1126" />
    </svg>
  )
}
