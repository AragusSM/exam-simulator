import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { FileMeta, SavedExamSnapshot, SavedExamSummary } from '../shared/types'

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

async function writeJson(path: string, data: unknown): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(data), 'utf8')
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
}

export class SavedExams {
  constructor(private readonly root: string, private readonly uploads: string, private readonly defaultLab: string | null) {}

  async list(): Promise<SavedExamSummary[]> {
    await mkdir(this.root, { recursive: true })
    const entries = await readdir(this.root, { withFileTypes: true })
    const summaries = await Promise.all(entries.filter((entry) => entry.isDirectory() && ID.test(entry.name)).map(async (entry) => {
      try {
        return JSON.parse(await readFile(join(this.root, entry.name, 'summary.json'), 'utf8')) as SavedExamSummary
      } catch {
        return null
      }
    }))
    return summaries.filter((summary): summary is SavedExamSummary => Boolean(summary))
      .sort((left, right) => right.savedAt.localeCompare(left.savedAt))
  }

  async open(id: string): Promise<SavedExamSnapshot> {
    if (!ID.test(id)) throw new Error('Invalid saved exam ID.')
    const snapshot = JSON.parse(await readFile(join(this.root, id, 'exam.json'), 'utf8')) as SavedExamSnapshot
    if (!Array.isArray(snapshot.questions) || snapshot.questions.length === 0) throw new Error('The saved exam is incomplete.')
    return snapshot
  }

  async save(snapshot: SavedExamSnapshot, previousId?: string): Promise<SavedExamSummary> {
    if (!Array.isArray(snapshot.questions) || snapshot.questions.length === 0) throw new Error('There is no exam to save.')
    if (previousId) await this.open(previousId)
    const id = previousId || randomUUID()
    const directory = join(this.root, id)
    const attachments = join(directory, 'pdfs')
    await mkdir(attachments, { recursive: true })
    const copied = new Map<string, string>()
    const keepFile = async (file: FileMeta): Promise<FileMeta> => {
      const source = resolve(file.path)
      const parent = dirname(source)
      if (parent === attachments) return { ...file, path: source }
      if (parent !== this.uploads && source !== this.defaultLab) {
        throw new Error('A PDF is outside this exam’s file storage.')
      }
      let destination = copied.get(source)
      if (!destination) {
        destination = join(attachments, `${randomUUID()}.pdf`)
        await copyFile(source, destination)
        copied.set(source, destination)
      }
      return { ...file, path: destination }
    }

    try {
      const sets = []
      for (const set of snapshot.sets) {
        sets.push({ ...set, questionPdf: await keepFile(set.questionPdf), answerPdf: set.answerPdf ? await keepFile(set.answerPdf) : null })
      }
      const labSheet = snapshot.labSheet ? await keepFile(snapshot.labSheet) : null
      const questions = snapshot.questions.map((question) => ({
        ...question,
        sourceQuestionPdfPath: question.sourceQuestionPdfPath
          ? (copied.get(resolve(question.sourceQuestionPdfPath)) ?? question.sourceQuestionPdfPath)
          : undefined
      }))
      const summary: SavedExamSummary = {
        id,
        title: sets.map((set) => set.label).join(', ') || 'Practice exam',
        savedAt: new Date().toISOString(),
        mode: snapshot.mode,
        questionCount: questions.length
      }
      await writeJson(join(directory, 'exam.json'), { ...snapshot, sets, questions, labSheet })
      await writeJson(join(directory, 'summary.json'), summary)
      return summary
    } catch (error) {
      if (!previousId) await rm(directory, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }
}
