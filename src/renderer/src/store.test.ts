import { beforeEach, describe, expect, it } from 'vitest'
import { useExamStore } from './store'
import type { Question } from '../../shared/types'

function sampleQuestion(n: number, extras: Partial<Question> = {}): Question {
  return {
    id: `q${n}`,
    questionNumber: n,
    sourceItemNumber: n,
    sourceQuestionPdf: 'Q.pdf',
    sourceAnswerPdf: 'A.pdf',
    sourceQuestionPage: n,
    sourceAnswerPages: [n],
    questionStem: `Stem ${n}`,
    questionImages: [],
    answerChoices: [
      { label: 'A', text: 'One' },
      { label: 'B', text: 'Two' },
      { label: 'C', text: 'Three' }
    ],
    correctAnswer: 'B',
    explanation: 'Because B.',
    explanationImages: [],
    userAnswer: null,
    flagged: false,
    highlights: [],
    strikethroughChoices: [],
    notes: '',
    reviewStatus: 'unanswered',
    parseWarnings: [],
    ...extras
  }
}

describe('exam store interactions', () => {
  beforeEach(() => {
    useExamStore.setState({
      ...useExamStore.getState(),
      phase: 'exam',
      examMode: 'test',
      questions: [sampleQuestion(1), sampleQuestion(2), sampleQuestion(3)],
      currentIndex: 0,
      secondsRemaining: 5,
      timerRunning: true
    })
  })

  it('selects, changes, flags, strikes, and keeps notes per question', () => {
    const store = useExamStore.getState()
    store.selectAnswer('A')
    store.toggleFlag()
    store.toggleStrike('C')
    store.setNotes('first note')
    store.next()
    store.selectAnswer('B')
    store.setNotes('second note')
    store.prev()
    const first = useExamStore.getState().questions[0]
    const second = useExamStore.getState().questions[1]
    expect(first.userAnswer).toBe('A')
    expect(first.flagged).toBe(true)
    expect(first.strikethroughChoices).toContain('C')
    expect(first.notes).toBe('first note')
    expect(second.userAnswer).toBe('B')
    expect(second.notes).toBe('second note')
    store.selectAnswer('C')
    expect(useExamStore.getState().questions[0].userAnswer).toBe('C')
  })

  it('ends the exam when the timer reaches zero', () => {
    useExamStore.setState({ secondsRemaining: 1, timerRunning: true, phase: 'exam' })
    useExamStore.getState().tick()
    expect(useExamStore.getState().phase).toBe('review')
    expect(useExamStore.getState().secondsRemaining).toBe(0)
  })

  it('starts an untimed tutor session and locks each checked choice', () => {
    const actions = useExamStore.getState()
    actions.setExamMode('tutor')
    actions.startExam()
    expect(useExamStore.getState().timerRunning).toBe(false)
    actions.selectAnswer('B')
    expect(useExamStore.getState().questions[0].tutorChecked).toBeUndefined()
    actions.checkTutorAnswer()
    actions.selectAnswer('A')
    expect(useExamStore.getState().questions[0]).toMatchObject({ tutorChecked: true, userAnswer: 'B', reviewStatus: 'correct' })
  })

  it('keeps answers hidden while the timed test is in progress', () => {
    const actions = useExamStore.getState()
    actions.startExam()
    actions.selectAnswer('B')
    actions.checkTutorAnswer()
    expect(useExamStore.getState().timerRunning).toBe(true)
    expect(useExamStore.getState().questions[0]).toMatchObject({ userAnswer: 'B', reviewStatus: 'unanswered' })
    expect(useExamStore.getState().questions[0].tutorChecked).toBeUndefined()
  })

  it('pauses the timer without ending the exam', () => {
    useExamStore.getState().pauseTimer()
    expect(useExamStore.getState().timerPaused).toBe(true)
    expect(useExamStore.getState().timerRunning).toBe(false)
    expect(useExamStore.getState().phase).toBe('exam')
    const remaining = useExamStore.getState().secondsRemaining
    useExamStore.getState().tick()
    expect(useExamStore.getState().secondsRemaining).toBe(remaining)
    useExamStore.getState().resumeTimer()
    expect(useExamStore.getState().timerPaused).toBe(false)
    expect(useExamStore.getState().timerRunning).toBe(true)
  })

  it('keeps test-taking mode from Review Questions until End Exam is confirmed', () => {
    useExamStore.getState().openExamReview()
    expect(useExamStore.getState().phase).toBe('examReview')
    useExamStore.getState().requestEndExam()
    expect(useExamStore.getState().phase).toBe('endConfirm')
    useExamStore.getState().selectAnswer('B')
    expect(useExamStore.getState().questions[0].userAnswer).toBe(null)
    useExamStore.getState().confirmEndExam()
    expect(useExamStore.getState().phase).toBe('review')
  })

  it('stores a lab-values PDF the user picks', async () => {
    const lab = { id: 'lab1', name: 'public-labs.pdf', path: '/tmp/public-labs.pdf', size: 24 }
    ;(globalThis as unknown as { window: { practiceExam: { openPdfs: () => Promise<typeof lab[]>; saveSession: () => Promise<boolean> } } }).window =
      {
        practiceExam: {
          openPdfs: async () => [lab],
          saveSession: async () => true
        }
      }
    useExamStore.setState({ labSheet: null })
    const ok = await useExamStore.getState().chooseLabSheet()
    expect(ok).toBe(true)
    expect(useExamStore.getState().labSheet).toEqual(lab)
  })

  it('scores review coloring from the stored key', () => {
    useExamStore.getState().selectAnswer('B')
    useExamStore.getState().confirmEndExam()
    expect(useExamStore.getState().questions[0].reviewStatus).toBe('correct')
    useExamStore.setState({
      phase: 'exam',
      questions: [sampleQuestion(1, { userAnswer: 'A' })],
      currentIndex: 0
    })
    useExamStore.getState().confirmEndExam()
    expect(useExamStore.getState().questions[0].reviewStatus).toBe('incorrect')
  })
})
