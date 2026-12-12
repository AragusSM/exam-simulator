import { extractItemNumber, hasExplanationLeak, parseQuestionPage, stripChrome, type ParsedPage, type ParsedQuestionDraft } from './examParser'
import { printedChoiceLabels } from './explanationSections'

export function verifyImportedQuestion(
  draft: ParsedQuestionDraft,
  questionPages: ParsedPage[],
  answerPages: ParsedPage[]
): ParsedQuestionDraft {
  const warnings = [...draft.parseWarnings]
  const explicitKeys = new Set<string>()
  let recoveredCapitalI = false
  for (const page of answerPages) {
    const item = extractItemNumber(page.text)
    if (item && item.item !== draft.sourceItemNumber) continue
    for (const match of page.text.matchAll(/^\s*correct\s*answer\s*:\s*([A-P])\b/gim)) {
      const printed = match[1]
      const capitalI = printed === 'l' && ambiguousKeyIsCapitalI(page.text, draft.explanation)
      if (capitalI) recoveredCapitalI = true
      explicitKeys.add(capitalI ? 'I' : printed.toUpperCase())
    }
  }

  let correctAnswer = draft.correctAnswer
  if (explicitKeys.size === 1) correctAnswer = [...explicitKeys][0]
  if (explicitKeys.size > 1) {
    correctAnswer = null
    warnings.push('The source pages show conflicting answer letters. This item will not be scored.')
  }

  const expected = printedChoiceLabels(draft.explanation, correctAnswer)
  let answerChoices = draft.answerChoices
  if (correctAnswer === 'I' && recoveredCapitalI && expected?.includes('I') && !answerChoices.some(({ label }) => label === 'I')) {
    const missing = expected.filter((label) => !answerChoices.some((choice) => choice.label === label))
    if (missing.length === 1) {
      const recovered = [...questionPages, ...answerPages]
        .filter((page) => extractItemNumber(page.text)?.item === draft.sourceItemNumber)
        .map((page) => readCapitalIChoice(page.text)).find(Boolean)
      if (recovered) {
        answerChoices = [...answerChoices, { label: 'I', text: recovered }].sort((a, b) => a.label.localeCompare(b.label))
      }
    }
  }
  if (expected && !draft.needsTableImage) {
    // Consult the original question before falling back to the repeated question on answer pages.
    const candidates = [...questionPages, ...answerPages].filter((page) => extractItemNumber(page.text)?.item === draft.sourceItemNumber)
    for (const page of candidates) {
      const printed = readLabeledChoices(page.text, expected)
      if (hasExpectedChoices(answerChoices, expected)) {
        if (printed && hasExpectedChoices(printed, expected) && hasSwappedChoice(answerChoices, printed)) answerChoices = printed
        // A complete list from the question PDF takes precedence over the answer-page copy.
        if (printed) break
        continue
      }
      const recovered = printed ?? parseQuestionPage(page.text, page.pageNumber)?.answerChoices
      if (recovered && hasExpectedChoices(recovered, expected)) {
        answerChoices = recovered
        break
      }
    }
  }

  let usedOriginalImage = draft.usedOriginalImage
  if (expected && !draft.needsTableImage && !hasExpectedChoices(answerChoices, expected)) {
    warnings.push('The imported choices do not match the letters listed in the answer PDF. Compare with the original question.')
    usedOriginalImage = true
  }
  if (correctAnswer && !answerChoices.some((choice) => choice.label === correctAnswer)) {
    correctAnswer = null
    warnings.push('The printed answer letter does not match an available choice. This item will not be scored.')
  }
  if (correctAnswer) {
    const missing = warnings.indexOf('Correct answer letter could not be identified automatically.')
    if (missing >= 0) warnings.splice(missing, 1)
  }
  return { ...draft, answerChoices, correctAnswer, parseWarnings: [...new Set(warnings)], usedOriginalImage }
}

function ambiguousKeyIsCapitalI(pageText: string, explanation: string): boolean {
  // In a complete printed distractor list exactly one of the two letters can fill the gap.
  const hasI = printedChoiceLabels(pageText, 'I') ?? printedChoiceLabels(explanation, 'I')
  const hasL = printedChoiceLabels(pageText, 'L') ?? printedChoiceLabels(explanation, 'L')
  return Boolean(hasI && !hasL)
}

function readCapitalIChoice(pageText: string): string | undefined {
  const body = stripChrome(pageText).split(/^\s*(?:correct answer|incorrect answers|educational objective)\s*:/im)[0]
  const rows = [...body.matchAll(/^[ \t]*(?:[oO0○●□■✓✔·•][ \t]*)?[Il][ \t]*\)[ \t]*/gm)]
  if (rows.length !== 1) return
  const row = rows[0]
  const text = body.slice(row.index + row[0].length)
    .replace(/^\s*\n/, '')
    .split(/\n(?:\s*\n|[ \t]*(?:[oO0○●□■✓✔·•][ \t]*)?[A-Pa-p][ \t]*[).]|[ \t]*\d{1,3}\.\s+)/)[0]
    .replace(/\s+/g, ' ').trim()
  if (text && text.length <= 200 && !hasExplanationLeak(text)) return text
}

function hasSwappedChoice(choices: ParsedQuestionDraft['answerChoices'], printed: ParsedQuestionDraft['answerChoices']): boolean {
  const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  const sourceTexts = printed.map(({ text }) => normalize(text))
  return choices.some(({ text }, index) => {
    const normalized = normalize(text)
    return normalized.length >= 8 && sourceTexts[index] !== normalized && sourceTexts.includes(normalized)
  })
}

function hasExpectedChoices(choices: ParsedQuestionDraft['answerChoices'], labels: string[]): boolean {
  return choices.map(({ label }) => label).join('') === labels.join('') &&
    choices.every(({ text }) => text.trim() && !hasExplanationLeak(text))
}

function readLabeledChoices(text: string, expected: string[]): ParsedQuestionDraft['answerChoices'] | undefined {
  const body = stripChrome(text).split(/^\s*(?:correct answer|incorrect answers|educational objective)\s*:/im)[0]
  const markers = [...body.matchAll(/^[ \t]*(?:[oO0○●□■✓✔·•]\s*)?([A-P])\s*[).][ \t]+(?=\S)/gm)]
  if (markers.map((match) => match[1]).join('') !== expected.join('')) return
  return markers.map((match, index) => ({
    label: match[1],
    text: body.slice(match.index + match[0].length, markers[index + 1]?.index ?? body.length).replace(/\s+/g, ' ').trim()
  }))
}

export function missingPrintedItems(pages: ParsedPage[], items: number[]): number[] {
  const counts = new Map<number, number>()
  for (const page of pages) {
    const header = extractItemNumber(page.text)
    if (header?.of && header.item <= header.of && header.of <= 250) {
      counts.set(header.of, (counts.get(header.of) ?? 0) + 1)
    }
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  if (!top || top[1] < Math.max(2, pages.length * 0.6)) return []
  const known = new Set(items)
  return Array.from({ length: top[0] }, (_, index) => index + 1).filter((item) => !known.has(item))
}
