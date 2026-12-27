// Screens and windows for open.sh. Run with: osascript -l JavaScript screen.js <command>
//   list                      every screen: name, x, y, width, height, pixels wide, pixels high,
//                             notch height, "built-in" or "external", and "*" for the chosen one
//   state <pid> x y w h top   "full", "window" or "none": how that program fills that screen
//   front <pid>               brings the program forward; prints whether that worked
//   trusted                   whether macOS lets us press keys for the user (Accessibility)
//   fullscreen <pid> x y w h  moves the window there and presses Control-Command-F
// Positions count from the top left corner of the main screen, as Chrome does.
ObjC.import('AppKit');
ObjC.import('ApplicationServices');

function screens() {
  const all = $.NSScreen.screens, list = [];
  const base = all.objectAtIndex(0).frame.size.height;
  for (let i = 0; i < all.count; i++) {
    const s = all.objectAtIndex(i), f = s.frame, k = s.backingScaleFactor;
    const id = s.deviceDescription.objectForKey('NSScreenNumber').unsignedIntValue;
    list.push({ name: s.localizedName.js, x: f.origin.x, y: base - f.origin.y - f.size.height, w: f.size.width, h: f.size.height, k, top: s.safeAreaInsets.top, own: Boolean($.CGDisplayIsBuiltin(id)) });
  }
  // The TV: the largest screen that is not the Mac's own. Without one, the main screen.
  const size = (s) => s.w * s.h * s.k * s.k;
  const chosen = list.filter((s) => !s.own).sort((a, b) => size(b) - size(a))[0] ?? list[0];
  return list.map((s) => [s.name, s.x, s.y, s.w, s.h, s.w * s.k, s.h * s.k, s.top, s.own ? 'built-in' : 'external', s === chosen ? '*' : '-'].join('\t')).join('\n');
}

function state(pid, x, y, w, h, top) {
  const near = (a, b) => Math.abs(a - b) < 3;
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, 0)));
  const found = all.filter((o) => o.kCGWindowOwnerPID === pid && o.kCGWindowLayer === 0 && o.kCGWindowBounds.Height > 200).map((o) => o.kCGWindowBounds);
  if (!found.length) return 'none';
  // Beside a camera notch a fullscreen window starts below it.
  return found.some((b) => near(b.X, x) && near(b.Width, w) && near(b.Y + b.Height, y + h) && (near(b.Y, y) || (top && near(b.Y, y + top)))) ? 'full' : 'window';
}

function front(pid) {
  const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
  app.activateWithOptions($.NSApplicationActivateAllWindows);
  delay(0.6);
  return $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier === pid;
}

function fullscreen(pid, x, y, w, h) {
  const events = Application('System Events');
  const chrome = events.processes.whose({ unixId: pid })[0];
  chrome.frontmost = true;
  delay(0.3);
  chrome.windows[0].position = [x + 40, y + 40];
  chrome.windows[0].size = [w - 80, h - 80];
  delay(0.3);
  events.keystroke('f', { using: ['control down', 'command down'] });
}

function run([command, ...rest]) {
  const n = rest.map(Number);
  if (command === 'list') return screens();
  if (command === 'state') return state(...n);
  if (command === 'front') return front(...n);
  if (command === 'trusted') return Boolean($.AXIsProcessTrusted());
  if (command === 'fullscreen') return fullscreen(...n);
  throw new Error(`Unknown command ${command}`);
}
