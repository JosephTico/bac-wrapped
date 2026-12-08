import { useId, type ReactNode } from 'react'
import { CheckIcon } from '../app/icons'

export interface ChoiceOption<T extends string> {
  value: T
  label: string
  /** Phrasing content shown under the label and read as the option's description. */
  detail?: ReactNode
}

interface ChoiceBase<T extends string> {
  legend: string
  options: readonly ChoiceOption<T>[]
}

interface OneChoice<T extends string> extends ChoiceBase<T> {
  multiple?: false
  /** Null leaves every option unselected. */
  value: T | null
  onChange(value: T): void
}

interface AnyChoice<T extends string> extends ChoiceBase<T> {
  /** Checkbox rows: any number of options, none included. */
  multiple: true
  value: readonly T[]
  onChange(value: T, checked: boolean): void
}

/** Radio rows, or checkbox rows with `multiple`. A selected row takes the accent border. */
export function Choice<T extends string>(props: OneChoice<T> | AnyChoice<T>) {
  const id = useId()
  return (
    <fieldset className="choice">
      <legend className="choice-legend">{props.legend}</legend>
      <div className="choice-rows">
        {props.options.map((option, index) => (
          <label key={option.value} className="choice-row">
            <span className="choice-control">
              <input
                type={props.multiple ? 'checkbox' : 'radio'}
                name={props.multiple ? undefined : id}
                value={option.value}
                checked={props.multiple ? props.value.includes(option.value) : props.value === option.value}
                aria-labelledby={`${id}-${index}-label`}
                aria-describedby={option.detail ? `${id}-${index}-detail` : undefined}
                onChange={(event) =>
                  props.multiple ? props.onChange(option.value, event.currentTarget.checked) : props.onChange(option.value)
                }
              />
              {/* The mark is drawn, so it takes the theme's colours; forced colours bring the native control back. */}
              <span className="choice-mark" aria-hidden="true">
                {props.multiple && <CheckIcon />}
              </span>
            </span>
            <span className="choice-text">
              <span id={`${id}-${index}-label`} className="choice-label">
                {option.label}
              </span>
              {option.detail && (
                <span id={`${id}-${index}-detail`} className="choice-detail">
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
