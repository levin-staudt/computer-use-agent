// The client and planner run on the same desktop. Use the validated host
// platform, never infer an OS from the task language or website content.
export function desktopContext(platform: NodeJS.Platform = process.platform) {
  switch (platform) {
    case 'darwin':
      return 'macOS (darwin) · Command (cmd), Option (alt), Finder, TextEdit. In Finder Return renames, cmd+o opens. Use cmd+l in browsers.'
    case 'win32':
      return 'Windows (win32) · Control (ctrl), File Explorer, Notepad. Use ctrl+l in browsers and Return to open a selected file.'
    case 'linux':
      return 'Linux · Control (ctrl), file manager varies by desktop. Use ctrl+l in browsers and Return to open a selected file.'
    default:
      return platform + ' · Use only the controls and shortcuts advertised by the desktop.'
  }
}
