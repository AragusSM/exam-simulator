import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename, join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { copyFile, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import ExcelJS from 'exceljs'
import type { ExcelSource } from '../shared/excelRows'
import { buildExcelRows } from '../shared/excelRows'
import { WindowsOcrWorker } from './windowsOcrWorker'
import { SavedExams } from './savedExams'
import type { FileMeta, SavedExamSnapshot } from '../shared/types'
import type { OcrResult } from '../shared/ocr'

const windowsOcr: WindowsOcrWorker[] = []
const execFileAsync = promisify(execFile)
app.on('before-quit', () => windowsOcr.forEach((worker) => worker.stop()))

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    title: 'Exam Simulator',
    backgroundColor: '#f4f6f8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

function uploadsDir(): string {
  const dir = join(app.getPath('userData'), 'uploads')
  mkdirSync(dir, { recursive: true })
  return dir
}

function sessionPath(): string {
  return join(app.getPath('userData'), 'session.json')
}

function resourcePath(name: string): string | null {
  const packaged = join(process.resourcesPath, name)
  const dev = join(app.getAppPath(), 'resources', name)
  if (existsSync(packaged)) return packaged
  if (existsSync(dev)) return dev
  return null
}

function registerIpc(): void {
  const savedExams = new SavedExams(join(app.getPath('userData'), 'saved-exams'), join(app.getPath('userData'), 'uploads'), resourcePath('lab-reference.pdf'))
  ipcMain.handle('saved-exams:list', () => savedExams.list())
  ipcMain.handle('saved-exams:open', (_event, id: string) => savedExams.open(id))
  ipcMain.handle('saved-exams:save', (_event, snapshot: SavedExamSnapshot, previousId?: string) => savedExams.save(snapshot, previousId))

  ipcMain.handle('dialog:openPdfs', async (_event, kind: 'question' | 'answer' | 'lab') => {
    const result = await dialog.showOpenDialog({
      title:
        kind === 'lab'
          ? 'Select laboratory reference PDF'
          : kind === 'answer'
            ? 'Select answer/explanation PDFs'
            : 'Select question PDFs',
      properties: kind === 'lab' ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (result.canceled) return []
    return copyIncoming(result.filePaths)
  })

  ipcMain.handle('dialog:replacePdf', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Replace PDF',
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const copied = await copyIncoming(result.filePaths)
    return copied[0] ?? null
  })

  ipcMain.handle('lab:default', async () => {
    const path = resourcePath('lab-reference.pdf')
    if (!path) return null
    const data = readFileSync(path)
    return {
      id: 'bundled-lab',
      name: 'Laboratory Reference Values.pdf',
      path,
      size: data.length
    }
  })

  ipcMain.handle('fs:readFile', async (_event, filePath: string) => {
    return new Uint8Array(await readFile(filePath))
  })

  ipcMain.handle('ocr:image', async (_event, png: Uint8Array, includeLayout: boolean): Promise<OcrResult> => {
    const isWindows = process.platform === 'win32'
    const helper = resourcePath(isWindows ? 'ocr-helper.ps1' : 'ocr-helper')
    if (!helper) {
      throw new Error(`The ${isWindows ? 'Windows' : 'macOS'} OCR helper is not available.`)
    }
    const temp = join(tmpdir(), `practice-exam-ocr-${randomUUID()}.png`)
    try {
      await writeFile(temp, png)
      if (isWindows) {
        if (!windowsOcr.length || (windowsOcr.length < 2 && windowsOcr[0].queued > 0)) {
          windowsOcr.push(new WindowsOcrWorker(helper))
        }
        const worker = windowsOcr.reduce((best, candidate) => candidate.queued < best.queued ? candidate : best)
        const result = await worker.recognize(temp)
        return includeLayout ? result : { text: result.text }
      }
      const args = includeLayout ? [temp, '--layout'] : [temp]
      const { stdout } = await execFileAsync(helper, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 })
      return includeLayout ? JSON.parse(stdout) as OcrResult : { text: stdout }
    } finally {
      await rm(temp, { force: true }).catch(() => undefined)
    }
  })

  ipcMain.handle('session:save', async (_event, json: string) => {
    writeFileSync(sessionPath(), json, 'utf8')
    return true
  })

  ipcMain.handle('session:load', async () => {
    if (!existsSync(sessionPath())) return null
    return readFileSync(sessionPath(), 'utf8')
  })

  ipcMain.handle('session:clear', async () => {
    try {
      rmSync(sessionPath(), { force: true })
      rmSync(uploadsDir(), { recursive: true, force: true })
      mkdirSync(uploadsDir(), { recursive: true })
    } catch {
      /* ignore */
    }
    return true
  })

  ipcMain.handle('excel:build', async (_event, rows: ExcelSource[]) => {
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'Exam Simulator'
    const sheet = workbook.addWorksheet('Noted Questions')
    sheet.columns = [
      { header: 'Question Number', key: 'n', width: 18 },
      { header: 'Notes', key: 'notes', width: 40 },
      { header: 'Question Stem', key: 'stem', width: 60 },
      { header: 'Answer Choices', key: 'choices', width: 40 }
    ]
    const data = buildExcelRows(rows)
    for (const row of data) {
      sheet.addRow(row)
    }
    sheet.eachRow((row) => {
      row.alignment = { wrapText: true, vertical: 'top' }
    })
    const buffer = await workbook.xlsx.writeBuffer()
    return Array.from(new Uint8Array(buffer as ArrayBuffer))
  })

  ipcMain.handle('excel:save', async (_event, bytes: number[]) => {
    const result = await dialog.showSaveDialog({
      title: 'Save Excel file',
      defaultPath: 'exam-simulator-notes.xlsx',
      filters: [{ name: 'Excel', extensions: ['xlsx'] }]
    })
    if (result.canceled || !result.filePath) return false
    writeFileSync(result.filePath, Buffer.from(bytes))
    return true
  })

  ipcMain.handle('shell:openPath', async (_event, target: string) => {
    return shell.openPath(target)
  })
}

async function copyIncoming(paths: string[]): Promise<FileMeta[]> {
  const dir = uploadsDir()
  const files = []
  for (const source of paths) {
    const id = randomUUID()
    const name = basename(source) || 'file.pdf'
    const dest = join(dir, `${id}-${name}`)
    await copyFile(source, dest)
    files.push({ id, name, path: dest, size: (await stat(dest)).size })
  }
  return files
}
