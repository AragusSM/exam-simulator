import { useEffect, useState } from 'react'
import type { SavedExamSummary } from '../../../shared/types'
import { useExamStore } from '../store'

export function SavedExamsList({ disabled }: { disabled: boolean }) {
  const open = useExamStore((state) => state.loadCompletedExam)
  const [exams, setExams] = useState<SavedExamSummary[]>([])
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    window.practiceExam.listSavedExams().then((list) => {
      if (active) setExams(list)
    }).catch(() => {
      if (active) setError('Could not load saved exams.')
    })
    return () => { active = false }
  }, [])

  const openExam = async (id: string) => {
    setOpening(true)
    setError(null)
    try {
      await open(id)
    } catch {
      setError('Could not open this saved exam.')
      setOpening(false)
    }
  }

  if (!exams.length && !error) return null
  return (
    <section className="card saved-exams">
      <h2>Saved exams</h2>
      {error ? <p role="alert">{error}</p> : null}
      <ul>
        {exams.map((exam) => (
          <li key={exam.id}>
            <button className="btn" disabled={disabled || opening} onClick={() => void openExam(exam.id)}>Open {exam.title}</button>
            <span>{exam.questionCount} items · {exam.mode === 'tutor' ? 'Tutor' : 'Test'} · {new Date(exam.savedAt).toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
