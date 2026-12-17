// 產生禮勤 App 圖示（深灰底、香檳金「禮」字與細框）
// 用法（macOS）：swift tools/make-icons.swift icons
import AppKit

let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icons"
let gold = NSColor(calibratedRed: 0.80, green: 0.68, blue: 0.45, alpha: 1)
let goldDeep = NSColor(calibratedRed: 0.66, green: 0.53, blue: 0.31, alpha: 1)

func render(_ size: Int, maskable: Bool, _ name: String) {
  let s = CGFloat(size)
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
                             samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                             bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let rect = NSRect(x: 0, y: 0, width: s, height: s)
  NSGradient(starting: NSColor(calibratedRed: 0.22, green: 0.215, blue: 0.20, alpha: 1),
             ending: NSColor(calibratedRed: 0.13, green: 0.125, blue: 0.115, alpha: 1))!.draw(in: rect, angle: -90)
  // 右上角柔光
  NSGradient(starting: gold.withAlphaComponent(0.28), ending: gold.withAlphaComponent(0))!
    .draw(fromCenter: NSPoint(x: s * 0.85, y: s * 0.9), radius: 0, toCenter: NSPoint(x: s * 0.85, y: s * 0.9), radius: s * 0.7, options: [])
  // 細框
  let inset = s * (maskable ? 0.2 : 0.1)
  let frame = NSBezierPath(roundedRect: rect.insetBy(dx: inset, dy: inset), xRadius: s * 0.12, yRadius: s * 0.12)
  frame.lineWidth = max(1, s * 0.012)
  gold.withAlphaComponent(0.75).setStroke()
  frame.stroke()
  // 「禮」
  let fs = s * (maskable ? 0.40 : 0.50)
  let font = NSFont(name: "Songti TC Bold", size: fs) ?? NSFont(name: "STSongti-TC-Bold", size: fs) ?? NSFont.boldSystemFont(ofSize: fs)
  let shadow = NSShadow(); shadow.shadowColor = NSColor.black.withAlphaComponent(0.35); shadow.shadowBlurRadius = s * 0.02; shadow.shadowOffset = NSSize(width: 0, height: -s * 0.006)
  let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: gold, .shadow: shadow]
  let str = NSAttributedString(string: "禮", attributes: attrs)
  let line = CTLineCreateWithAttributedString(str)
  let gb = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
  let ctx = NSGraphicsContext.current!.cgContext
  ctx.textPosition = CGPoint(x: (s - gb.width) / 2 - gb.origin.x, y: (s - gb.height) / 2 - gb.origin.y)
  CTLineDraw(line, ctx)
  _ = goldDeep
  NSGraphicsContext.restoreGraphicsState()
  let data = rep.representation(using: .png, properties: [:])!
  try! data.write(to: URL(fileURLWithPath: "\(outDir)/\(name)"))
  print("wrote \(name)")
}

render(180, maskable: false, "apple-touch-icon.png")
render(192, maskable: false, "icon-192.png")
render(512, maskable: false, "icon-512.png")
render(512, maskable: true, "icon-maskable-512.png")
