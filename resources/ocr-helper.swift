import AppKit
import Foundation
import Vision

guard CommandLine.arguments.count >= 2 else {
    fputs("usage: ocr-helper <image-path> [--layout]\n", stderr)
    exit(2)
}

let path = CommandLine.arguments[1]
let url = URL(fileURLWithPath: path)

guard let image = NSImage(contentsOf: url) else {
    fputs("failed to load image\n", stderr)
    exit(1)
}

guard let tiff = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: tiff),
      let cgImage = bitmap.cgImage else {
    fputs("failed to decode image\n", stderr)
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
request.recognitionLanguages = ["en-US"]

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])

do {
    try handler.perform([request])
} catch {
    fputs("ocr failed: \(error)\n", stderr)
    exit(1)
}

struct Word: Encodable {
    let text: String
    let x: Double
    let y: Double
    let width: Double
    let height: Double

    init(text: String, bounds: CGRect, image: CGImage) {
        self.text = text
        x = Double(bounds.minX) * Double(image.width)
        // Vision measures from the bottom, while the PDF canvas measures from the top.
        y = Double(1 - bounds.maxY) * Double(image.height)
        width = Double(bounds.width) * Double(image.width)
        height = Double(bounds.height) * Double(image.height)
    }
}

struct Result: Encodable {
    let text: String
    let words: [Word]
}

let candidates = (request.results ?? []).compactMap { $0.topCandidates(1).first }
let text = candidates.map(\.string).joined(separator: "\n")

if CommandLine.arguments.dropFirst(2).contains("--layout") {
    let words = candidates.flatMap { candidate in
        candidate.string.split(whereSeparator: \.isWhitespace).compactMap { token -> Word? in
            guard let bounds = try? candidate.boundingBox(for: token.startIndex..<token.endIndex) else { return nil }
            return Word(text: String(token), bounds: bounds.boundingBox, image: cgImage)
        }
    }
    let data = try JSONEncoder().encode(Result(text: text, words: words))
    FileHandle.standardOutput.write(data)
} else {
    print(text)
}
