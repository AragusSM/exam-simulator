import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { reconstructOcrText } from './windowsOcrLayout'
import type { OcrResult, OcrWord } from '../shared/ocr'

interface Request {
  resolve: (result: OcrResult) => void
  reject: (error: Error) => void
  timeout: ReturnType<typeof setTimeout>
}

export class WindowsOcrWorker {
  private child?: ChildProcessWithoutNullStreams
  private pending?: Request
  private queue = Promise.resolve()
  private stopped = false
  queued = 0

  constructor(private readonly helper: string) {}

  recognize(imagePath: string): Promise<OcrResult> {
    this.queued++
    const result = this.queue.then(() => this.request(imagePath)).finally(() => { this.queued-- })
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  stop(): void {
    this.stopped = true
    const child = this.child
    if (child) this.fail(child, new Error('Windows OCR stopped.'))
  }

  private request(imagePath: string): Promise<OcrResult> {
    if (this.stopped) return Promise.reject(new Error('Windows OCR stopped.'))
    const child = this.child ?? this.start()
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => this.fail(child, new Error('Windows OCR timed out reading a page.')), 60000)
      this.pending = { resolve, reject, timeout }
      child.stdin.write(`${imagePath}\n`, 'utf8', (error) => {
        if (error) this.fail(child, error)
      })
    })
  }

  private start(): ChildProcessWithoutNullStreams {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.helper
    ], { windowsHide: true })
    this.child = child
    let stderr = ''
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2000) })
    child.on('error', (error) => this.fail(child, error))
    child.stdin.on('error', (error) => this.fail(child, error))
    child.on('close', (code) => this.fail(child, new Error(stderr.trim() || `Windows OCR exited (${code}).`)))
    createInterface({ input: child.stdout }).on('line', (line) => {
      const request = this.pending
      if (this.child !== child || !request) return
      this.pending = undefined
      clearTimeout(request.timeout)
      try {
        const reply: { words?: OcrWord[]; error?: string } = JSON.parse(line)
        if (reply.error) throw new Error(reply.error)
        if (!Array.isArray(reply.words)) throw new Error('Windows OCR returned an invalid response.')
        request.resolve({ text: reconstructOcrText(reply.words), words: reply.words })
      } catch (error) {
        request.reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
    return child
  }

  private fail(child: ChildProcessWithoutNullStreams, error: Error): void {
    if (this.child !== child) return
    this.child = undefined
    const request = this.pending
    this.pending = undefined
    if (request) {
      clearTimeout(request.timeout)
      request.reject(error)
    }
    child.kill()
  }
}
