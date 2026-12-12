import type { OcrWord } from '../../../shared/ocr'
import type { Region } from './figureRegions'

export interface AnswerTable {
  region: Region
  rowCount: number
}

interface Row {
  words: OcrWord[]
  y: number
}

export function findAnswerTable(words: OcrWord[], width: number, height: number): AnswerTable | undefined {
  const sizes = words.map((word) => word.height).filter((size) => size > 0).sort((a, b) => a - b)
  const lineHeight = sizes[Math.floor(sizes.length / 2)]
  if (!lineHeight) return
  const rows: Row[] = []
  const centerY = (word: OcrWord) => word.y + word.height / 2
  for (const word of [...words].sort((a, b) => centerY(a) - centerY(b))) {
    const last = rows.at(-1)
    const y = centerY(word)
    if (last && y - last.y <= lineHeight * 0.49) last.words.push(word)
    else rows.push({ words: [word], y })
  }
  rows.forEach((row) => row.words.sort((a, b) => a.x - b.x))

  const rowParts = rows.map((row) => {
    const rowText = row.words.map(({ text }) => text).join(' ')
    const marker = /^(?:[oO0○●□■✓✔·•]\s*)?([A-Pa-p])\s*\)(?:\s|$)/.exec(rowText)
    const label = marker && row.words[0].x < width * 0.3 ? (marker[1] === 'l' ? 'I' : marker[1].toUpperCase()) : null
    const markedWords = label ? marker![0].trim().split(/\s+/).length : 0
    const groups: OcrWord[][] = []
    for (const word of row.words.slice(markedWords)) {
      const group = groups.at(-1)
      const last = group?.at(-1)
      if (last && word.x - last.x - last.width < lineHeight * 2.25) group!.push(word)
      else groups.push([word])
    }
    const columns = groups.map((group) => (group[0].x + group.at(-1)!.x + group.at(-1)!.width) / 2)
    return { label, columns, text: rowText }
  })
  const matches = (candidate: number[], reference: number[]) => candidate.length === reference.length &&
    candidate.every((x, index) => Math.abs(x - reference[index]) < width * 0.045)

  for (let first = 0; first < rows.length; first++) {
    const reference = rowParts[first]
    if (!reference.label || reference.columns.length < 2 || reference.columns.length > 5) continue
    const indices: number[] = []
    const labels: string[] = []
    for (let index = first; index < rows.length && index < first + 18; index++) {
      if (index > first && rows[index].y - rows[index - 1].y > lineHeight * 3.4) break
      const row = rowParts[index]
      if (!matches(row.columns, reference.columns)) break
      if (row.label) {
        if (labels.length && row.label <= labels.at(-1)!) break
        labels.push(row.label)
      }
      indices.push(index)
    }
    if (labels.length < 3) continue

    let headerStart = first
    let dataStart = first
    for (let index = first - 1; index >= 0 && first - index <= 8; index--) {
      if (/\?\s*$/.test(rowParts[index].text)) break
      if (!matches(rowParts[index].columns, reference.columns)) break
      dataStart = index
    }
    // The heading can have multiple wrapped lines. Anchor its top to the end of the question.
    for (let index = dataStart - 1; index >= Math.max(0, first - 10); index--) {
      if (!/\?\s*$/.test(rowParts[index].text)) continue
      headerStart = index + 1
      break
    }
    if (headerStart >= first) continue
    const headingRows = rows.slice(headerStart, first)
    if (!headingRows.some((row) => row.words.length >= 2) || rows[first].y - rows[headerStart - 1].y > lineHeight * 13) continue

    // Some OCR passes omit radio letters but still read every data cell. Count the regular rows before the first readable letter.
    const spacing = rows[indices[1]].y - rows[first].y
    let preceding = 0
    const possiblePrecedingRows = reference.label.charCodeAt(0) - 65
    for (let index = first - 1; index >= headerStart && preceding < possiblePrecedingRows; index--) {
      const aligned = matches(rowParts[index].columns, reference.columns)
      if (!aligned || Math.abs(rows[index + 1].y - rows[index].y - spacing) > lineHeight * 0.45) break
      preceding++
    }
    const last = indices.at(-1)!
    const bounds = rows.slice(headerStart, last + 1).flatMap((row) => row.words)
    const pad = lineHeight * 0.8
    return {
      // The crop starts after the prompt, so preceding options are still visible when OCR skips their letters.
      rowCount: Math.max(indices.length + preceding, labels.at(-1)!.charCodeAt(0) - 64),
      region: {
        left: Math.max(0, (Math.min(...bounds.map((word) => word.x)) - pad * 3.2) / width),
        top: Math.max(0, (Math.min(...headingRows[0].words.map((word) => word.y)) - pad * 0.6) / height),
        right: Math.min(1, (Math.max(...bounds.map((word) => word.x + word.width)) + pad) / width),
        bottom: Math.min(1, (Math.max(...rows[last].words.map((word) => word.y + word.height)) + pad * 0.6) / height)
      }
    }
  }
}
