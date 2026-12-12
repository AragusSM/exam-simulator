import { describe, expect, it } from 'vitest'
import { missingPrintedItems, verifyImportedQuestion } from './importVerifier'
import type { ParsedPage, ParsedQuestionDraft } from './examParser'

const page = (pageNumber: number, text: string): ParsedPage => ({ pageNumber, text, usedOcr: true })
const draft: ParsedQuestionDraft = {
  sourceItemNumber: 1,
  questionStem: 'Which value is printed in the example?',
  answerChoices: [{ label: 'A', text: 'First value' }, { label: 'B', text: 'Second value' }],
  correctAnswer: 'B',
  explanation: 'Correct Answer: B. Incorrect Answers: A and C. The source lists three options.',
  parseWarnings: [],
  sourceAnswerPages: [1]
}

describe('source verification', () => {
  it('recovers a missing choice from its printed label and text', () => {
    const result = verifyImportedQuestion(draft, [page(1, 'Item 1 of 2\n1. Which value?\nA) First value\nB) Second value\nC) Third value')], [page(1, 'Item 1 of 2\nCorrect Answer: B.')])
    expect(result.answerChoices).toEqual([...draft.answerChoices, { label: 'C', text: 'Third value' }])
    expect(result.parseWarnings).toEqual([])
  })

  it('withholds scoring for conflicting keys and ignores a key from another item', () => {
    const first = page(1, 'Item 1 of 2\nCorrect Answer: B.')
    expect(verifyImportedQuestion(draft, [], [first, page(2, 'Item 2 of 2\nCorrect Answer: A.')]).correctAnswer).toBe('B')
    const conflict = verifyImportedQuestion(draft, [], [first, page(2, 'Item 1 of 2\nCorrect Answer: A.')])
    expect(conflict.correctAnswer).toBeNull()
    expect(conflict.parseWarnings.join(' ')).toContain('conflicting answer letters')
  })

  it('detects a complete choice list whose source text was assigned to the wrong labels', () => {
    const choices = [{ label: 'A', text: 'Second value' }, { label: 'B', text: 'First value' }, { label: 'C', text: 'Third value' }]
    const result = verifyImportedQuestion({ ...draft, answerChoices: choices }, [page(1, 'Item 1 of 2\nA) First value\nB) Second value\nC) Third value')], [])
    expect(result.answerChoices.map(({ text }) => text)).toEqual(['First value', 'Second value', 'Third value'])
  })

  it('does not invent a missing option or score a key outside the choices', () => {
    const result = verifyImportedQuestion(draft, [], [page(1, 'Item 1 of 2\nCorrect Answer: D.')])
    expect(result.answerChoices).toEqual(draft.answerChoices)
    expect(result.correctAnswer).toBeNull()
  })

  it('reads a lowercase OCR l as capital I when the printed distractors end at H', () => {
    const partial = 'Correct Answer: l.\n\nIncorrect Answers: A, B, C, D, E, F, G, and H.'
    const choices = [...'ABCDEFGH'].map((label) => ({ label, text: `Printed option ${label}` }))
    const question = page(1, 'Item 1 of 2\nH) Previous option\nl)\nFirst column\nSecond column\n\nPrevious Next')
    const result = verifyImportedQuestion({ ...draft, correctAnswer: 'L', answerChoices: choices, explanation: partial }, [question], [page(2, `Item 1 of 2\n${partial}`)])
    expect(result.correctAnswer).toBe('I')
    expect(result.answerChoices[8]).toEqual({ label: 'I', text: 'First column Second column' })
    expect(result.parseWarnings).toEqual([])
  })

  it('preserves a real option L when the distractor list includes I and ends at K', () => {
    const explanation = 'Correct Answer: l.\nIncorrect Answers: A, B, C, D, E, F, G, H, I, J, and K.'
    const choices = [...'ABCDEFGHIJKL'].map((label) => ({ label, text: `Printed option ${label}` }))
    const result = verifyImportedQuestion({ ...draft, answerChoices: choices, explanation }, [], [page(1, `Item 1 of 2\n${explanation}`)])
    expect(result.correctAnswer).toBe('L')
    expect(result.parseWarnings).toEqual([])
  })

  it('looks for missing numbers only when the printed total is consistent', () => {
    const pages = [page(1, 'Item 1 of 3'), page(2, 'Item 3 of 3')]
    expect(missingPrintedItems(pages, [1, 3])).toEqual([2])
    expect(missingPrintedItems([pages[0], page(2, 'Item 9 of 12')], [1, 9])).toEqual([])
  })
})
