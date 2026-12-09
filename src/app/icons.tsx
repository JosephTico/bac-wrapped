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
