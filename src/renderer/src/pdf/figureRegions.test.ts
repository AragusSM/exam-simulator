import { describe, expect, it, vi } from 'vitest'
import type { PDFPageProxy } from 'pdfjs-dist'
import { embeddedFigureRegions, isAboveStem, stemTop } from './figureRegions'

vi.mock('./pdfjs', () => ({ pdfjsLib: { OPS: { save: 10, restore: 11, transform: 12, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, paintImageXObject: 85 } } }))

describe('embedded question figures', () => {
  it('maps a transformed figure to its displayed rectangle and skips a page-wide screenshot', async () => {
    const page = {
      getViewport: () => ({ width: 800, height: 600, convertToViewportPoint: (x: number, y: number) => [x, 600 - y] }),
      getOperatorList: async () => ({
        fnArray: [10, 12, 85, 11, 74, 12, 85, 75],
        argsArray: [null, [800, 0, 0, 600, 0, 0], ['background'], null,
          [[1, 0, 0, 1, 200, 150]], [400, 0, 0, 150, 0, 0], ['figure'], null]
      })
    } as unknown as PDFPageProxy
    expect(await embeddedFigureRegions(page)).toEqual([{ left: 0.25, top: 0.5, right: 0.75, bottom: 0.75 }])
  })

  it('keeps clearly preceding figures above the stem and puts side figures below', () => {
    const top = stemTop([{ text: 'II.', x: 0.03, y: 0.53 }], 11, 'A question stem starts here')
    expect(isAboveStem({ left: 0.3, top: 0.12, right: 0.7, bottom: 0.48 }, top)).toBe(true)
    expect(isAboveStem({ left: 0.66, top: 0.4, right: 0.94, bottom: 0.65 }, top)).toBe(false)
    expect(isAboveStem({ left: 0.3, top: 0.12, right: 0.7, bottom: 0.48 }, undefined)).toBe(false)
  })
})
