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

/** Something that stays on the device. */
export function LockIcon() {
  return (
    <Icon>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Icon>
  )
}
