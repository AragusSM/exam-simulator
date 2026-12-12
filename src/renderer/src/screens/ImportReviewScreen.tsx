import { useExamStore } from '../store'
import { QuestionBody } from '../components/QuestionBody'
import { formatClock, totalTestSeconds } from '../../../shared/types'

const isImportWarning = (warning: string) => warning !== 'Question text was aligned to the original page image.'

export function ImportReviewScreen() {
  const sets = useExamStore((s) => s.sets)
  const questions = useExamStore((s) => s.questions)
  const startExam = useExamStore((s) => s.startExam)
  const examMode = useExamStore((s) => s.examMode)
  const setExamMode = useExamStore((s) => s.setExamMode)
  const setPhase = useExamStore((s) => s.setPhase)
  const currentIndex = useExamStore((s) => s.currentIndex)
  const goTo = useExamStore((s) => s.goTo)
  const question = questions[currentIndex]
  const total = questions.length
  const mismatch = sets.some((s) => s.status === 'mismatch' || s.status === 'error')
  const missingAnswers = questions.filter((q) => !q.correctAnswer).length
  const missingExplanations = questions.filter((q) => !q.explanation.trim()).length
  const originalFallbacks = questions.filter((q) => q.usedOriginalImage).length
  const itemWarnings = question?.parseWarnings.filter(isImportWarning) ?? []
  const flaggedItems = questions.flatMap((item, index) => !item.correctAnswer || item.parseWarnings.some(isImportWarning) ? [index] : [])
  const nextFlaggedItem = flaggedItems.find((index) => index > currentIndex) ?? flaggedItems[0]

  return (
    <div className="setup">
      <h1>Import validation</h1>
      <p className="lede">
        Check the choices and import status before you start. Correct answers are revealed in Tutor mode after you
        check a choice, or after you finish in Test mode.
      </p>
      <div className="summary">
        {sets.map((set) => (
          <div className="set-block" key={set.id}>
            <h3>{set.label}</h3>
            <div>✓ Question PDF loaded — {set.questionPdf.name}</div>
            <div>✓ Answer PDF loaded — {set.answerPdf?.name}</div>
            <div>
              {set.questionCount > 0 ? '✓' : '✕'} {set.questionCount} questions detected
            </div>
            <div>
              {set.answerCount > 0 ? '✓' : '✕'} {set.answerCount} answer items matched
            </div>
            {set.warnings.length > 0 ? (
              <ul className="warn-list">
                {set.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
            {set.error ? <div className="error-banner">{set.error}</div> : null}
          </div>
        ))}
      </div>
      <p>
        <strong>Total Questions:</strong> {total}
        <br />
        <strong>Answer keys found:</strong> {total - missingAnswers} of {total}
        <br />
        <strong>Explanations found:</strong> {total - missingExplanations} of {total}
      </p>
      {missingAnswers > 0 ? (
        <div className="error-banner">
          {missingAnswers} item(s) could not be fully keyed from the explanation PDF. You can still take the test.
        </div>
      ) : null}
      {originalFallbacks > 0 ? (
        <p className="original-fallback-note">
          {originalFallbacks} item(s) will show the original PDF page because formatted text could not be generated
          reliably.
        </p>
      ) : null}
      {mismatch ? (
        <div className="error-banner">
          One or more sets have mismatched question/answer counts. The pairing was not assumed to be correct.
        </div>
      ) : null}
      {nextFlaggedItem !== undefined ? (
        <div className="btn-row">
          <span>{flaggedItems.length} item(s) to verify</span>
          <button className="btn" onClick={() => goTo(nextFlaggedItem)}>Go to flagged import item</button>
        </div>
      ) : null}

      {question ? (
        <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>
            Preview item {question.questionNumber} of {total}
          </h3>
          <p className="lede">{question.correctAnswer ? 'Answer key found' : 'Answer key missing'} · {question.explanation ? 'Explanation found' : 'Explanation missing'}</p>
          <QuestionBody question={question} mode="preview" />
          {itemWarnings.length > 0 ? (
            <ul className="warn-list">
              {itemWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <div className="btn-row">
            <button className="btn" onClick={() => goTo(currentIndex - 1)}>
              Previous extracted item
            </button>
            <button className="btn" onClick={() => goTo(currentIndex + 1)}>
              Next extracted item
            </button>
          </div>
        </div>
      ) : null}

      <fieldset className="exam-mode">
        <legend>Exam mode</legend>
        <label><input type="radio" name="exam-mode" checked={examMode === 'test'} onChange={() => setExamMode('test')} />Test mode · {formatClock(totalTestSeconds(total))}</label>
        <label><input type="radio" name="exam-mode" checked={examMode === 'tutor'} onChange={() => setExamMode('tutor')} />Tutor mode · untimed</label>
      </fieldset>
      <div className="btn-row">
        <button className="btn primary" disabled={total === 0 || sets.some((set) => set.status === 'error')} onClick={startExam}>
          {examMode === 'test' ? 'Start timed test' : 'Start tutor mode'}
        </button>
        <button className="btn" onClick={() => setPhase('setup')}>
          Back to setup
        </button>
      </div>
    </div>
  )
}
