import { contextBridge, ipcRenderer } from 'electron'
import type { FileMeta, SavedExamSnapshot, SavedExamSummary } from '../shared/types'
import type { ExcelSource } from '../shared/excelRows'
import type { OcrResult } from '../shared/ocr'

const api = {
  openPdfs: (kind: 'question' | 'answer' | 'lab') =>
    ipcRenderer.invoke('dialog:openPdfs', kind) as Promise<FileMeta[]>,
  replacePdf: () => ipcRenderer.invoke('dialog:replacePdf') as Promise<FileMeta | null>,
  getDefaultLab: () => ipcRenderer.invoke('lab:default') as Promise<FileMeta | null>,
  readFile: (filePath: string) => ipcRenderer.invoke('fs:readFile', filePath) as Promise<Uint8Array>,
  ocrImage: (image: Uint8Array, includeLayout = false) => ipcRenderer.invoke('ocr:image', image, includeLayout) as Promise<OcrResult>,
  saveSession: (json: string) => ipcRenderer.invoke('session:save', json) as Promise<boolean>,
  loadSession: () => ipcRenderer.invoke('session:load') as Promise<string | null>,
  clearSession: () => ipcRenderer.invoke('session:clear') as Promise<boolean>,
  listSavedExams: () => ipcRenderer.invoke('saved-exams:list') as Promise<SavedExamSummary[]>,
  openSavedExam: (id: string) => ipcRenderer.invoke('saved-exams:open', id) as Promise<SavedExamSnapshot>,
  saveExam: (snapshot: SavedExamSnapshot, previousId?: string) =>
    ipcRenderer.invoke('saved-exams:save', snapshot, previousId) as Promise<SavedExamSummary>,
  buildExcel: (rows: ExcelSource[]) => ipcRenderer.invoke('excel:build', rows) as Promise<number[]>,
  saveExcel: (bytes: number[]) => ipcRenderer.invoke('excel:save', bytes) as Promise<boolean>
}

export type PracticeExamApi = typeof api

contextBridge.exposeInMainWorld('practiceExam', api)
