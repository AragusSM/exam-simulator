import { useState } from 'react'
import { useExamStore } from '../store'

export function ExportFlow() {
  const phase = useExamStore((s) => s.phase)
  const globalError = useExamStore((s) => s.globalError)
  const questions = useExamStore((s) => s.questions)
  const exportExcel = useExamStore((s) => s.exportExcel)
  const saveExcel = useExamStore((s) => s.saveExcel)
  const saveExam = useExamStore((s) => s.saveCompletedExam)
  const saved = useExamStore((s) => s.savedExamUpToDate)
  const savedExamId = useExamStore((s) => s.savedExamId)
  const confirmReset = useExamStore((s) => s.confirmReset)
  const setPhase = useExamStore((s) => s.setPhase)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const noted = questions.filter((q) => q.notes.trim()).length

  const run = async (operation: () => Promise<unknown>) => {
    setPending(true)
    setError(null)
    try {
      await operation()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The operation failed. Try again.')
    } finally {
      setPending(false)
    }
  }

  if (phase === 'deleteConfirm') {
    return (
      <div className="modal-screen">
        <h1>Discard unsaved exam data?</h1>
        <p className="lede">You can save the current answers, notes, and results before starting a new exam.</p>
        {error ? <p role="alert">{error}</p> : null}
        <div className="btn-row">
          <button className="btn primary" disabled={pending} onClick={() => setPhase('exportPrompt')}>Go back</button>
          <button className="btn danger" disabled={pending} onClick={() => void run(confirmReset)}>Discard unsaved data</button>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-screen">
      <h1>Exam complete</h1>
      <p className="lede" role="status">{saved ? 'Saved to this computer. Reopen it from Saved exams on the setup screen.' : 'Save your answers, notes, and results to review this exam later.'}</p>
      {error || globalError ? <p className="error-banner" role="alert">{error || globalError}</p> : null}
      <div className="btn-row">
        <button className="btn primary" disabled={pending || saved || phase === 'exporting'} onClick={() => void run(saveExam)}>
          {saved ? 'Exam saved' : savedExamId ? 'Save exam changes' : 'Save exam'}
        </button>
        {phase === 'exportReady' ? (
          <button className="btn" disabled={pending} onClick={() => void run(saveExcel)}>Download Excel file</button>
        ) : (
          <button className="btn" disabled={pending || !noted || phase === 'exporting'} onClick={() => void exportExcel()}>
            {phase === 'exporting' ? 'Preparing Excel file…' : `Export notes to Excel (${noted})`}
          </button>
        )}
        <button className="btn" disabled={pending || phase === 'exporting'} onClick={() => setPhase('review')}>Return to review</button>
        <button className="btn" disabled={pending || phase === 'exporting'} onClick={() => saved ? void run(confirmReset) : setPhase('deleteConfirm')}>Start a new exam</button>
      </div>
    </div>
  )
}
