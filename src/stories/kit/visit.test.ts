import { describe, expect, it } from 'vitest'
import { holdsVisit, ONE_WAY } from './visit'

/** As much of an element as the rule reads: its own attributes and its parent. */
interface Node {
  attributes: readonly string[]
  parent?: Node
  closest(selector: string): Node | null
}

function node(attributes: readonly string[] = [], parent?: Node): Node {
  const self: Node = {
    attributes,
    parent,
    closest: (selector) => (attributes.some((name) => selector === `[${name}]`) ? self : (parent?.closest(selector) ?? null)),
  }
  return self
}

describe('which story controls hold the visit', () => {
  it('holds for a control that can be turned back: a card, a row', () => {
    const story = node()
    expect(holdsVisit(node([], story))).toBe(true)
  })

  it('never holds for a control marked one-way', () => {
    expect(holdsVisit(node([ONE_WAY], node()))).toBe(false)
  })

  it('never holds for anything inside a one-way group, such as a label inside an option', () => {
    const options = node([ONE_WAY], node())
    const option = node([], options)
    expect(holdsVisit(option)).toBe(false)
    expect(holdsVisit(node([], option))).toBe(false)
  })

  it('keeps holding for a control beside a one-way group', () => {
    const story = node()
    node([ONE_WAY], story)
    expect(holdsVisit(node(['data-interactive'], story))).toBe(true)
  })
})
