import AppKit

/// Both the menu-bar app and the offline package check use the bundled runtime.
enum Command {
    case server, check, setup

    static let runtime = Bundle.main.bundleURL.appending(path: "Contents/Resources/runtime")
    static let setupScript = "scripts/cloth-bake/setup.sh"

    func process() -> Process {
        let task = Process()
        task.currentDirectoryURL = Self.runtime
        if self == .setup {
            task.executableURL = URL(filePath: "/bin/sh")
            task.arguments = [Self.setupScript]
        } else {
            task.executableURL = Self.runtime.appending(path: "bin/node")
            task.arguments = (self == .check ? ["--check"] : []) + ["companion/main.mjs"]
        }
        var env = ProcessInfo.processInfo.environment
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        // Finder does not initialize the user's shell or include Homebrew and uv.
        env["PATH"] = "\(Self.runtime.path)/bin:\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        env["NODE_OPTIONS"] = nil
        env["NODE_PATH"] = nil
        // The runtime is inside a signed, possibly read-only app bundle.
        env["PYTHONDONTWRITEBYTECODE"] = "1"
        env["PWD"] = Self.runtime.path
        task.environment = env
        task.standardInput = FileHandle.nullDevice
        return task
    }
}

@MainActor
final class Companion: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let status = NSMenuItem()
    private let toggle = NSMenuItem(title: "启动", action: #selector(toggleServer), keyEquivalent: "")
    private let install = NSMenuItem(title: "设置布料烘焙…", action: #selector(setUpCloth), keyEquivalent: "")
    // Same data root as services/humanoit-home.mjs. Keep an existing older log folder in use.
    private let logURL: URL = {
        let env = ProcessInfo.processInfo.environment
        let home = FileManager.default.homeDirectoryForCurrentUser
        // Companion rejects a relative root. Its message then lands in the default log.
        if let root = env["HUMANOIT_HOME"], root.hasPrefix("/") {
            return URL(fileURLWithPath: root).appending(path: "Logs/Companion.log")
        }
        let current = home.appending(path: "Humanoit/Logs"), legacy = home.appending(path: "Library/Logs/Humanoit")
        let fm = FileManager.default
        let folder = !fm.fileExists(atPath: current.path) && fm.fileExists(atPath: legacy.path) ? legacy : current
        return folder.appending(path: "Companion.log")
    }()
    private var children: [Command: Process] = [:]
    private var stopping = false
    private var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        menu.autoenablesItems = false
        status.isEnabled = false
        menu.addItem(status)
        menu.addItem(.separator())
        toggle.target = self
        menu.addItem(toggle)
        if FileManager.default.isReadableFile(atPath: Command.runtime.appending(path: Command.setupScript).path) {
            install.target = self
            menu.addItem(install)
        }
        menu.addItem(withTitle: "显示日志", action: #selector(showLog), keyEquivalent: "l").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "退出 Humanoit 伴侣服务", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.menu = menu
        start(.server)
    }

    private func update(_ text: String, symbol: String, busy: Bool = false) {
        status.title = "Humanoit · \(text)"
        item.button?.toolTip = status.title
        item.button?.image = NSImage(systemSymbolName: symbol, accessibilityDescription: status.title)
        toggle.title = children[.server] == nil ? "启动伴侣服务" : "停止伴侣服务"
        toggle.isEnabled = !busy
    }

    @objc private func showLog() {
        NSWorkspace.shared.open(logURL)
    }

    @objc private func toggleServer() {
        if children[.server] == nil { start(.server) } else { stop(.server) }
    }

    @objc private func setUpCloth() {
        let alert = NSAlert()
        alert.messageText = "要在此 Mac 上设置布料烘焙吗？"
        alert.informativeText = "需要 Xcode 命令行工具（含 Git）和 uv。设置过程会将 NeDO 及 Python 依赖下载到你的用户账户。请先等待正在运行的布料任务完成。"
        #if arch(x86_64)
        alert.informativeText += " Intel 版本支持在 CPU 上处理定制布料，版型烘焙需要 Apple 芯片。"
        #endif
        alert.addButton(withTitle: "开始设置")
        alert.addButton(withTitle: "取消")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        // Keep the server and its in-memory browser grants intact during setup.
        start(.setup)
    }

    private func openLog() throws -> FileHandle {
        try FileManager.default.createDirectory(at: logURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        let fd = open(logURL.path, O_CREAT | O_APPEND | O_WRONLY | O_NOFOLLOW | O_CLOEXEC, 0o600)
        guard fd >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        let log = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try log.write(contentsOf: Data("\n[\(Date())] Humanoit 伴侣服务\n".utf8))
        return log
    }

    private func start(_ command: Command) {
        guard children[command] == nil, !quitting else { return }
        let task = command.process()
        do {
            let log = try openLog()
            let output = Pipe()
            task.standardOutput = output
            task.standardError = log
            task.terminationHandler = { [weak self] task in
                // AppKit spins a modal run loop while it waits for a quit reply.
                // A main-queue task can be suspended for the entire wait.
                RunLoop.main.perform(inModes: [.common, .modalPanel]) { [weak self] in
                    MainActor.assumeIsolated { self?.finished(task, command: command) }
                }
                CFRunLoopWakeUp(CFRunLoopGetMain())
            }
            try task.run()
            children[command] = task
            if command == .setup {
                install.title = "正在设置布料烘焙…"
                install.isEnabled = false
            } else {
                update("启动中…", symbol: "ellipsis.circle")
            }
            Task { [weak self] in
                do {
                    for try await line in output.fileHandleForReading.bytes.lines {
                        try log.write(contentsOf: Data((line + "\n").utf8))
                        if command == .server, line.hasPrefix("Humanoit 伴侣服务已就绪"),
                           let self, self.children[.server] === task, !self.stopping {
                            self.update("运行中", symbol: "person.crop.circle.fill")
                        }
                    }
                } catch {
                    if let self, self.children[.server] === task, !self.stopping {
                        self.update("无法读取输出", symbol: "exclamationmark.triangle")
                    }
                }
            }
        } catch {
            if command == .server { update("无法启动", symbol: "exclamationmark.triangle") }
            let alert = NSAlert(error: error)
            alert.runModal()
        }
    }

    private func finished(_ task: Process, command: Command) {
        guard children[command] === task else { return }
        children[command] = nil
        if quitting {
            if children.isEmpty { NSApp.reply(toApplicationShouldTerminate: true) }
        } else if command == .setup {
            install.title = "设置布料烘焙…"
            install.isEnabled = true
            let alert = NSAlert()
            if task.terminationStatus == 0 {
                alert.messageText = "布料设置完成"
                #if arch(x86_64)
                alert.informativeText = "定制布料已在 CPU 上就绪，Intel Mac 不支持版型烘焙。"
                #else
                alert.informativeText = "请返回 Humanoit 并重试布料任务。"
                #endif
                alert.runModal()
            } else {
                alert.messageText = "无法设置布料烘焙"
                alert.informativeText = "请检查是否已安装 Xcode 命令行工具和 uv。详情请查看日志。"
                alert.addButton(withTitle: "显示日志")
                alert.addButton(withTitle: "关闭")
                if alert.runModal() == .alertFirstButtonReturn { showLog() }
            }
        } else if stopping {
            stopping = false
            update("已停止", symbol: "person.crop.circle")
        } else {
            update("伴侣服务已退出 · 请查看日志", symbol: "exclamationmark.triangle")
        }
    }

    private func stop(_ command: Command) {
        guard let child = children[command] else { return }
        if command == .server {
            guard !stopping else { return }
            stopping = true
            update("正在停止…", symbol: "ellipsis.circle", busy: true)
        }
        if child.isRunning { child.terminate() }
        _ = Task.detached {
            try await Task.sleep(for: .seconds(5))
            if child.isRunning {
                kill(child.processIdentifier, SIGKILL)
            }
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        start(.server)
        return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard !children.isEmpty else { return .terminateNow }
        quitting = true
        stop(.server)
        stop(.setup)
        return .terminateLater
    }
}

if CommandLine.arguments.dropFirst().first == "--check" {
    let task = Command.check.process()
    try task.run()
    task.waitUntilExit()
    exit(task.terminationStatus)
} else {
    let app = NSApplication.shared
    let delegate = Companion()
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
