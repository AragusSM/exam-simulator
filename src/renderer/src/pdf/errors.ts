export function userFacingPdfError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (message.length > 180 || /htmlForXfa|setupDoc|WorkerMessageHandler|pdfjsWorker|PasswordException|jsxRuntime|@__PURE__|children:\s*\[/.test(message)) {
    return 'Could not open a PDF in this app. Quit and reopen Exam Simulator, then try the PDFs again.'
  }
  return message
}
