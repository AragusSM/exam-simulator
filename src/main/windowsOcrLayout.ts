import type { OcrWord } from '../shared/ocr'
export type { OcrWord } from '../shared/ocr'

interface Row {
  center: number
  height: number
  words: OcrWord[]
}

export function reconstructOcrText(words: OcrWord[]): string {
  const center = (word: OcrWord) => word.y + word.height / 2
  const rows: Row[] = []

  for (const word of [...words].sort((a, b) => center(a) - center(b))) {
    const y = center(word)
    const row = rows[rows.length - 1]
    if (row && Math.abs(y - row.center) <= Math.max(row.height, word.height) * 0.45) {
      const count = row.words.length
      row.center = (row.center * count + y) / (count + 1)
      row.height = Math.max(row.height, word.height)
      row.words.push(word)
    } else {
      rows.push({ center: y, height: word.height, words: [word] })
    }
  }

  return rows.map((row, rowIndex) => {
    const previousRow = rows[rowIndex - 1]
    const paragraphBreak = previousRow && row.center - previousRow.center > Math.max(row.height, previousRow.height) * 2.15
    const ordered = row.words.sort((a, b) => a.x - b.x)
    const text = ordered.map((word, index) => {
      if (index === 0) return word.text
      const previous = ordered[index - 1]
      const gap = word.x - previous.x - previous.width
      // Keep widely separated interface labels on separate lines.
      return (gap > row.height * 3 ? '\n' : ' ') + word.text
    }).join('')
    return paragraphBreak ? `\n${text}` : text
  }).join('\n')
}
