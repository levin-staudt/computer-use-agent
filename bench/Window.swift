import AppKit

// The oracle is a distinct process. It acknowledges only the button's actual callback.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let window = NSWindow(contentRect: NSRect(x: 45, y: 120, width: 350, height: 128),
                      styleMask: [.titled, .closable], backing: .buffered, defer: false)
window.title = "Glide · Lokaler Funktionstest"
let label = NSTextField(labelWithString: "Glide testet dieses Fenster.")
label.frame = NSRect(x: 22, y: 77, width: 306, height: 27)
window.contentView?.addSubview(label)
class Handler: NSObject {
    @objc func confirm() {
        label.stringValue = "Bestätigt"
        FileHandle.standardOutput.write(Data("confirmed\n".utf8))
    }
}
let handler = Handler()
let button = NSButton(title: "Test bestätigen", target: handler, action: #selector(Handler.confirm))
button.frame = NSRect(x: 16, y: 25, width: 180, height: 40)
window.contentView?.addSubview(button)
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now()+0.5) {
    FileHandle.standardOutput.write(Data("ready\n".utf8))
}
DispatchQueue.main.asyncAfter(deadline: .now()+25) { app.terminate(nil) }
app.run()
