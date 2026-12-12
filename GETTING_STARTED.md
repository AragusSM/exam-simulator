# Getting started with Exam Simulator

Have two files ready for your first practice exam. You’ll need a question PDF and the matching answer or explanation PDF.

## 1. Download the installer

Sign in to GitHub and choose the Exam Simulator 1.2.3 download for your computer. If someone already sent you the `.exe` or `.dmg` file, go to the [Windows](#windows) or [Mac](#mac) installation steps below. [GitHub’s download instructions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)

| Your computer | Download | File inside the ZIP |
| --- | --- | --- |
| Windows PC (x64) | [Windows installer](https://github.com/AragusSM/exam-simulator/actions/runs/49034063176/artifacts/16642710056) | `Exam Simulator Setup.exe` |
| Mac with an Apple chip | [Apple Silicon installer](https://github.com/AragusSM/exam-simulator/actions/runs/49034063176/artifacts/16642366639) | `Exam Simulator-1.2.3-arm64.dmg` |
| Mac with an Intel processor | [Intel Mac installer](https://github.com/AragusSM/exam-simulator/actions/runs/49034063176/artifacts/16641882681) | `Exam Simulator-1.2.3-x64.dmg` |

To check your Mac, choose **Apple menu → About This Mac**. Use the Apple Silicon download if you see **Chip** with an Apple name such as **Apple M1**. Use the Intel download if you see **Processor** with **Intel**. [Apple’s guide to identifying your Mac](https://support.apple.com/en-us/116943)

If a download has expired, open the latest successful run and look for **Artifacts** near the bottom of the page. If those files have expired too, ask the person who shared the app for a fresh installer. [Exam Simulator build history](https://github.com/AragusSM/exam-simulator/actions/workflows/package.yml)

## 2. Install and open the app

### Windows

1. If you downloaded a ZIP, find it in **Downloads**. Right-click it in File Explorer, choose **Extract All**, and open the extracted folder. [Microsoft’s guide to ZIP files](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files)
2. Double-click **Exam Simulator Setup.exe** and follow the setup prompts.
3. Open the **Start** menu, type **Exam Simulator**, and click the app.

If Windows shows **Windows protected your PC**, confirm the installer came from a source you trust. Choose **More info → Run anyway** if Windows offers that option and you want to continue. [Microsoft’s guide to SmartScreen prompts](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app#step-6-handle-smartscreen-for-new-apps)

### Mac

1. If you downloaded a ZIP, find it in **Downloads** in Finder and double-click it to extract the `.dmg` file.
2. Double-click the `.dmg`, then drag **Exam Simulator** into **Applications**.
3. Open **Applications** in Finder and double-click **Exam Simulator**.

If macOS says it can’t verify the developer, first confirm you trust the downloaded copy. After trying to open it once, go to **Apple menu → System Settings → Privacy & Security**, scroll to **Security**, and choose **Open Anyway** if offered. Follow the prompt to confirm. [Apple’s guide to opening apps safely](https://support.apple.com/en-us/102445)

## 3. Take your first exam

1. Click **Add Question PDF** and select your question file. Click **Add Answer PDF** and select its matching answer file.
2. Check that both files are shown on the same row, then click **Import PDFs**. Scanned PDFs can take a few minutes to read.
3. On the **Import validation** screen, check how many answer keys were found. If you see **Go to flagged import item**, use it to review any questions the app flagged.
4. Choose **Tutor mode** for untimed practice, then click **Start tutor mode**. Select an answer and click **Check answer** to see the explanation. For a timed exam, choose **Test mode** and click **Start timed test**.
5. When you’re done, click **End Exam** and confirm. On the review screen, choose **Save or Finish → Save exam** to keep your answers, notes, and results. After it says **Exam saved**, choose **Start a new exam** to return to setup. You can reopen your completed exam under **Saved exams**.
