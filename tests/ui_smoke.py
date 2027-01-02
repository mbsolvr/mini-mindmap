#!/usr/bin/env python3
"""Exercise the built-in UI in an isolated Chromium profile with a fake Tauri bridge."""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import traceback
import urllib.request
from pathlib import Path

from ui import canvas, editing, files, summaries, tabs, workspace
from ui.browser import BRIDGE, ROOT, Browser, free_port, reference_file, request, wait_for


def workspace_session(ui):
    canvas.editing(ui)
    canvas.dragging(ui)
    canvas.relations(ui)
    workspace.settings(ui)
    workspace.saving(ui)
    workspace.floating_objects(ui)
    workspace.export_and_recovery(ui)
    summaries.layouts(ui)
    files.launch_and_exchange(ui)
    tabs.navigation(ui)


SCENARIOS = {
    'metadata': editing.metadata,
    'clipboard': editing.clipboard,
    'launch': files.delayed_launch,
    'zoom': editing.zoom_and_close,
    'workspace': workspace_session,
    'presentation': canvas.presentation,
}


def run(scenario):
    driver = os.environ.get("CHROMEDRIVER_BIN") or shutil.which("chromedriver")
    chrome = os.environ.get("CHROME_BIN") or shutil.which("chromium") or shutil.which("google-chrome")
    node = shutil.which("node")
    vite = ROOT / "node_modules/vite/bin/vite.js"
    if not driver or not chrome or not node or not vite.exists():
        raise RuntimeError("Install Chromium, matching ChromeDriver, and project npm dependencies first")
    with tempfile.TemporaryDirectory(prefix="mini-mindmap-ui-") as tmp:
        app_port, driver_port = free_port(), free_port()
        while driver_port == app_port:
            driver_port = free_port()
        log = open(Path(tmp) / "services.log", "w+")
        processes = []
        session = None
        try:
            server = [node, str(vite), "--config", "tests/vite.ui.config.mjs",
                      "--host", "127.0.0.1", "--port", str(app_port), "--strictPort"]
            processes.append(subprocess.Popen(server, cwd=ROOT, stdout=log, stderr=log))
            processes.append(subprocess.Popen([driver, f"--port={driver_port}", "--allowed-ips=127.0.0.1"], stdout=log, stderr=log))
            base = f"http://127.0.0.1:{driver_port}"
            wait_for(lambda: request(base + "/status"), "ChromeDriver")
            wait_for(lambda: urllib.request.urlopen(f"http://127.0.0.1:{app_port}", timeout=1).status == 200, "test server")
            options = {"binary": chrome, "args": ["--headless=new", "--disable-dev-shm-usage", "--window-size=1280,900", f"--user-data-dir={tmp}/profile"]}
            if hasattr(os, "geteuid") and os.geteuid() == 0:
                options["args"].append("--no-sandbox")
            created = request(base + "/session", {"capabilities": {"alwaysMatch": {"browserName": "chrome", "goog:chromeOptions": options}}})
            session = created["sessionId"]
            api = f"{base}/session/{session}"
            request(api + "/goog/cdp/execute", {"cmd": "Page.addScriptToEvaluateOnNewDocument", "params": {"source": BRIDGE}})
            request(api + "/url", {"url": f"http://127.0.0.1:{app_port}/"})

            ui = Browser(api, tmp)
            wait_for(lambda: ui.values(), "map canvas")
            assert ui.script("return document.querySelector('main').dataset.theme") == 'default'
            # Check the lazy ZIP dependency separately from the first interactive save.
            ui.script("""
                const data = arguments[0];
                import('/src/archive.ts').then(({readArchive}) => readArchive(data))
                  .then(text => { __miniTest.archive = JSON.parse(text); })
                  .catch(error => { __miniTest.archive = { failure: String(error) }; });
            """, reference_file()["Ok"]["contents"])
            archive = wait_for(lambda: ui.script("return __miniTest.archive"), "reference archive", 45)
            assert archive.get("version") == 4 and len(archive["tabs"]) == 2, archive.get("failure")
            for name, check in SCENARIOS.items():
                if scenario and name != scenario:
                    continue
                check(ui)
                assert ui.script("return window.__miniTest.errors") == [], 'uncaught browser error or promise rejection'
                print(f"PASS: {name}", flush=True)
        except Exception:
            traceback.print_exc()
            log.flush()
            log.seek(0)
            output = log.read().strip()
            if output:
                print(f"Service log:\n{output[-3000:]}", file=sys.stderr)
            raise
        finally:
            if session:
                try:
                    req = urllib.request.Request(f"http://127.0.0.1:{driver_port}/session/{session}", method="DELETE")
                    urllib.request.urlopen(req, timeout=3).close()
                except (OSError, urllib.error.URLError):
                    pass
            for proc in processes:
                proc.terminate()
            for proc in processes:
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
            log.close()


if __name__ == "__main__":
    try:
        parser = argparse.ArgumentParser()
        parser.add_argument('--scenario', choices=SCENARIOS)
        run(parser.parse_args().scenario)
    except (AssertionError, RuntimeError, OSError) as error:
        frame = traceback.extract_tb(error.__traceback__)[-1]
        detail = str(error) or frame.line or type(error).__name__
        print(f"UI test failed at {frame.filename}:{frame.lineno}: {detail}", file=sys.stderr)
        sys.exit(1)
