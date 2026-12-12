import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { assembleSet, extractItemNumber, needsOcr, parseQuestionPage, type ParsedPage } from '../../../parser/examParser'
import { joinPdfTextItems } from '../../../parser/pdfText'
import { refineWithVisualPage, shouldCheckVisual } from '../../../parser/visualMatch'
import { missingPrintedItems, verifyImportedQuestion } from '../../../parser/importVerifier'
import type { OcrResult } from '../../../shared/ocr'
import type { FileMeta, ParseProgress, Question, QuestionImage } from '../../../shared/types'
import { createId } from '../../../shared/files'
import { bytesFromBase64, loadPdfDocument } from './pdfjs'
import { embeddedFigureRegions, embeddedStemTop, isAboveStem, scannedFigureRegions, stemTop, type Region } from './figureRegions'
import { findAnswerTable, type AnswerTable } from './answerTable'

export interface IngestResult {
  questions: Question[]
  warnings: string[]
  questionCount: number
  answerCount: number
}

const PAGE_CONCURRENCY = 3

interface ExtractedPage extends ParsedPage {
  figures: Region[]
  stemY?: number
  answerTable?: AnswerTable
}

async function pageTextItems(page: PDFPageProxy): Promise<TextItem[]> {
  const { items } = await page.getTextContent()
  return items.filter((item) => 'str' in item)
}

async function renderPagePng(page: PDFPageProxy, scale = 2): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create a canvas for PDF rendering.')
  await page.render({ canvasContext: ctx, viewport }).promise
  return canvas
}

function cropCanvas(
  source: HTMLCanvasElement,
  box: { left: number; top: number; right: number; bottom: number },
  kind: 'figure' | 'table' | 'lab'
): QuestionImage {
  const x = Math.floor(source.width * box.left)
  const y = Math.floor(source.height * box.top)
  const width = Math.max(1, Math.floor(source.width * (box.right - box.left)))
  const height = Math.max(1, Math.floor(source.height * (box.bottom - box.top)))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return { dataUrl: source.toDataURL('image/png'), width, height, kind }
  ctx.drawImage(source, x, y, width, height, 0, 0, width, height)
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), width, height, kind }
}

function cropFigure(source: HTMLCanvasElement, region: Region, stemY: number | undefined): QuestionImage {
  const image = cropCanvas(source, region, 'figure')
  if (isAboveStem(region, stemY)) image.position = 'above-stem'
  return image
}

function cropQuestionPage(page: PDFPageProxy, source: HTMLCanvasElement, items: TextItem[]): QuestionImage {
  const viewport = page.getViewport({ scale: 1 })
  let headerBottom = 0.05
  let footerTop = 0.97
  for (const item of items) {
    const text = item.str.trim()
    if (!text) continue
    const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
    const ratio = y / viewport.height
    if (
      /^(exam section|item\s+\d|time remaining|mark|national board|medicine self-assessment)$/i.test(text) ||
      /^\d+\s*hr\s+\d+\s*min/i.test(text)
    ) {
      if (ratio < 0.28) headerBottom = Math.max(headerBottom, ratio + 0.015)
    }
    if (/^(previous|next|lab values|calculator|review|help|pause)$/i.test(text) && ratio > 0.7) {
      footerTop = Math.min(footerTop, ratio - 0.01)
    }
  }
  const top = Math.min(Math.max(0.02, headerBottom), 0.16)
  const bottom = Math.max(top + 0.45, Math.min(0.98, footerTop))
  return cropCanvas(source, { left: 0.008, top, right: 0.992, bottom }, 'lab')
}

async function ocrPage(page: PDFPageProxy, scale: number, findFigures = false): Promise<OcrResult & Pick<ExtractedPage, 'figures' | 'stemY' | 'answerTable'>> {
  const canvas = await renderPagePng(page, scale)
  try {
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode the rendered page.')), 'image/png')
    })
    const result = await window.practiceExam.ocrImage(new Uint8Array(await png.arrayBuffer()), findFigures)
    let figures: Region[] = []
    let stemY: number | undefined
    const answerTable = findFigures && result.words ? findAnswerTable(result.words, canvas.width, canvas.height) : undefined
    if (findFigures) {
      const parsed = parseQuestionPage(result.text, page.pageNumber)
      figures = result.words || parsed?.needsFigure
        ? scannedFigureRegions(canvas, result.words ?? [], canvas, /exam\s+section|time\s+remaining/i.test(result.text), Boolean(parsed?.needsFigure))
        : []
      if (figures.length && result.words && parsed) {
        const positions = result.words.map((word) => ({ text: word.text, x: word.x / canvas.width, y: word.y / canvas.height }))
        stemY = stemTop(positions, parsed.sourceItemNumber, parsed.questionStem)
      }
    }
    return { ...result, figures, stemY, answerTable }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

async function extractPages(
  doc: PDFDocumentProxy,
  file: FileMeta,
  kind: 'question' | 'answer',
  onProgress: (current: number, total: number, detail: string) => void
): Promise<ExtractedPage[]> {
  const pages: ExtractedPage[] = new Array(doc.numPages)
  let completed = 0
  let next = 1
  let failure: Error | undefined
  const readPage = async (i: number): Promise<ExtractedPage> => {
    const page = await doc.getPage(i)
    try {
      const embeddedText = joinPdfTextItems(await pageTextItems(page))
      if (!needsOcr(embeddedText)) return { pageNumber: i, text: embeddedText, usedOcr: false, figures: [] }

      // Keep small choice labels legible on screenshot-based PDFs.
      const viewport = page.getViewport({ scale: 1 })
      const scale = Math.min(2, 2800 / Math.max(viewport.width, viewport.height))
      const result = await ocrPage(page, scale, kind === 'question').catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`Could not read text from ${file.name} (page ${i}). ${message}`)
      })
      let text = result.text

      // OCR can combine a radio circle and a table choice label at one scale.
      // Keep the alternate reading only if it recovers more labels for the same item.
      if (kind === 'question' && scale > 1.35) {
        const draft = parseQuestionPage(text, i)
        if (draft?.needsTableImage) {
          const alternateText = await ocrPage(page, 1.35).then((result) => result.text).catch(() => '')
          const alternate = parseQuestionPage(alternateText, i)
          if (alternate?.needsTableImage && alternate.sourceItemNumber === draft.sourceItemNumber &&
            alternate.answerChoices.length > draft.answerChoices.length) {
            text = alternateText
          }
        }
      }
      return { pageNumber: i, text, usedOcr: true, figures: result.figures, stemY: result.stemY, answerTable: result.answerTable }
    } finally {
      page.cleanup()
    }
  }
  await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, doc.numPages) }, async () => {
    while (next <= doc.numPages && !failure) {
      const pageNumber = next++
      try {
        pages[pageNumber - 1] = await readPage(pageNumber)
        onProgress(++completed, doc.numPages, file.name)
      } catch (error) {
        failure ??= error instanceof Error ? error : new Error(String(error))
      }
    }
  }))
  if (failure) throw failure
  return pages
}

async function ocrDataUrl(dataUrl: string): Promise<string> {
  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '')
  if (!base64 || typeof window === 'undefined' || !window.practiceExam?.ocrImage) return ''
  try {
    return (await window.practiceExam.ocrImage(bytesFromBase64(base64))).text
  } catch {
    return ''
  }
}

function tableSourcePages(pages: ParsedPage[], item: number, labels: string[], fallback: number): number[] {
  const candidates = pages.filter((page) => extractItemNumber(page.text)?.item === item).map((page) => ({
    number: page.pageNumber,
    labels: new Set([...page.text.matchAll(/^\s*(?:[oO0○●□·*]\s*)?([A-P])\s*[).]/gm)]
      .map((match) => match[1]).filter((label) => labels.includes(label)))
  })).sort((left, right) => right.labels.size - left.labels.size)
  const seen = new Set<string>()
  const selected: number[] = []
  for (const candidate of candidates) {
    if (![...candidate.labels].some((label) => !seen.has(label))) continue
    selected.push(candidate.number)
    candidate.labels.forEach((label) => seen.add(label))
  }
  return selected.length ? selected.sort((a, b) => a - b) : [fallback]
}

function embeddedAnswerTable(page: PDFPageProxy, items: TextItem[]): AnswerTable | undefined {
  const viewport = page.getViewport({ scale: 1 })
  const words = items.flatMap((item) => {
    if (!item.str.trim()) return []
    const [x, baseline] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
    return [{ text: item.str, x, y: baseline - item.height, width: item.width, height: item.height }]
  })
  return findAnswerTable(words, viewport.width, viewport.height)
}

export async function ingestPair(
  questionPdf: FileMeta,
  answerPdf: FileMeta,
  onProgress: (progress: ParseProgress) => void
): Promise<IngestResult> {
  onProgress({ stage: 'Reading question PDF', current: 0, total: 1, detail: questionPdf.name })
  const questionDoc = await loadPdfDocument(questionPdf.path)
  try {
    return await preparePair(questionDoc, questionPdf, answerPdf, onProgress)
  } finally {
    await questionDoc.destroy()
  }
}

async function preparePair(
  questionDoc: PDFDocumentProxy,
  questionPdf: FileMeta,
  answerPdf: FileMeta,
  onProgress: (progress: ParseProgress) => void
): Promise<IngestResult> {
  const questionPages = await extractPages(questionDoc, questionPdf, 'question', (current, total, detail) => {
    onProgress({ stage: 'Reading question PDF', current, total, detail })
  })
  onProgress({ stage: 'Reading answer PDF', current: 0, total: 1, detail: answerPdf.name })
  const answerDoc = await loadPdfDocument(answerPdf.path)
  let answerPages: ParsedPage[]
  try {
    answerPages = await extractPages(answerDoc, answerPdf, 'answer', (current, total, detail) => {
      onProgress({ stage: 'Reading answer PDF', current, total, detail })
    })
  } finally {
    await answerDoc.destroy()
  }

  const assembled = assembleSet(questionPages, answerPages)
  const missingItems = missingPrintedItems(questionPages, assembled.questions.map((draft) => draft.sourceItemNumber))
  if (missingItems.length) {
    const list = missingItems.slice(0, 12).join(', ')
    assembled.warnings.push(`Some items in the PDF numbering were not imported: ${list}${missingItems.length > 12 ? ', …' : ''}.`)
  }
  const questions: Question[] = []
  for (let index = 0; index < assembled.questions.length; index++) {
    let draft = assembled.questions[index]
    const questionImages: QuestionImage[] = []
    const pageNumber = draft.sourceQuestionPage ?? index + 1
    const itemQuestionPages = questionPages.filter((page) => page.pageNumber === pageNumber || extractItemNumber(page.text)?.item === draft.sourceItemNumber)
    const itemAnswerPages = draft.sourceAnswerPages.map((number) => answerPages[number - 1]).filter(Boolean)
    let pageImageDataUrl: string | undefined
    const checkVisual = shouldCheckVisual(draft)
    onProgress({
      stage: checkVisual ? 'Comparing to original page' : 'Preparing questions',
      current: index + 1,
      total: assembled.questions.length,
      detail: `Item ${draft.sourceItemNumber}`
    })
    let canvas: HTMLCanvasElement | undefined
    try {
      const page = await questionDoc.getPage(pageNumber)
      canvas = await renderPagePng(page, 1.45)
      const textItems = await pageTextItems(page)
      const crop = cropQuestionPage(page, canvas, textItems)
      const source = itemQuestionPages.find((candidate) => candidate.pageNumber === pageNumber)
      pageImageDataUrl = crop.dataUrl
      if (checkVisual) {
        const visualText = await ocrDataUrl(crop.dataUrl)
        if (visualText.trim()) draft = refineWithVisualPage(draft, visualText)
      }
      draft = verifyImportedQuestion(draft, itemQuestionPages, itemAnswerPages)
      const answerTable = source?.usedOcr ? source.answerTable : embeddedAnswerTable(page, textItems)
      const promptEnd = draft.questionStem.lastIndexOf('?')
      if (answerTable && draft.answerChoices.length >= 2 && answerTable.rowCount >= draft.answerChoices.length) {
        questionImages.push(cropCanvas(canvas, answerTable.region, 'table'))
        if (promptEnd >= 0) draft.questionStem = draft.questionStem.slice(0, promptEnd + 1)
        draft.answerChoices = draft.answerChoices.map(({ label }) => ({ label, text: '' }))
        draft.needsTableImage = true
      } else if (draft.needsTableImage) {
        const tablePages = tableSourcePages(questionPages, draft.sourceItemNumber, draft.answerChoices.map((choice) => choice.label), page.pageNumber)
        for (const tablePageNumber of tablePages) {
          if (tablePageNumber === page.pageNumber) {
            questionImages.push({ ...crop, kind: 'table' })
          } else {
            const tablePage = await questionDoc.getPage(tablePageNumber)
            const tableCanvas = await renderPagePng(tablePage, 1.45)
            try {
              questionImages.push({ ...cropQuestionPage(tablePage, tableCanvas, await pageTextItems(tablePage)), kind: 'table' })
            } finally {
              tableCanvas.width = 0
              tableCanvas.height = 0
            }
          }
        }
      }
      const embedded = source?.usedOcr ? [] : await embeddedFigureRegions(page).catch(() => [])
      const regions = embedded.length ? embedded : source?.figures ?? []
      const stemY = embedded.length ? await embeddedStemTop(page, draft.sourceItemNumber, draft.questionStem) : source?.stemY
      for (const region of regions) questionImages.push(cropFigure(canvas, region, stemY))
      if (!regions.length) {
        const alternate = itemQuestionPages.find((candidate) => candidate.figures.length)
        if (alternate) {
          const figurePage = await questionDoc.getPage(alternate.pageNumber)
          const figureCanvas = await renderPagePng(figurePage, 1.45)
          try {
            for (const region of alternate.figures) questionImages.push(cropFigure(figureCanvas, region, alternate.stemY))
          } finally {
            figureCanvas.width = 0
            figureCanvas.height = 0
          }
        } else if (draft.needsFigure && !draft.needsTableImage) {
          draft = { ...draft, usedOriginalImage: true, parseWarnings: [...draft.parseWarnings, 'The figure could not be separated reliably. Showing the original question page.'] }
        }
      }
    } catch {
      draft = verifyImportedQuestion(draft, itemQuestionPages, itemAnswerPages)
      if (!pageImageDataUrl) draft.parseWarnings.push('The original question page could not be prepared for preview.')
    } finally {
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
      }
    }
    questions.push({
      id: createId('q'),
      questionNumber: index + 1,
      sourceItemNumber: draft.sourceItemNumber,
      sourceQuestionPdf: questionPdf.name,
      sourceQuestionPdfPath: questionPdf.path,
      sourceAnswerPdf: answerPdf.name,
      sourceQuestionPage: pageNumber,
      sourceAnswerPages: draft.sourceAnswerPages,
      questionStem: draft.questionStem,
      questionImages,
      pageImageDataUrl,
      answerChoices: draft.answerChoices,
      correctAnswer: draft.correctAnswer,
      explanation: draft.explanation,
      explanationImages: [],
      userAnswer: null,
      flagged: false,
      highlights: [],
      strikethroughChoices: [],
      notes: '',
      reviewStatus: 'unanswered',
      parseWarnings: draft.parseWarnings,
      usedOriginalImage: Boolean(pageImageDataUrl && draft.usedOriginalImage)
    })
  }

  return {
    questions,
    warnings: assembled.warnings,
    questionCount: assembled.questions.length,
    answerCount: questions.filter((q) => q.sourceAnswerPages.length > 0).length
  }
}
