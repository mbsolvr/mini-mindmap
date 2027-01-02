"""ChromeDriver helpers and the local Tauri test bridge."""
import base64
import json
import socket
import time
import urllib.request
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ELEMENT = "element-6066-11e4-a52e-4f735466cecf"
BRIDGE = """(() => {
  const state = window.__miniTest = { saved: null, exports: [], clipboard: null, errors: JSON.parse(sessionStorage.getItem('test-errors') || '[]'), launches: JSON.parse(sessionStorage.getItem('test-launches') || '[]') };
  sessionStorage.removeItem('test-launches');
  const recordError = message => { state.errors.push(String(message)); sessionStorage.setItem('test-errors', JSON.stringify(state.errors)); };
  window.addEventListener('error', event => recordError(event.message));
  window.addEventListener('unhandledrejection', event => recordError(event.reason));
  window.print = () => { state.printed = true; };
  window.__TAURI__ = {
    core: { invoke: async (command, args = {}) => {
      if (command === 'save_as' || command === 'save_current') {
        state.saveCommand = command;
        if (command === 'save_as' && state.cancelSave) return null;
        state.saved = args.contents;
        return {path: '/tmp/mini-mindmap-test.minimap', warning: null};
      }
      if (command === 'open_copy') return state.saved && { name: 'test.minimap', contents: state.saved };
      if (command === 'recent_files') return state.recent || [];
      if (command === 'forget_recent') return state.recent = args.path ? state.recent.filter(p => p !== args.path) : [];
      if (command === 'open_recent') {
        if (!state.recent?.includes(args.path) || !state.saved) throw new Error('Choose the file again using Open');
        state.pendingPath = args.path;
        return {name: args.path.split('/').pop(), contents: state.saved};
      }
      if (command === 'import_xmind') return state.xmind || null;
      if (command === 'open_launched') return state.launches.shift() || null;
      if (command === 'accept_open') { const path = state.pendingPath; state.pendingPath = null; return path || '/tmp/mini-mindmap-test.minimap'; }
      if (command === 'export_file') { state.exports.push(args); return true; }
      if (command === 'copy_png') { state.clipboard = args.data; return; }
      if (command === 'copy_text') { state.clipboardText = args.text; return; }
      if (command === 'read_text') return state.pendingText ?? state.clipboardText ?? '';
      if (command === 'open_link' || command === 'clear_target') return null;
      if (command === 'read_recovery') return sessionStorage.getItem('recovery');
      if (command === 'write_recovery') { if (state.failRecovery) throw new Error('simulated recovery write failure'); sessionStorage.setItem('recovery', args.contents); return null; }
      if (command === 'clear_recovery') { sessionStorage.removeItem('recovery'); return null; }
      throw new Error('Unexpected test command: ' + command);
    } },
    event: { listen: async (_event, handler) => { state.launchListener = handler; return () => { state.launchListener = null; }; } },
    window: { getCurrentWindow: () => ({ setTitle: async title => { state.title = title; }, destroy: async () => { state.destroyed = true; }, isFullscreen: async () => !!state.fullscreen, setFullscreen: async value => { state.fullscreen = !!value; }, onCloseRequested: async handler => { state.close = handler; return () => {}; } }) }
  };
})();"""


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(url, payload=None):
    body = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, body, {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"WebDriver error: {error.read().decode()}") from error
    value = result.get("value")
    if isinstance(value, dict) and "error" in value:
        raise RuntimeError(value.get("message", value["error"]))
    return value


def wait_for(fn, description, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            value = fn()
            if value:
                return value
        except (OSError, urllib.error.URLError, RuntimeError):
            pass
        time.sleep(.05)
    raise AssertionError(f"Timed out waiting for {description}")


def contrast_ratio(foreground, background):
    def luminance(color):
        channels = [int(value) / 255 for value in color[4:-1].split(',')]
        linear = [value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4 for value in channels]
        return sum(value * weight for value, weight in zip(linear, (.2126, .7152, .0722)))
    dark, light = sorted((luminance(foreground), luminance(background)))
    return (light + .05) / (dark + .05)


def topic(key, **extra):
    return {'key': key, 'text': key, 'children': [], **extra}


def reference_file():
    data = (ROOT / 'tests/fixtures/reference.minimap').read_bytes()
    return {"Ok": {"name": "reference.minimap", "contents": base64.b64encode(data).decode()}}


class Browser:
    def __init__(self, api, tmp):
        self.api = api
        self.tmp = tmp

    def script(self, code, *args):
        return request(self.api + "/execute/sync", {"script": code, "args": list(args)})

    def element(self, selector):
        return request(self.api + "/element", {"using": "css selector", "value": selector})[ELEMENT]

    def click(self, selector):
        target = wait_for(lambda: self.element(selector), selector)
        point = self.script("""const el=document.querySelector(arguments[0]);
                  if(el?.matches('textarea') && getComputedStyle(el).pointerEvents==='none') {
                    const r=el.getBoundingClientRect(); return [Math.round(r.x+r.width/2), Math.round(r.y+r.height/2)];
                  } return null""", selector)
        if point:
            request(self.api + "/actions", {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
                {"type": "pointerMove", "duration": 0, "x": point[0], "y": point[1]},
                {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0},
                {"type": "pause", "duration": 50}, {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}]}]})
            wait_for(lambda: self.script("return document.activeElement===document.querySelector(arguments[0])", selector), 'double-click editor')
        else:
            request(self.api + f"/element/{target}/click", {})

    def hover(self, selector, duration=0, pause=0):
        request(self.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "actions": [
            {"type": "pointerMove", "duration": duration, "origin": {ELEMENT: self.element(selector)}, "x": 0, "y": 0},
            {"type": "pause", "duration": pause}]}]})

    def file_command(self, section, label):
        self.click('.file-trigger')
        self.click(f'.file-actions [aria-label="{section}"]')
        self.click(f'.file-submenu [aria-label="{label}"]')
        assert not self.script("return !!document.querySelector('.file-panel')")

    def keys(self, selector, text):
        target = wait_for(lambda: self.element(selector), selector)
        request(self.api + f"/element/{target}/value", {"text": text})

    def press_key(self, value):
        request(self.api + '/actions', {"actions": [{"type": "key", "id": "keyboard", "actions": [
            {"type": "keyDown", "value": value}, {"type": "keyUp", "value": value}]}]})

    def motion(self, value):
        request(self.api + '/goog/cdp/execute', {"cmd": "Emulation.setEmulatedMedia", "params": {"features": [{"name": "prefers-reduced-motion", "value": value}]}})

    def values(self):
        return self.script("return Array.from(document.querySelectorAll('.node-text textarea'), el => el.value)")

    def edit_metadata(self, name, selector='.root-node'):
        self.script("""document.querySelector(arguments[0]).dispatchEvent(new MouseEvent('contextmenu',
                  {bubbles:true,cancelable:true,clientX:200,clientY:120}))""", selector)
        self.script("[...document.querySelectorAll('.context-actions button')].find(b=>b.textContent.trim()===arguments[0]).click()", name)
        wait_for(lambda: self.script("return !!document.querySelector('.topic-inspector')"), name)

    def saved_tree(self):
        encoded = self.script("return window.__miniTest.saved")
        if not encoded:
            return {}
        with zipfile.ZipFile(BytesIO(base64.b64decode(encoded))) as archive:
            manifest = json.loads(archive.read('manifest.json'))
            return json.loads(archive.read(manifest['maps'][0]))['tree']

    def parent_of(self, name):
        return self.script("""const row = [...document.querySelectorAll('.node-row')].find(row => row.querySelector(':scope > .node textarea')?.value === arguments[0]);
                  return row?.parentElement?.parentElement?.parentElement?.querySelector(':scope > .node textarea')?.value || null;""", name)

    def drag_points(self, points):
        x1, y1, x2, y2 = points
        request(self.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
            {"type": "pointerMove", "duration": 0, "x": x1, "y": y1}, {"type": "pointerDown", "button": 0},
            {"type": "pointerMove", "duration": 200, "x": x2, "y": y2}, {"type": "pointerUp", "button": 0}]}]})

    def track_node_motion(self):
        self.script("""window.__nodeMotionCalls=0;
                  if (!window.__originalAnimate) {
                    window.__originalAnimate=Element.prototype.animate;
                    Element.prototype.animate=function(frames, options) {
                      if (options?.duration===220) window.__nodeMotionCalls++;
                      return window.__originalAnimate.call(this, frames, options);
                    };
                  }""")
