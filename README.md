# Exam Simulator

A local Windows and macOS practice-test app. Add your question PDFs and matching answer PDFs, then take a timed test or practice in Tutor mode. OCR, review, notes, and saved exams stay on your computer.

This project is **not affiliated with, endorsed by, or a reproduction of** the NBME, USMLE, or any other exam board. 

---

## Install and get started

The [beginner’s guide](GETTING_STARTED.md) walks you through downloading the installer, opening Exam Simulator on Windows or Mac, and taking your first practice exam.

## Build an installer

Use Node.js 24 on the platform you want to package. Run `npm ci`, `npm run typecheck`, and `npm test` from the project folder before building.

| Target | Build command | Installer |
| --- | --- | --- |
| Windows x64 | `npm run dist:win` on Windows | `release/Exam Simulator Setup.exe` |
| macOS Apple Silicon or Intel | `npm run dist` on a Mac with Xcode Command Line Tools | `release/Exam Simulator-<version>-<arch>.dmg` |

The macOS build uses the architecture of your Node.js installation. Run it with native Node.js on the Mac you want to target. `xcode-select --install` installs the tools needed to compile the bundled Apple Vision OCR helper. The Windows package bundles a helper for the built-in Windows OCR engine. The Windows installer is unsigned. The macOS package is ad-hoc signed for local use.

To build on GitHub, add this source to a repository with Actions enabled and run **Package Exam Simulator** from the **Actions** tab. The workflow collects the Windows installer and the two Mac disk images as downloadable artifacts.

### Develop without packing

Run `npm run dev`. On macOS, run `npm run build:ocr` first.

---

## Laboratory values PDF (optional)

A lab sheet is **not** required and is **not** in this repo. Find a **publicly available** laboratory reference-ranges PDF (for example from a university, hospital, or other openly published source you are allowed to use).

### In the app (easiest)

1. Open Exam Simulator.
2. On setup, under **Laboratory values PDF (optional)**, click **Choose lab values PDF**.
3. Pick the public lab-values PDF you downloaded.
4. During the test, **Lab Values** opens that PDF. If you skipped setup, click **Lab Values** (or press **L**) and choose the file then. **Remove lab PDF** clears it.

If you skip this, the test still runs.

### Before you pack (optional, bundled into the .app)

If you want Lab Values available without picking a file each time:

```bash
cp /path/to/your-public-lab-values.pdf resources/lab-reference.pdf
npm run pack
```

Use only a sheet you have the right to use. Do not commit that file to GitHub.

---

## Using the app

1. Optionally add a lab-values PDF (see above).
2. **Add Question PDF** — one or more question booklets.
3. **Add Answer PDF** — matching explanation files. Names like `3 Q.pdf` and `3A.pdf` pair automatically when possible.
4. Fix bad pairs with **Replace question**, **Replace answer**, or **Unmatch**.
5. Import once every question file has an answer file.
6. Check the import preview and choose **Test mode** for a timed block or **Tutor mode** for untimed practice with explanations after you check each answer.

During the test:

| Control | What it does |
| --- | --- |
| Timer | 1.5 minutes per extracted question |
| Mark | Flag the item |
| Lab Values | Opens your lab PDF, or asks you to choose one |
| Notes | Per-question notes, included when you save the exam |
| Highlight | Drag across the stem |
| Strike | Right-click (Control-click) a choice |
| Review Questions | Jump around the block (clock still runs) |

Keyboard: Left/Right = previous/next, **F** = flag, **L** = lab sheet, **Ctrl+F** (Windows) or **⌘F** (macOS) = search in the lab sheet (not while typing in Notes).

After **End Exam**, review keyed answers and explanations. Use **Save or Finish → Save exam** to keep your results, notes, and PDFs on this computer. Reopen it from **Saved exams** on the setup screen. Use **Export notes to Excel** to create an `.xlsx` for questions with notes.

**You are responsible for the PDFs you load.** Only use materials you have the right to use.

---

## Project layout

```text
src/parser/          PDF text → questions, choices, keys
src/renderer/        Exam UI (Electron + React)
src/main/            File access, OCR helper, session
resources/           macOS and Windows OCR helpers, optional lab PDF
scripts/             Local parser QC helpers (optional)
```

---

## Troubleshooting

| Problem | What to try |
| --- | --- |
| The macOS build fails on OCR | Run `xcode-select --install`, then retry the build. |
| PDF import takes a while | Scanned pages need OCR. The import screen shows progress. |
| Formatted stem looks wrong | Use **Show image of original question**, or re-import after a rebuild. |

---

## License

MIT — see [LICENSE](LICENSE). This license covers **the software**, not any exam or lab PDFs users add on their own computers.
