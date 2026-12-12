export interface OcrWord {
  text: string
  x: number
  y: number
  width: number
  height: number
}

export interface OcrResult {
  text: string
  words?: OcrWord[]
}
