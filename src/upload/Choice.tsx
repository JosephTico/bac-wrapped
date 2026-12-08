import { useId, type ReactNode } from 'react'

export interface ChoiceOption<T extends string> {
  value: T
  label: string
  /** Phrasing content shown under the label and read as the option's description. */
  detail?: ReactNode
}

interface ChoiceProps<T extends string> {
  legend: string
  /** Null leaves every option unselected. */
  value: T | null
  options: readonly ChoiceOption<T>[]
  onChange(value: T): void
  /** A follow-up choice: smaller legend, options side by side. */
  compact?: boolean
}

/** Radio rows. The selected row takes the accent border. */
export function Choice<T extends string>({ legend, value, options, onChange, compact }: ChoiceProps<T>) {
  const id = useId()
  return (
    <fieldset className="choice" data-compact={compact || undefined}>
      <legend className="choice-legend">{legend}</legend>
      <div className="choice-rows">
        {options.map((option) => (
          <label key={option.value} className="choice-row">
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              aria-labelledby={`${id}-${option.value}-label`}
              aria-describedby={option.detail ? `${id}-${option.value}-detail` : undefined}
              onChange={() => onChange(option.value)}
            />
            <span className="choice-text">
              <span id={`${id}-${option.value}-label`} className="choice-label">
                {option.label}
              </span>
              {option.detail && (
                <span id={`${id}-${option.value}-detail`} className="choice-detail">
                  {option.detail}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
