import { describe, expect, it } from 'vitest'
import { findAnswerTable } from './answerTable'

const word = (text: string, x: number, y: number, width = 35) => ({ text, x, y, width, height: 14 })

describe('answer tables', () => {
  it('keeps column headings and nine data rows in the crop even when several option letters are unreadable', () => {
    const words = [word('What are the values?', 26, 65, 210),
      word('Column one', 170, 90, 80), word('Column two', 337, 90, 80),
      word('First label', 176, 106, 72), word('Second label', 339, 106, 90)]
    for (let index = 0; index < 9; index++) {
      const y = 126 + index * 22
      const label = ['A', 'B', 'C', '', 'E', '', 'G', 'H', 'l'][index]
      if (label) words.push(word(`${label})`, 32, y, 17))
      words.push(word('First', 190, y), word('Second', 360, y))
    }
    const table = findAnswerTable(words, 800, 600)
    expect(table?.rowCount).toBe(9)
    expect(table?.region.top).toBeGreaterThan(79 / 600)
    expect(table?.region.top).toBeLessThan(90 / 600)
    expect(table?.region.bottom).toBeGreaterThan((126 + 8 * 22 + 14) / 600)
  })

  it('keeps a regular list of choices as text', () => {
    const words = [word('Which value is best?', 22, 55, 180)]
    for (const [index, option] of [...'ABCDE'].entries()) {
      const y = 92 + index * 24
      words.push(word(`${option})`, 30, y, 15), word('A regular text choice', 53, y, 145))
    }
    expect(findAnswerTable(words, 800, 600)).toBeUndefined()
  })
})
