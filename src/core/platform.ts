// The client and planner run on the same desktop. Use the validated host
// platform, never infer an OS from the task language or website content.
export function desktopContext(platform: NodeJS.Platform = process.platform) {
  switch (platform) {
    case 'darwin':
      return 'macOS (darwin) · Command (cmd), Option (alt), Finder, TextEdit. In Finder Return renames or confirms, cmd+shift+n creates a folder, cmd+o opens. Use dates visible in filenames when unambiguous. For drag use filename refs for both file and folder. Use cmd+l in browsers.'
    case 'win32':
      return 'Windows (win32) · Control (ctrl), File Explorer, Notepad. Use ctrl+l in browsers and Return to open a selected file.'
    case 'linux':
      return 'Linux · Control (ctrl), file manager varies by desktop. Use ctrl+l in browsers and Return to open a selected file.'
    default:
      return platform + ' · Use only the controls and shortcuts advertised by the desktop.'
  }
}

export function browserFamily(app: string) {
  const name = app.toLowerCase().replace(/\.exe$/, '')
  if (/^(?:chrome|google chrome|google-chrome(?:-stable)?)$/.test(name)) return 'Chrome'
  if (/^(?:microsoft edge|msedge)$/.test(name)) return 'Edge'
  if (/^(?:firefox|safari|chromium|brave browser|arc)$/.test(name)) return name
}

export function browserShortcut(key: unknown, platform: NodeJS.Platform = process.platform) {
  return typeof key === 'string' && (platform === 'darwin' ? /^cmd\+[ltf]$/ : /^ctrl\+[ltf]$/).test(key)
}
