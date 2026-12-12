$ErrorActionPreference = 'Stop'

function Wait-WinRtOperation {
  param(
    [Parameter(Mandatory = $true)]$Operation,
    [Parameter(Mandatory = $true)][Type]$ResultType
  )

  $task = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
  $task.Wait()
  return $task.Result
}

function Read-ImageWords([string]$ImagePath) {
  $fullPath = [System.IO.Path]::GetFullPath($ImagePath)
  $fileOperation = [Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPath)
  $file = Wait-WinRtOperation $fileOperation ([Windows.Storage.StorageFile])
  $streamOperation = $file.OpenAsync([Windows.Storage.FileAccessMode]::Read)
  $stream = Wait-WinRtOperation $streamOperation ([Windows.Storage.Streams.IRandomAccessStream])

  try {
    $decoderOperation = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)
    $decoder = Wait-WinRtOperation $decoderOperation ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmapOperation = $decoder.GetSoftwareBitmapAsync()
    $bitmap = Wait-WinRtOperation $bitmapOperation ([Windows.Graphics.Imaging.SoftwareBitmap])

    try {
      $ocrOperation = $engine.RecognizeAsync($bitmap)
      $result = Wait-WinRtOperation $ocrOperation ([Windows.Media.Ocr.OcrResult])
      foreach ($line in $result.Lines) {
        foreach ($word in $line.Words) {
          $bounds = $word.BoundingRect
          @{
            text = $word.Text
            x = $bounds.X
            y = $bounds.Y
            width = $bounds.Width
            height = $bounds.Height
          }
        }
      }
    }
    finally {
      if ($null -ne $bitmap) { $bitmap.Dispose() }
    }
  }
  finally {
    if ($null -ne $stream) { $stream.Dispose() }
  }
}

[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  [void][Windows.Storage.FileAccessMode, Windows.Storage, ContentType = WindowsRuntime]
  [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  [void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } |
    Select-Object -First 1
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $engine) {
    throw 'Windows OCR has no installed language matching the current Windows language profile.'
  }
} catch {
  [Console]::Error.WriteLine("Windows OCR failed: $($_.Exception.GetBaseException().Message)")
  exit 1
}

while ($null -ne ($imagePath = [Console]::ReadLine())) {
  try {
    $reply = @{ words = @(Read-ImageWords $imagePath) }
  } catch {
    $reply = @{ error = "Windows OCR failed: $($_.Exception.GetBaseException().Message)" }
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $reply -Compress))
}
