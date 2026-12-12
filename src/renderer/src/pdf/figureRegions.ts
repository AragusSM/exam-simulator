import type { PDFPageProxy } from 'pdfjs-dist'
import type { OcrWord } from '../../../shared/ocr'
import { pdfjsLib } from './pdfjs'

export interface Region {
  left: number
  top: number
  right: number
  bottom: number
}

interface TextPosition {
  text: string
  x: number
  y: number
}

export function stemTop(positions: TextPosition[], item: number, stem: string): number | undefined {
  const normalize = (value: string) => value.toLowerCase().match(/[a-z0-9]+/g) ?? []
  const prefix = normalize(stem).slice(0, 5)
  const body = positions.filter(({ y }) => y > 0.1 && y < 0.9)
  const numbered = body.find(({ text, x }) => x < 0.35 &&
    (new RegExp(`^${item}\\.(?:\\s|$)`).test(text.trim()) ||
      /^[Il1]+\.$/.test(text.trim()) && text.trim().replace(/[Il]/g, '1') === `${item}.`))
  if (numbered) return numbered.y
  if (prefix.length < 4) return
  const matches = body.filter((entry) => {
    const first = normalize(entry.text)
    if (first[0] !== prefix[0]) return false
    const sameRow = body.filter((other) => other.x >= entry.x && Math.abs(other.y - entry.y) < 0.012)
      .sort((a, b) => a.x - b.x)
    const tokens = normalize(sameRow.map(({ text }) => text).join(' '))
    return prefix.every((word, index) => word === tokens[index])
  })
  return matches.sort((a, b) => a.y - b.y)[0]?.y
}

export async function embeddedStemTop(page: PDFPageProxy, item: number, stem: string): Promise<number | undefined> {
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  return stemTop(content.items.flatMap((entry) => {
    if (!('str' in entry)) return []
    const [x, y] = viewport.convertToViewportPoint(entry.transform[4], entry.transform[5])
    return [{ text: entry.str, x: x / viewport.width, y: (y - entry.height) / viewport.height }]
  }), item, stem)
}

export function isAboveStem(region: Region, stemY: number | undefined): boolean {
  return stemY !== undefined && region.bottom <= stemY + 0.012
}

type Matrix = [number, number, number, number, number, number]
const identity: Matrix = [1, 0, 0, 1, 0, 0]

function multiply([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f]
}

export async function embeddedFigureRegions(page: PDFPageProxy): Promise<Region[]> {
  const { OPS } = pdfjsLib
  const { fnArray, argsArray } = await page.getOperatorList()
  const viewport = page.getViewport({ scale: 1 })
  const stack: Matrix[] = []
  let matrix = identity
  const regions: Region[] = []
  const addImage = (placement: Matrix) => {
    const [a, b, c, d, e, f] = placement
    const corners = [[e, f], [a + e, b + f], [c + e, d + f], [a + c + e, b + d + f]]
      .map(([x, y]) => viewport.convertToViewportPoint(x, y))
    const xs = corners.map(([x]) => x / viewport.width)
    const ys = corners.map(([, y]) => y / viewport.height)
    const region = { left: Math.max(0, Math.min(...xs)), top: Math.max(0, Math.min(...ys)), right: Math.min(1, Math.max(...xs)), bottom: Math.min(1, Math.max(...ys)) }
    const width = region.right - region.left
    const height = region.bottom - region.top
    // Skip tiny logos and page-sized raster backgrounds.
    if (width >= 0.07 && height >= 0.075 && width * height >= 0.012 && width * height < 0.77 &&
      !(region.bottom < 0.14 || region.top > 0.86) && !regions.some((other) => overlap(other, region) > 0.88)) {
      regions.push(region)
    }
  }

  for (let index = 0; index < fnArray.length; index++) {
    const args = argsArray[index]
    switch (fnArray[index]) {
      case OPS.save:
      case OPS.paintFormXObjectBegin:
      case OPS.beginGroup: {
        stack.push(matrix)
        const transform = fnArray[index] === OPS.beginGroup ? args?.[0]?.matrix : args?.[0]
        if (transform?.length === 6) matrix = multiply(matrix, transform as Matrix)
        break
      }
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
      case OPS.endGroup:
        matrix = stack.pop() ?? identity
        break
      case OPS.transform:
        matrix = multiply(matrix, args as Matrix)
        break
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
        addImage(matrix)
        break
      case OPS.paintInlineImageXObjectGroup:
        for (const image of args[1]) addImage(multiply(matrix, image.transform))
        break
      case OPS.paintImageXObjectRepeat: {
        const [, xScale, yScale, positions] = args
        for (let i = 0; i < positions.length; i += 2) {
          addImage(multiply(matrix, [xScale, 0, 0, yScale, positions[i], positions[i + 1]]))
        }
        break
      }
    }
  }
  return regions.sort((a, b) => a.top - b.top || a.left - b.left)
}

function overlap(a: Region, b: Region): number {
  const shared = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return shared / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top))
}

export function scannedFigureRegions(
  source: HTMLCanvasElement,
  words: OcrWord[],
  ocrSize: { width: number; height: number },
  examScreenshot: boolean,
  expectsFigure: boolean
): Region[] {
  const preview = document.createElement('canvas')
  preview.width = 360
  preview.height = Math.max(1, Math.round(360 * source.height / source.width))
  const ctx = preview.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  const { width, height } = preview
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  const sx = width / ocrSize.width
  const sy = height / ocrSize.height
  // Remove OCR words from the detection image only. The displayed crop keeps labels.
  for (const word of words) ctx.fillRect(word.x * sx - 1, word.y * sy - 1, word.width * sx + 2, word.height * sy + 2)
  const pixels = ctx.getImageData(0, 0, width, height).data
  const top = examScreenshot ? 0.101 : 0.025
  const bottom = examScreenshot ? 0.927 : 0.975
  const strong = findInkRegions(pixels, width, height, top, bottom, expectsFigure, false)
  // A lightly printed grid can disappear at the normal photo threshold.
  if (!strong.length && expectsFigure) return findInkRegions(pixels, width, height, top, bottom, true, true)
  return strong
}

function findInkRegions(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  marginTop: number,
  marginBottom: number,
  expectsFigure: boolean,
  faint: boolean
): Region[] {
  const step = 4
  const columns = Math.floor(width / step)
  const rows = Math.floor(height / step)
  const ink = new Uint8Array(columns * rows)
  const threshold = faint ? 246 : 218
  const minInk = faint ? 3 : expectsFigure ? 4 : 8
  for (let row = Math.ceil(rows * marginTop); row < rows * marginBottom; row++) {
    for (let col = 1; col < columns - 1; col++) {
      let dark = 0
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const offset = ((row * step + dy) * width + col * step + dx) * 4
          if (Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]) < threshold) dark++
        }
      }
      if (dark >= minInk) ink[row * columns + col] = 1
    }
  }

  const regions: Region[] = []
  for (let seed = 0; seed < ink.length; seed++) {
    if (!ink[seed]) continue
    const queue = [seed]
    ink[seed] = 0
    let left = columns, right = 0, top = rows, bottom = 0
    for (let index = 0; index < queue.length; index++) {
      const col = queue[index] % columns
      const row = Math.floor(queue[index] / columns)
      left = Math.min(left, col)
      right = Math.max(right, col + 1)
      top = Math.min(top, row)
      bottom = Math.max(bottom, row + 1)
      for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++) {
        for (let x = Math.max(0, col - 1); x <= Math.min(columns - 1, col + 1); x++) {
          const neighbor = y * columns + x
          if (!ink[neighbor]) continue
          ink[neighbor] = 0
          queue.push(neighbor)
        }
      }
    }
    const w = right - left
    const h = bottom - top
    if (w / columns < 0.105 || h / rows < 0.09 || w / columns > 0.94 ||
      w * h / (columns * rows) < (expectsFigure ? 0.022 : 0.038) ||
      queue.length / (w * h) < (expectsFigure ? 0.19 : 0.45)) continue
    regions.push({ left: Math.max(0, (left - 1) * step / width), top: Math.max(marginTop, (top - 1) * step / height), right: Math.min(1, (right + 1) * step / width), bottom: Math.min(marginBottom, (bottom + 1) * step / height) })
  }
  return regions.sort((a, b) => a.top - b.top || a.left - b.left)
}
