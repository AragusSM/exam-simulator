import { describe, expect, it } from 'vitest'
import { reconstructOcrText, type OcrWord } from './windowsOcrLayout'

function word(text: string, x: number, y: number, width: number, height = 12): OcrWord {
  return { text, x, y, width, height }
}

describe('Windows OCR reading order', () => {
  it('rejoins a column of option labels with the text on each visual row', () => {
    const words = [
      word('A)', 40, 102, 14),
      word('B)', 40, 125, 14),
      word('C)', 40, 147, 14),
      word('First', 62, 100, 23),
      word('option', 90, 100, 30),
      word('Second', 62, 124, 38),
      word('option', 105, 124, 30),
      word('Third', 62, 148, 27),
      word('option', 94, 148, 30)
    ]

    expect(reconstructOcrText(words)).toBe('A) First option\nB) Second option\nC) Third option')
  })

  it('preserves item headers and separates distant controls on the same row', () => {
    const words = [
      word('Time Remaining:', 800, 30, 105),
      word('Item', 20, 30, 25),
      word('7', 50, 31, 7),
      word('of', 63, 30, 10),
      word('50', 78, 30, 13),
      word('7.', 30, 75, 10),
      word('Question stem', 47, 75, 130)
    ]

    expect(reconstructOcrText(words)).toBe('Item 7 of 50\nTime Remaining:\n\n7. Question stem')
    expect(reconstructOcrText([])).toBe('')
  })
})
