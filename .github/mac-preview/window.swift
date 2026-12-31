// Linked only to a disposable smoke-test copy after the DMG is finalized.
// The only permitted capture target is the test app's own dashboard.
import AppKit
import ScreenCaptureKit

private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["QUOTA_PROOF_DIR"]!)
private func write(_ bitmap: NSBitmapImageRep, _ name: String) {
    do {
        guard let png = bitmap.representation(using: .png, properties: [:]) else { return }
        try png.write(to: out.appendingPathComponent(name + ".png"), options: .atomic)
    } catch { print("PNG output error: \(error)") }
}

@_cdecl("quota_window_proof")
public func windowProof(_ expanded: Int32) {
    dispatchPrecondition(condition: .onQueue(.main))
    let mode = expanded == 1 ? "expanded" : "compact"
    guard let w = NSApp.windows.first(where: {
        $0.isVisible && $0.title == "Codex 额度看板" && $0.frame.width >= 780
    }), let view = w.contentView else { return }
    let number = w.windowNumber
    let overlay = w.titleVisibility == .hidden && w.titlebarAppearsTransparent &&
        w.styleMask.contains(.fullSizeContentView) && w.styleMask.contains(.titled)
    var record = "\(mode) native=\(overlay) active=\(w.isKeyWindow) size=\(view.bounds.size) scale=\(w.backingScaleFactor)\n"
    let kinds: [(String, NSWindow.ButtonType)] = [
        ("close", .closeButton), ("minimize", .miniaturizeButton), ("zoom", .zoomButton)
    ]
    for (label, type) in kinds {
        guard let b = w.standardWindowButton(type) else { continue }
        let r = b.convert(b.bounds, to: view)
        let y = view.isFlipped ? r.minY - view.bounds.minY : view.bounds.maxY - r.maxY
        let visible = b.window === w && !b.isHiddenOrHasHiddenAncestor && b.alphaValue > 0 &&
            !r.isEmpty && r.minX >= 0 && y >= 0 && r.maxX < view.bounds.maxX
        record += "\(mode) \(label) visible=\(visible) enabled=\(b.isEnabled) x=\(r.minX) y=\(y) width=\(r.width) height=\(r.height)\n"
    }
    try? record.write(to: out.appendingPathComponent(mode + ".txt"), atomically: true, encoding: .utf8)
    print(record)
    // Also store the AppKit frame itself in case the runner disallows window capture.
    if let frame = view.superview, let image = frame.bitmapImageRepForCachingDisplay(in: frame.bounds) {
        frame.cacheDisplay(in: frame.bounds, to: image)
        write(image, mode + "-appkit-frame")
    }
    if #available(macOS 15.0, *) {
        let scale = w.backingScaleFactor
        SCShareableContent.getCurrentProcessShareableContent { available, error in
            guard let target = available?.windows.first(where: { Int($0.windowID) == number &&
                $0.owningApplication?.processID == ProcessInfo.processInfo.processIdentifier }) else {
                print("Current-process capture unavailable: \(String(describing: error))")
                return
            }
            let filter = SCContentFilter(desktopIndependentWindow: target)
            let config = SCStreamConfiguration()
            config.width = Int(target.frame.width * scale)
            config.height = Int(target.frame.height * scale)
            config.showsCursor = false
            config.ignoreShadowsSingleWindow = true
            SCScreenshotManager.captureImage(contentFilter: filter, configuration: config) { image, error in
                if let image = image { write(NSBitmapImageRep(cgImage: image), mode) }
                else { print("Window capture unavailable: \(String(describing: error))") }
            }
        }
    }
}
