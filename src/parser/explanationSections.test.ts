import { describe, expect, it } from 'vitest'
import { explanationSections, printedChoiceLabels } from './explanationSections'

describe('printed answer explanations', () => {
  const text = [
    'Correct Answer: B.',
    'The main rationale.',
    'Incorrect Answers: A, C, and D.',
    'Choice A, given these findings, has a separate explanation.',
    'The remaining options (Choice C) and (Choice D) share this explanation.',
    'Educational Objective: The teaching point.',
    'References: The original citation.'
  ].join('\n\n')

  it('keeps headings and grouped distractor explanations from the source', () => {
    const sections = explanationSections(text)
    expect(sections.map((section) => section.heading)).toEqual([
      'Correct answer rationale', 'Choice A', 'Choices C, D', 'Educational objective', 'References'
    ])
    expect(sections[1].paragraphs[0]).toContain('given these findings')
    expect(sections[3].paragraphs).toEqual(['The teaching point.'])
  })

  it('uses only a complete, consistent printed option list', () => {
    expect(printedChoiceLabels(text, 'B')).toEqual(['A', 'B', 'C', 'D'])
    expect(printedChoiceLabels(text, 'C')).toBeUndefined()
    expect(printedChoiceLabels('Incorrect Answers: B and D.', 'A')).toBeUndefined()
  })
})
