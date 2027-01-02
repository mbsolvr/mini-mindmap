from io import BytesIO
from pathlib import Path
import base64
import json
import shutil
import subprocess
import zipfile

from .browser import ROOT, request, wait_for


def check_controls(ui):
    assert ui.script("""
      const style = selector => getComputedStyle(document.querySelector(selector));
      const save = style('.quick-save'), find = style('.workspace-actions .panel-toggle');
      return save.height === '30px' && save.borderRadius === '8px' &&
        save.height === find.height && save.borderRadius === find.borderRadius &&
        save.borderTopWidth === '0px' && save.backgroundColor === find.backgroundColor &&
        style('.quick-save .menu-icon').width === '16px' &&
        style('.bottom-bar .tab.active').borderRadius === '6px' &&
        style('.workspace-actions').borderRadius === '12px';
    """), 'toolbar and tab geometry must be independent of theme and language'


def settings(ui):
    check_controls(ui)
    ui.click('.settings-trigger')
    wait_for(lambda: ui.script("return document.querySelector('.settings-dialog')?.open"), 'settings dialog')
    assert ui.script("return document.activeElement === document.querySelector('#settings-title')")
    assert ui.script("return document.querySelector('.settings-nav [aria-current=page]').dataset.section") == 'General'
    assert ui.script("return document.querySelector('[role=switch]')?.getAttribute('aria-checked')") == 'true'
    ui.click('[aria-label="Auto-save workspace"]')
    assert ui.script("return localStorage.getItem('mini-mindmap-auto-save')") == 'false'
    ui.click('.settings-actions button:last-child')
    ui.click('.settings-trigger')
    assert ui.script("return document.querySelector('.settings-row [role=switch]').ariaChecked") == 'false'
    ui.click('[aria-label="Auto-save workspace"]')
    assert ui.script("return localStorage.getItem('mini-mindmap-auto-save')") == 'true'
    assert ui.script("return document.querySelector('.settings-row [role=switch]').ariaChecked") == 'true'
    dialog_size = ui.script("const r=document.querySelector('.settings-dialog').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]")
    ui.click('.settings-nav [data-section="About"]')
    assert ui.script("const r=document.querySelector('.settings-dialog').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]") == dialog_size
    app_info = json.loads((ROOT / 'src-tauri/tauri.conf.json').read_text())
    assert ui.script("return document.querySelector('.settings-about h4').textContent") == app_info['productName']
    assert ui.script("return document.querySelector('.settings-about p').textContent") == 'Version ' + app_info['version']
    assert not ui.script("return !!document.querySelector('.settings-choice,input[data-setting]')")
    (Path(ui.tmp) / 'settings-about.png').write_bytes(base64.b64decode(request(ui.api + '/screenshot')))
    ui.click('.settings-nav [data-section="Appearance"]')
    assert ui.script("const a=document.querySelector('.settings-nav').getBoundingClientRect(), b=document.querySelector('.settings-content').getBoundingClientRect(); return a.right<=b.left")
    assert ui.script("return document.querySelectorAll('input[data-setting]').length") == 4
    (Path(ui.tmp) / 'settings-appearance.png').write_bytes(base64.b64decode(request(ui.api + '/screenshot')))
    print(f"Settings previews: {ui.tmp}/settings-about.png {ui.tmp}/settings-appearance.png", flush=True)
    original_rect = request(ui.api + '/window/rect')
    request(ui.api + '/window/rect', {'width': 640, 'height': 480})
    assert ui.script("const d=document.querySelector('.settings-dialog'), r=d.getBoundingClientRect(); return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight && d.scrollWidth<=d.clientWidth")
    request(ui.api + '/window/rect', {'width': original_rect['width'], 'height': original_rect['height']})
    ui.click('.settings-choice summary[aria-label="Theme"]')
    ui.keys('.settings-choice summary[aria-label="Theme"]', '\ue00c')
    assert ui.script("return document.querySelector('.settings-dialog').open && !document.querySelector('.settings-choice[open]')")
    day_geometry = ui.script("return [...document.querySelectorAll('.node')].map(n=>{const s=getComputedStyle(n); return [s.padding,s.borderTopWidth,s.borderBottomWidth,s.borderRadius,s.fontSize,s.fontWeight,n.offsetWidth,n.offsetHeight]})")
    ui.click('.settings-choice summary[aria-label="Theme"]')
    assert ui.script("return [...document.querySelectorAll('.settings-choice[open] .settings-options button')].map(button=>button.firstChild.textContent.trim())") == ['Default', 'Slate', 'Midnight']
    ui.click('.settings-choice[open] .settings-options button:nth-child(3)')
    wait_for(lambda: ui.script("return document.querySelector('main').dataset.theme") == "midnight", "theme switch")
    assert ui.script("return [...document.querySelectorAll('.node')].map(n=>{const s=getComputedStyle(n); return [s.padding,s.borderTopWidth,s.borderBottomWidth,s.borderRadius,s.fontSize,s.fontWeight,n.offsetWidth,n.offsetHeight]})") == day_geometry
    assert ui.script("return getComputedStyle(document.querySelector('.canvas')).backgroundColor") == 'rgb(13, 16, 28)'
    assert ui.script("const s=getComputedStyle(document.querySelector('.root-node')); return [s.backgroundColor,s.color,s.borderTopColor]") == ['rgb(46, 36, 48)', 'rgb(233, 220, 194)', 'rgb(185, 165, 106)']
    assert ui.script("return getComputedStyle(document.querySelector('.node-row.depth-1 > .node')).color") == 'rgb(228, 247, 246)'
    assert ui.script("return getComputedStyle(document.querySelector('.children')).animationName") == 'branch-reveal'
    assert ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 2
    assert ui.script("return getComputedStyle(document.querySelector('.branch'), '::before').display") == 'none'
    assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{const m=document.querySelector('.map'), svg=new DOMParser().parseFromString(makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg,'image/svg+xml'); done([svg.querySelector('svg > rect').getAttribute('fill'), svg.querySelector('svg > g').getAttribute('stroke'), [...svg.querySelectorAll('svg > g > path')].filter(p=>p.getAttribute('d').includes('Q')).length, [...svg.querySelectorAll('rect')].some(r=>r.getAttribute('fill')==='rgb(46, 36, 48)' && r.getAttribute('stroke')==='rgb(185, 165, 106)')]);});", "args": []}) == ['rgb(13, 16, 28)', '#55ccd6', 2, True]
    ui.click('.settings-nav [data-section="General"]')
    assert ui.script("return getComputedStyle(document.querySelector('.autosave-switch.on span')).backgroundColor") == 'rgb(11, 12, 22)'
    ui.click('.settings-choice summary[aria-label="Language"]')
    ui.click('.settings-choice[open] .settings-options button:nth-child(3)')
    wait_for(lambda: ui.script("return document.documentElement.lang") == "zh-CN", "Chinese language")
    ui.click('.settings-nav [data-section="Appearance"]')
    ui.click('.settings-choice summary[aria-label="主题"]')
    assert ui.script("return [...document.querySelectorAll('.settings-choice[open] .settings-options button')].map(button=>button.firstChild.textContent.trim())") == ['默认', '静谧深灰', '午夜']
    ui.click('.settings-nav [data-section="General"]')
    ui.click('.settings-choice summary[aria-label="语言"]')
    ui.click('.settings-choice[open] .settings-options button:nth-child(2)')
    wait_for(lambda: ui.script("return document.documentElement.lang") == "en", "English language")
    ui.script("Object.defineProperty(navigator, 'language', {configurable:true, value:'zh-CN'}); window.dispatchEvent(new Event('languagechange'))")
    assert ui.script("return document.documentElement.lang") == 'en'
    ui.click('.settings-choice summary[aria-label="Language"]')
    ui.click('.settings-choice[open] .settings-options button:first-child')
    wait_for(lambda: ui.script("return document.documentElement.lang") == 'zh-CN', 'system language')
    ui.script("Object.defineProperty(navigator, 'language', {configurable:true, value:'en-US'}); window.dispatchEvent(new Event('languagechange'))")
    wait_for(lambda: ui.script("return document.documentElement.lang") == 'en', 'changed system language')
    ui.click('.settings-nav [data-section="Appearance"]')
    ui.keys('input[data-setting="systemFontSize"]', '\ue011')
    ui.keys('input[data-setting="contentFontSize"]', '\ue011')
    assert ui.script("return [getComputedStyle(document.querySelector('main')).fontSize, getComputedStyle(document.querySelector('.node')).fontSize, getComputedStyle(document.querySelector('.tab-open')).fontSize]") == ['10px', '18px', '9px']
    ui.click('.settings-actions button:first-child')
    ui.keys('input[data-setting="systemFontSize"]', '\ue014\ue014')
    ui.keys('input[data-setting="contentFontSize"]', '\ue014')
    ui.keys('input[data-setting="tabHeight"]', '\ue014\ue014')
    ui.keys('input[data-setting="statusHeight"]', '\ue014\ue014')
    wait_for(lambda: ui.script("return JSON.parse(localStorage.getItem('mini-mindmap-display') || '{}').systemFontSize") == 16, 'saved display settings')
    assert ui.script("return [getComputedStyle(document.querySelector('main')).fontSize, getComputedStyle(document.querySelector('.node')).fontSize, document.querySelector('.tab').getBoundingClientRect().height, document.querySelector('.bottom-bar').getBoundingClientRect().height]") == ['16px', '23px', 40, 40]
    ui.click('.settings-actions button:last-child')


def saving(ui):
    editor = ".root-node textarea"
    tab_width = ui.script("return document.querySelector('.tab.active').getBoundingClientRect().width")
    assert int(ui.script("return getComputedStyle(document.querySelector('.tab.active .tab-open')).fontWeight")) >= 600
    ui.script("document.querySelector('.tab.active .tab-open').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.tab-rename')"), 'in-place tab editing')
    assert ui.script("return document.querySelector('.tab.active').getBoundingClientRect().width") == tab_width
    assert ui.script("return getComputedStyle(document.querySelector('.tab-rename')).backgroundColor") == 'rgba(0, 0, 0, 0)'
    ui.keys('.tab-rename', '\ue009a\ue000Temporary title')
    ui.keys('.tab-rename', '\ue009z\ue000')
    assert ui.script("return document.querySelector('.tab-rename').value") != 'Temporary title'
    assert ui.values() == ['Root 中文', 'Alpha', 'Beta']
    ui.keys('.tab-rename', '\ue009a\ue000Named tab')
    ui.keys('.tab-rename', '\ue009s\ue000')
    wait_for(lambda: ui.script("return !!window.__miniTest.saved && !document.querySelector('.tab-rename')"), 'save commits tab rename')
    ui.script("document.querySelector('.tab.active .tab-open').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))")
    ui.keys('.tab-rename', '\ue009a\ue000Gesture tab')
    for reason in ['blur', 'capture', 'zoom']:
        coords = ui.script("const c=document.querySelector('.canvas'), r=c.getBoundingClientRect(); c.addEventListener('pointerdown',e=>window.__miniTest.pointer=e.pointerId,{once:true}); return [Math.round(r.left+12),Math.round(r.top+12)]")
        x, y = coords
        request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
            {"type": "pointerMove", "duration": 0, "x": x, "y": y}, {"type": "pointerDown", "button": 0},
            {"type": "pointerMove", "duration": 150, "x": x+35, "y": y+35}]}]})
        wait_for(lambda: ui.script("return !!document.querySelector('.selection-box')"), 'first marquee survives a rename committed by blur')
        assert ui.script("return document.querySelector('.tab.active .tab-open').textContent.trim()") == 'Gesture tab'
        zoom_before = ui.script("return Number(document.querySelector('.map').dataset.zoom)")
        key = '+' if zoom_before < 1.9 else '-'
        if reason == 'blur':
            ui.script("window.dispatchEvent(new Event('blur'))")
        elif reason == 'capture':
            ui.script("document.querySelector('.canvas').releasePointerCapture(window.__miniTest.pointer)")
        else:
            ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],ctrlKey:true,bubbles:true,cancelable:true}))", key)
        request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
            {"type": "pointerMove", "duration": 100, "x": x+50, "y": y+50}]}]})
        wait_for(lambda: not ui.script("return !!document.querySelector('.selection-box')"), f'{reason} cancels marquee before pointer release')
        request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [{"type": "pointerUp", "button": 0}]}]})
        if reason == 'zoom':
            ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],ctrlKey:true,bubbles:true,cancelable:true}))", '-' if key == '+' else '+')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return document.querySelector('.tab.active .tab-open').textContent.trim()") == 'Named tab', 'undo gesture test rename')
    ui.keys(editor, '\ue009s\ue000')
    wait_for(lambda: not ui.script("return !!document.querySelector('.tab.active .tab-dirty')"), 'save original title after gesture regression')
    with zipfile.ZipFile(BytesIO(base64.b64decode(ui.script("return window.__miniTest.saved")))) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        assert json.loads(archive.read(manifest['maps'][0]))['tree']['tabTitle'] == 'Named tab'
    wait_for(lambda: ui.script("return document.querySelector('.tab.active .tab-open')?.textContent") == 'Named tab', 'renamed tab')
    ui.click(editor)
    ui.keys(editor, "\ue009s\ue000")
    wait_for(lambda: ui.script("return !!window.__miniTest.saved"), "save")
    assert ui.script("return !document.activeElement?.matches('.node-text textarea')")
    wait_for(lambda: ui.script("return !document.querySelector('.tab-dirty')"), 'saved tab indicator cleared')
    saved = base64.b64decode(ui.script("return window.__miniTest.saved"))
    with zipfile.ZipFile(BytesIO(saved)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        tree = json.loads(archive.read(manifest["maps"][0]))["tree"]
        assert tree["text"] == "Root 中文"
        assert set(tree["relations"][0]["controls"]) == {"start", "end"}
        assert tree["relations"][0]["controls"]["start"]["x"] < 0
        assert tree["tabTitle"] == "Named tab"
        assert [node["text"] for node in tree["children"]] == ["Alpha", "Beta"]


def floating_objects(ui):
    editor = ".root-node textarea"
    def saved_root():
        return ui.saved_tree()["text"]

    ui.keys(editor, "\ue009a\ue000Updated 中文")
    wait_for(lambda: ui.script("return !!document.querySelector('.tab.active .tab-dirty')"), 'edited tab indicator')
    wait_for(lambda: saved_root() == "Updated 中文", "automatic save")
    wait_for(lambda: ui.script("return !document.querySelector('.tab-dirty')"), 'autosaved tab indicator cleared')
    assert ui.script("return document.querySelector('.quick-save').textContent") == 'Saved'
    assert ui.script("""const rect=s=>document.querySelector(s).getBoundingClientRect(),
              file=rect('.file-trigger'), tools=rect('.map-tools'), actions=rect('.workspace-actions');
              return file.right<=tools.left && tools.right<=actions.left && actions.right<=innerWidth &&
                !!document.elementFromPoint(file.left+file.width/2,file.top+file.height/2)?.closest('.file-trigger')"""), 'toolbar keeps file button clickable at 16px'
    ui.click('.file-trigger')
    ui.click('.file-actions [aria-label="Save As…"]')
    wait_for(lambda: ui.script("return __miniTest.saveCommand === 'save_as' && !document.querySelector('.file-panel,.quick-save:disabled')"), 'save a copy from file menu')
    ui.keys(editor, "\ue009z\ue000")
    wait_for(lambda: ui.values()[0] != "Updated 中文", "undo after save")
    wait_for(lambda: saved_root() == ui.values()[0], "automatic save after undo")
    for label, selector in [('Add independent topic', '.floating-topic'), ('Add floating note', '.floating-note')]:
        ui.click(f'.map-tools [aria-label="{label}"]')
        wait_for(lambda: ui.script("return !!document.querySelector(arguments[0])", selector), 'insert floating element from toolbar')
        assert ui.script("const c=document.querySelector('.canvas').getBoundingClientRect(), r=document.querySelector(arguments[0]).getBoundingClientRect(); return r.left >= c.left && r.top >= c.top && r.right <= c.right && r.bottom <= c.bottom", selector)
        ui.keys(f'{selector} textarea', '\ue009z\ue000')
        wait_for(lambda: not ui.script("return !!document.querySelector(arguments[0])", selector), 'undo toolbar insertion')
    ui.script("document.querySelector('.canvas').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:40, clientY:140}))")
    ui.click('.canvas-context button:first-child')
    ui.keys('.floating-topic textarea', '\ue009a\ue000Free Topic\ue004')
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic textarea').length") == 2, 'independent child topic')
    ui.keys('.floating-topic .node.selected textarea', 'Free Child')
    ui.script("document.querySelector('.floating-topic .node.selected').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.context .context-size')"), 'child topic context menu')
    ui.script("document.querySelector('main').click(); document.activeElement?.blur()")
    points = ui.script("""const node = [...document.querySelectorAll('.node')].find(el => el.querySelector('textarea')?.value === 'Free Child');
              const r = node.getBoundingClientRect();
              return [Math.round(r.x+r.width/2), Math.round(r.y+r.height/2), 50, window.innerHeight-80];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic').length") == 2, 'detached child topic')
    wait_for(lambda: ui.script("return !document.getAnimations().some(a => a.id === 'node-move' && a.playState === 'running')"), 'topic movement animation')
    points = ui.script("""const topics = [...document.querySelectorAll('.floating-topic')];
              const child = topics.find(el => el.querySelector(':scope > .node-row > .node textarea')?.value === 'Free Child');
              const parent = topics.find(el => el.querySelector(':scope > .node-row > .node textarea')?.value === 'Free Topic');
              const a = child.querySelector(':scope > .node-row > .node').getBoundingClientRect(), b = parent.querySelector(':scope > .node-row > .node').getBoundingClientRect();
              return [Math.round(a.x+a.width/2), Math.round(a.y+a.height/2), Math.round(b.x+b.width/2), Math.round(b.y+b.height/2)];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic').length") == 1 and ui.parent_of('Free Child') == 'Free Topic', 'attached independent topic')
    ui.keys(editor, '\ue009z\ue000')
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic').length") == 2, 'undo topic attachment')
    ui.keys(editor, '\ue009y\ue000')
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic').length") == 1 and ui.parent_of('Free Child') == 'Free Topic', 'redo topic attachment')
    ui.script("document.querySelector('.canvas').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:380, clientY:180}))")
    ui.click('.canvas-context button:nth-child(2)')
    ui.keys('.floating-note textarea', 'Floating note text')
    ui.click(editor)
    assert not ui.script("return !!document.querySelector('.drag-handle,.floating-move')")
    def note_menu():
        ui.script("document.querySelector('.floating-note').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
        wait_for(lambda: ui.script("return !!document.querySelector('.context .context-size')"), 'note context menu')
    note_menu()
    ui.click('.context .format-buttons button[title="Bold"]')
    note_menu()
    ui.click('.context .format-buttons button[title="Underline"]')
    note_menu()
    ui.click('.context .colors button[aria-label="Red"]')
    note_menu()
    ui.click('.context-size select option[value="10"]')
    wait_for(lambda: ui.script("return getComputedStyle(document.querySelector('.floating-note textarea')).fontSize") == '10px', 'smaller note font')
    note_menu()
    ui.click('.context-size select option[value="18"]')
    wait_for(lambda: ui.script("const s=getComputedStyle(document.querySelector('.floating-note textarea')); return s.fontSize === '18px' && Number(s.fontWeight) >= 700 && s.textDecorationLine.includes('underline')"), 'note formatting')
    ui.click('.workspace-actions [aria-label="Outline"]')
    wait_for(lambda: ui.script("return !!document.querySelector('.structure-panel')"), 'outline')
    assert ui.script("""const root=document.querySelector('.outline-list > ul > li > ul');
              return [...root.children].some(li => li.querySelector(':scope > .outline-row textarea')?.value === 'Free Topic') &&
                [...root.children].some(li => li.querySelector(':scope > .outline-row textarea')?.value === 'Floating note text') &&
                [...root.querySelectorAll('li ul textarea')].some(el => el.value === 'Free Child');""")
    ui.keys('.structure-panel textarea[aria-label="Floating note"]', '\ue009a\ue000Updated note')
    wait_for(lambda: ui.script("return document.querySelector('.floating-note textarea').value") == 'Updated note', 'outline note edit')
    ui.script("""const e=document.querySelector('.structure-panel textarea[aria-label="Floating note"]');
              e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
              e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));""")
    ui.keys('.structure-panel textarea[aria-label="Floating note"]', '\ue009z\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.floating-note textarea').value") != 'Updated note', 'undo after note composition')
    ui.keys('.structure-panel textarea[aria-label="Floating note"]', '\ue009y\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.floating-note textarea').value") == 'Updated note', 'redo after note composition')
    ui.click('.structure-panel button[aria-label="Locate note"]')
    wait_for(lambda: ui.script("""const a=document.querySelector('.floating-note').getBoundingClientRect(), b=document.querySelector('.canvas').getBoundingClientRect();
              return Math.abs(a.left+a.width/2-b.left-b.width/2)<2 && Math.abs(a.top+a.height/2-b.top-b.height/2)<2;"""), 'locate floating note')
    ui.keys('.structure-panel textarea[aria-label="Floating note"]', '\ue009a\ue000Floating note text')
    wait_for(lambda: ui.script("return document.querySelector('.floating-note textarea').value") == 'Floating note text', 'outline note restore')
    ui.click('.structure-panel button[aria-label="Close"]')
    assert not ui.script("return !!document.querySelector('.floating-delete')")
    ui.script("document.querySelector('.floating-note textarea').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    wait_for(lambda: ui.script("return document.querySelector('.context .format-buttons button[title=Bold]')?.getAttribute('aria-pressed')") == 'true', 'note right-click menu')
    ui.script("document.querySelector('main').click()")
    ui.script("document.querySelector('.floating-topic > .node-row > .node').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Create connection')).click()")
    ui.script("const el = [...document.querySelectorAll('.node textarea')].find(x => x.value === 'Beta').closest('.node'); el.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0}))")
    wait_for(lambda: ui.script("return document.querySelectorAll('.relation-hit').length") == 2, 'cross-topic connection')
    ui.script("document.querySelector('.floating-topic > .node-row > .node').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    assert ui.script("return !!document.querySelector('.context-actions button:last-child svg.menu-icon[aria-hidden=true]')")
    ui.click('.context-actions button:last-child')
    wait_for(lambda: ui.script("return !document.querySelector('.floating-topic') && document.querySelectorAll('.relation-hit').length === 1"), 'removed independent topic and its connection')
    ui.keys(editor, '\ue009z\ue000')
    wait_for(lambda: ui.script("return !!document.querySelector('.floating-topic') && document.querySelectorAll('.relation-hit').length === 2"), 'undo independent topic deletion')
    old_relation = ui.script("return document.querySelectorAll('.relation-line')[1].getAttribute('d')")
    for selector in ['.floating-topic', '.floating-note']:
        ui.script("document.activeElement?.blur()")
        before = ui.script("""const el = document.querySelector(arguments[0]), card=el.matches('.floating-topic') ? el.querySelector(':scope > .node-row > .node') : el;
                  const r=card.getBoundingClientRect(); return [el.style.left, el.style.top, Math.round(r.left+r.width/2), Math.round(r.top+r.height/2)];""", selector)
        if selector == '.floating-note':
            ui.script("document.activeElement?.blur()")
            note_before = ui.script("const e=document.querySelector('.floating-note'), r=e.getBoundingClientRect(); return [e.style.left,e.style.top,Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]")
            assert ui.script("return !!document.elementFromPoint(arguments[0],arguments[1])?.closest('.floating-note')", note_before[2], note_before[3]), 'note drag starts on an unobscured card'
            request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
                {"type": "pointerMove", "duration": 0, "x": note_before[2], "y": note_before[3]}, {"type": "pointerDown", "button": 0},
                {"type": "pointerMove", "duration": 150, "x": note_before[2]+25, "y": note_before[3]+20}]}]})
            wait_for(lambda: ui.script("const e=document.querySelector('.floating-note'); return [e.style.left,e.style.top]") != note_before[:2], 'floating note drag preview')
            ui.press_key('\ue035')  # F5
            assert ui.script("return !document.querySelector('.presentation')"), 'F5 waits for the floating note drag to finish'
            ui.script("window.dispatchEvent(new Event('blur'))")
            wait_for(lambda: ui.script("const e=document.querySelector('.floating-note'); return [e.style.left,e.style.top]") == note_before[:2], 'blur restores the floating note preview')
            request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
                {"type": "pointerMove", "duration": 100, "x": note_before[2]+45, "y": note_before[3]+35}, {"type": "pointerUp", "button": 0}]}]})
            assert ui.script("const e=document.querySelector('.floating-note'); return [e.style.left,e.style.top]") == note_before[:2], 'cancelled note drag cannot commit on release'
        end_x, end_y = (50, ui.script('return window.innerHeight-80')) if selector == '.floating-topic' else (before[2] + 30, before[3] + 20)
        request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
            {"type": "pointerMove", "duration": 0, "x": before[2], "y": before[3]}, {"type": "pointerDown", "button": 0},
            {"type": "pointerMove", "duration": 150, "x": end_x, "y": end_y}, {"type": "pointerUp", "button": 0}]}]})
        wait_for(lambda: ui.script("const el = document.querySelector(arguments[0]); return [el.style.left, el.style.top]", selector) != before[:2], 'floating object moved')
        assert not ui.script("return !!document.querySelector('.context')")
        if selector == '.floating-topic':
            wait_for(lambda: ui.script("return document.querySelectorAll('.relation-line')[1].getAttribute('d')") != old_relation, 'connection follows independent topic')
        else:
            moved = ui.script("const el = document.querySelector('.floating-note'); return [el.style.left, el.style.top]")
            ui.keys('.floating-note textarea', '\ue009z\ue000')
            wait_for(lambda: ui.script("const el = document.querySelector('.floating-note'); return [el.style.left, el.style.top]") == before[:2], 'undo note movement')
            ui.keys('.floating-note textarea', '\ue009y\ue000')
            wait_for(lambda: ui.script("const el = document.querySelector('.floating-note'); return [el.style.left, el.style.top]") == moved, 'redo note movement')
    ui.click('[aria-label="Fit Canvas"]')
    wait_for(lambda: ui.script("const c = document.querySelector('.canvas').getBoundingClientRect(); return [...document.querySelectorAll('.floating-object')].every(el => { const r=el.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom; })"), 'floating objects fit in canvas')
    note_menu()
    ui.click('.context-actions button:last-child')
    wait_for(lambda: ui.script("return !document.querySelector('.floating-note')"), 'deleted floating note')
    ui.keys(editor, '\ue009z\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.floating-note textarea')?.value") == 'Floating note text', 'undo note deletion')
    ui.click(editor)
    ui.keys(editor, '\ue009s\ue000')
    wait_for(lambda: ui.script("return !document.querySelector('.tab-dirty')"), 'floating objects saved')
    saved = base64.b64decode(ui.script("return window.__miniTest.saved"))
    with zipfile.ZipFile(BytesIO(saved)) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        saved_map = json.loads(archive.read(manifest['maps'][0]))
        assert saved_map['floatingTopics'][0]['tree']['text'] == 'Free Topic'
        assert saved_map['floatingTopics'][0]['tree']['children'][0]['text'] == 'Free Child'
        assert saved_map['floatingNotes'][0]['text'] == 'Floating note text'
        assert saved_map['floatingNotes'][0]['textStyle'] == {'color': '#c45850', 'bold': True, 'underline': True, 'size': 18}
    for format_name, label in [('md', 'Markdown'), ('svg', 'SVG')]:
        ui.file_command('Export', label)
        wait_for(lambda: ui.script("return window.__miniTest.exports.some(item => item.format === arguments[0])", format_name), f'{format_name} export')
        data = ui.script("return window.__miniTest.exports.find(item => item.format === arguments[0]).data", format_name)
        assert all(text in data for text in ['Free Topic', 'Free Child', 'Floating note text'])
        if format_name == 'md':
            assert '<u>**Floating note text**</u>' in data
        else:
            assert 'font-weight="700"' in data and 'text-decoration="underline"' in data
    ui.file_command('Export', 'PNG')
    wait_for(lambda: ui.script("return window.__miniTest.exports.some(item => item.format === 'png')"), 'PNG export')
    png = base64.b64decode(ui.script("return window.__miniTest.exports.find(item => item.format === 'png').data"))
    assert png.startswith(b'\x89PNG\r\n\x1a\n')
    ui.file_command('Import', 'Import as tabs…')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 2, 'reopened floating map')
    assert ui.script("return document.querySelector('.floating-topic > .node-row > .node textarea').value") == 'Free Topic'
    assert sorted(ui.script("return [...document.querySelectorAll('.floating-topic textarea')].map(el => el.value)")) == ['Free Child', 'Free Topic']
    assert ui.script("return document.querySelector('.floating-note textarea').value") == 'Floating note text'
    assert ui.script("const s=getComputedStyle(document.querySelector('.floating-note textarea')); return s.fontSize === '18px' && Number(s.fontWeight) >= 700 && s.textDecorationLine.includes('underline')")
    for selector, item in [('.floating-topic', saved_map['floatingTopics'][0]), ('.floating-note', saved_map['floatingNotes'][0])]:
        position = ui.script("const el=document.querySelector(arguments[0]); return [parseFloat(el.style.left), parseFloat(el.style.top)]", selector)
        assert all(abs(actual - expected) < .001 for actual, expected in zip(position, [item['x'], item['y']])), (selector, position, item['x'], item['y'])
    wait_for(lambda: ui.script("return document.querySelectorAll('.relation-hit').length") == 2, 'restored cross-topic connection')
    ui.click('.tab.active .tab-close')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 1, 'closed reopened map')
    ui.script("[...document.querySelectorAll('.node textarea')].find(el => el.value === 'Beta').focus()")


def export_and_recovery(ui):
    editor = ".root-node textarea"
    for index in range(6):
        ui.keys('.node.selected textarea', '\ue004')
        wait_for(lambda: len(ui.values()) == 6 + index, 'deep topic')
    long_text = '\n'.join('Line %03d ' % i + 'x' * 100 + ' TAIL-%03d' % i for i in range(120)) + '\nFINAL-PAGE-MARKER'
    ui.script("const el = document.querySelector('.node.selected textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, arguments[0]); el.dispatchEvent(new Event('input', {bubbles:true}));", long_text)
    wait_for(lambda: any('FINAL-PAGE-MARKER' in value for value in ui.values()), 'long topic')
    ui.file_command('Export', 'PDF')
    wait_for(lambda: ui.script("return !!window.__miniTest.printed"), 'PDF print request')
    assert ui.script("return document.querySelectorAll('.print-section').length") == 4
    assert ui.script("return !!document.querySelector('.print-single-column .print-level')")
    pdf = request(ui.api + '/goog/cdp/execute', {"cmd": "Page.printToPDF", "params": {"preferCSSPageSize": True, "printBackground": True}})
    pdf_path = Path(ui.tmp) / 'test.pdf'
    pdf_path.write_bytes(base64.b64decode(pdf['data']))
    if shutil.which('pdftotext'):
        content = subprocess.check_output(['pdftotext', str(pdf_path), '-'], text=True)
        assert all(part in content for part in ['Alpha', 'Beta', 'main branches', 'L7', 'TAIL-000', 'TAIL-119', 'FINAL-PAGE-MARKER', 'Free Topic', 'Free Child', 'Floating note text']), content
    if shutil.which('pdfinfo'):
        info = subprocess.check_output(['pdfinfo', str(pdf_path)], text=True)
        assert int(next(line.split(':', 1)[1].strip() for line in info.splitlines() if line.startswith('Pages:'))) > 1
    # Keep the exit test dirty even if a slow CI runner takes longer than auto-save's debounce.
    ui.click('.settings-trigger')
    if ui.script("return document.querySelector('.settings-row [role=switch]').ariaChecked") == 'true':
        ui.click('.settings-row [role=switch]')
    ui.click('.settings-actions button:last-child')
    ui.keys(editor, "\ue009a\ue000Unsaved exit")
    assert ui.script("return document.querySelector('.quick-save').textContent") == 'Save'
    assert ui.script("let prevented = false; window.__miniTest.close({preventDefault: () => prevented = true}); return prevented")
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Quit Mini Mindmap?', 'exit confirmation')
    ui.click('.close-tab-actions button')
    wait_for(lambda: not ui.script("return !!document.querySelector('#confirm-title')"), 'cancelled exit')
    assert not ui.script("return !!window.__miniTest.destroyed")
    ui.script("window.__miniTest.failRecovery = true")
    assert ui.script("let prevented = false; window.__miniTest.close({preventDefault: () => prevented = true}); return prevented")
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('simulated recovery write failure')"), 'recovery write failure')
    assert not ui.script("return !!window.__miniTest.destroyed")
    ui.script("window.__miniTest.failRecovery = false")
    ui.click('[role=alert] button')
    assert ui.script("let prevented = false; window.__miniTest.close({preventDefault: () => prevented = true}); return prevented")
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return !!window.__miniTest.destroyed"), 'confirmed exit')
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recover unsaved work?', 'recovery prompt')
    ui.keys('.close-tab-actions button:first-child', '\ue00c')
    assert ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recover unsaved work?'
    assert ui.script("return document.querySelector('.close-tab-dialog').open"), 'recovery dialog closed on Escape'
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Unsaved exit', 'restored recovery draft')
    assert ui.script("return !!document.querySelector('.tab.active .tab-dirty')")
    wait_for(lambda: ui.script("return document.querySelector('.node') && getComputedStyle(document.querySelector('.node')).fontSize") == '23px', 'restored display settings')
    assert ui.script("return getComputedStyle(document.querySelector('main')).fontSize") == '16px'
    assert ui.script("return [document.querySelector('.tab').getBoundingClientRect().height, document.querySelector('.bottom-bar').getBoundingClientRect().height]") == [40, 40]
    ui.script("localStorage.setItem('mini-mindmap-display', JSON.stringify({systemFontSize: 17, contentFontSize: 17, tabHeight: 25, statusHeight: 23}))")
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recover unsaved work?', 'recovery prompt after restart')
    ui.click('.close-tab-actions button:first-child')
    wait_for(lambda: ui.script("return document.querySelector('.node') && getComputedStyle(document.querySelector('.node')).fontSize") == '25px', 'saved font preference')
    assert ui.script("return getComputedStyle(document.querySelector('main')).fontSize") == '17px'
    ui.script("sessionStorage.setItem('recovery', '{broken')")
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recovery draft is invalid', 'invalid recovery prompt')
    ui.click('.close-tab-actions button:first-child')
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('Could not restore recovery data')"), 'kept corrupt recovery error')
    assert ui.script("return sessionStorage.getItem('recovery')") == '{broken'
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recovery draft is invalid', 'invalid recovery prompt after restart')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return sessionStorage.getItem('recovery') === null"), 'discarded invalid recovery')
    ui.keys('.root-node textarea', "\ue009a\ue000New draft")
    wait_for(lambda: ui.script("return sessionStorage.getItem('recovery')?.includes('New draft')"), 'recovery enabled after discard')
    ui.keys('.root-node textarea', '\ue004')
    wait_for(lambda: ui.script("return document.querySelector('.root-node + .collapse')?.getAttribute('aria-expanded')") == 'true', 'expanded topic control')
    def collapse_metrics():
        return ui.script("""const map=document.querySelector('.map'), b=document.querySelector('.root-node + .collapse'), original=map.className;
                  const result=['mindmap','reverse','org','fishbone','reverse-fishbone'].map(layout=>{map.className='map layout-'+layout;
                    const s=getComputedStyle(b); return [layout,s.width,s.height,s.marginTop,s.marginRight,s.marginBottom,s.marginLeft,getComputedStyle(b,'::before').display];});
                  map.className=original; return result;""")
    expanded = collapse_metrics()
    assert all(item[1:3] == ['14px', '14px'] for item in expanded), expanded
    assert [item[3:7] for item in expanded] == [['0px','0px','0px','3px'], ['0px','3px','0px','0px'], ['3px','0px','0px','0px'], ['0px','3px','0px','0px'], ['0px','0px','0px','3px']], expanded
    ui.click('.root-node + .collapse')
    wait_for(lambda: ui.script("return document.querySelector('.root-node + .collapse')?.getAttribute('aria-expanded')") == 'false', 'collapsed topic control')
    collapsed = collapse_metrics()
    assert all(item[3:7] == ['0px']*4 and item[7] == 'none' for item in collapsed), collapsed
    ui.click('.root-node + .collapse')
    wait_for(lambda: ui.script("return document.querySelector('.root-node + .collapse')?.getAttribute('aria-expanded')") == 'true', 'expanded topic again')
    ui.keys('.node-row.depth-1 textarea', '\ue004')
    wait_for(lambda: ui.script("return !!document.querySelector('.node-row.depth-2 > .node')"), 'nested topic')
    wait_for(lambda: ui.script("return !!document.querySelector('.node-row.depth-2').style.getPropertyValue('--connector-offset')"), 'connector alignment')
    assert ui.script("return getComputedStyle(document.querySelector('.node-row.depth-2 > .node')).paddingBottom") == '5px'
    alignment = """const row=document.querySelector('.node-row.depth-2'), card=row.querySelector(':scope > .node'), map=document.querySelector('.map');
              const zoom=parseFloat(map.dataset.zoom) || 1, path=map.querySelector('.branch-layer path'), end=path.getPointAtLength(path.getTotalLength());
              return Math.abs(map.getBoundingClientRect().top + end.y*zoom - (card.getBoundingClientRect().top+card.getBoundingClientRect().height/2));"""
    wait_for(lambda: ui.script(alignment) < 1.5, 'curve aligns with the topic center')
    ui.script("document.querySelector('.node-row.depth-2 > .node').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    ui.click('.context .format-buttons button[title="Underline"]')
    wait_for(lambda: ui.script("return getComputedStyle(document.querySelector('.node-row.depth-2 textarea')).textDecorationLine") == 'underline', 'topic text underline')
    assert ui.script("return getComputedStyle(document.querySelector('.node-row.depth-2 > .node')).borderBottomWidth") == '1px'
    assert ui.script("return getComputedStyle(document.querySelector('.node-row.depth-2 textarea')).textUnderlineOffset") == '1px'
    original_height = ui.script("return document.querySelector('.node-row.depth-2 > .node').offsetHeight")
    ui.keys('.node-row.depth-2 textarea', '\ue008\ue007\ue000Second line')
    wait_for(lambda: ui.script("return document.querySelector('.node-row.depth-2 > .node').offsetHeight") > original_height and ui.script(alignment) < 1.5, 'multiline connector realignment')
    svg_count = ui.script("return window.__miniTest.exports.filter(item => item.format === 'svg').length")
    ui.file_command('Export', 'SVG')
    wait_for(lambda: ui.script("return window.__miniTest.exports.filter(item => item.format === 'svg').length") > svg_count, 'updated SVG export')
    gap_error = ui.script("""const source=document.querySelector('.node-row.depth-2 > .node'), input=source.querySelector('textarea');
              const measure=source.querySelector('.node-text-measure'), range=document.createRange(); range.selectNodeContents(measure);
              const nativeGap=source.getBoundingClientRect().bottom-range.getBoundingClientRect().top;
              const holder=document.createElement('div'); holder.style.cssText='position:fixed;left:-10000px;top:0';
              holder.innerHTML=window.__miniTest.exports.filter(item=>item.format==='svg').at(-1).data; document.body.appendChild(holder);
              const svg=holder.querySelector('svg'), text=[...svg.querySelectorAll('text')].find(el=>el.querySelector('tspan')?.textContent===input.value.split('\\n')[0]);
              const line=text?.previousElementSibling;
              const result=line?.tagName.toLowerCase()==='rect' ? Math.abs((line.getBoundingClientRect().bottom-text.getBoundingClientRect().top)-nativeGap) : 999;
              holder.remove(); return result;""")
    assert gap_error < 2.5, gap_error
    for language, native_name, title, recovery_title, file_label, font_name in [
        ('ja', '日本語', '設定', '未保存の内容を復元しますか？', 'ファイル', 'Noto Sans CJK JP'),
        ('ko', '한국어', '설정', '저장하지 않은 작업을 복구할까요?', '파일', 'Noto Sans CJK KR'),
    ]:
        contents = ui.values()
        ui.click('.settings-trigger')
        ui.click('.settings-choice summary')
        ui.script("[...document.querySelectorAll('.settings-choice[open] .settings-options button')].find(button=>button.textContent.trim()===arguments[0]).click()", native_name)
        wait_for(lambda: ui.script("return document.documentElement.lang") == language, f'{language} interface')
        assert ui.script("return document.querySelector('#settings-title').textContent") == title
        assert ui.script("return localStorage.getItem('mini-mindmap-language')") == language
        assert font_name in ui.script("return getComputedStyle(document.documentElement).fontFamily")
        ui.click('.settings-nav [data-section="Appearance"]')
        for index, theme in [(1, 'default'), (2, 'slate'), (3, 'midnight')]:
            ui.click('.settings-choice summary')
            ui.click(f'.settings-choice[open] .settings-options button:nth-child({index})')
            wait_for(lambda: ui.script("return document.querySelector('main').dataset.theme") == theme, f'{language} {theme} theme')
            check_controls(ui)
            assert ui.script("return [...document.querySelectorAll('.settings-dialog button,.settings-dialog summary')].every(el=>el.scrollWidth<=el.clientWidth+1)"), f'{language} settings overflow'
        ui.click('.settings-actions button:last-child')
        for trigger in ['.file-trigger', '.layout-trigger']:
            ui.click(trigger)
            assert ui.script("return document.querySelectorAll('.workspace-panel').length===1 && [...document.querySelectorAll('.menu-actions button')].every(el=>el.scrollWidth<=el.clientWidth+1)"), f'{language} menu overflow'
            if trigger == '.file-trigger':
                assert file_label in ui.script("return document.querySelector('.file-panel').getAttribute('aria-label')")
                for section in ['import', 'export']:
                    ui.click(f'.file-actions .{section}-trigger')
                    assert ui.script("return document.querySelectorAll('.file-submenu').length===1 && [...document.querySelectorAll('.file-submenu button')].every(el=>el.scrollWidth<=el.clientWidth+1)"), f'{language} {section} overflow'
                ui.press_key('\ue00c')
            ui.press_key('\ue00c')
        assert ui.values() == contents, 'changing UI language translated document content'
        wait_for(lambda: ui.script("const raw=sessionStorage.getItem('recovery'); if(!raw) return false; const doc=JSON.parse(raw), root=doc.tree || doc.tabs[doc.active].tree, texts=[]; const walk=node=>{texts.push(node.text); node.children.forEach(walk);}; walk(root); return root.template==='midnight' && JSON.stringify(texts)===JSON.stringify(arguments[0])", contents), 'complete localized recovery snapshot')
        request(ui.api + '/refresh', {})
        wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == recovery_title, f'{language} recovery dialog after restart')
        ui.click('.close-tab-actions .confirm-action')
        wait_for(lambda: ui.values() == contents, f'{language} document restored')
        assert ui.script("return document.documentElement.lang") == language
        assert ui.script("return localStorage.getItem('mini-mindmap-language')") == language

    # Overlapping summaries and summary descendants cannot be grouped again.
