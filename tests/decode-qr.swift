// 測試用：用 macOS 內建 CoreImage 解碼 QR Code PNG，確認產生的 QR 可被掃描
// 用法：swift tests/decode-qr.swift 檔案.png
import Foundation
import CoreImage

let path = CommandLine.arguments[1]
guard let img = CIImage(contentsOf: URL(fileURLWithPath: path)) else { print("ERROR: cannot load"); exit(1) }
let det = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
let feats = det.features(in: img).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
print(feats.first ?? "NO_QR_FOUND")
