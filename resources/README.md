# resources/

- `ocr-helper.swift` — source for the macOS OCR helper. `npm run build:ocr` compiles it to `ocr-helper` (that binary is gitignored).
- `ocr-helper.ps1` — Windows OCR helper. It uses the OCR engine included with Windows 10/11 and is bundled automatically.
- `lab-reference.pdf` — **optional, not in git.** Find a publicly available laboratory reference-ranges PDF, then either choose it in the app (**Choose lab values PDF**) or copy it here with this exact filename before `npm run pack`.
