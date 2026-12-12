import type { Question } from '../../../shared/types'
import { explanationSections } from '../../../parser/explanationSections'

export function AnswerExplanation({ question }: { question: Question }) {
  const sections = explanationSections(question.explanation)
  return (
    <section className="explanation" aria-label="Answer explanation">
      <h3>Answer explanation</h3>
      {sections.length === 0 ? <p>No explanation text could be extracted for this item.</p> : null}
      {sections.map((section, index) => {
        const choiceText = section.choices?.length === 1
          ? question.answerChoices.find((choice) => choice.label === section.choices?.[0])?.text
          : undefined
        return (
          <section className={`explanation-section${section.heading === 'Educational objective' ? ' objective' : ''}`} key={index}>
            <h4>{section.heading}{choiceText ? <span className="explanation-choice-text">{choiceText}</span> : null}</h4>
            {section.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
          </section>
        )
      })}
    </section>
  )
}
