import base64
import json

from .browser import request, topic, wait_for


def load_presentation_map(ui, fixture):
    # The outgoing workspace can still clear its recovery draft before refresh.
    ui.script("""localStorage.setItem('mini-mindmap-language','en');
        const fixture=arguments[0];
        window.addEventListener('pagehide', () => sessionStorage.setItem('recovery',fixture), {once:true})""", json.dumps(fixture))
    request(ui.api + '/refresh', {})
    ui.click('.close-tab-actions .confirm-action')


def presentation(ui):
    fixture = {'format': 'mini-mindmap', 'version': 4, 'type': 'map',
               'tree': topic('root', layout='mindmap', template='midnight', notes='Introduction',
                   link={'url': 'https://example.com/root'}, children=[
                   topic('first', children=[topic('detail', notes='private note'), topic('another')]),
                   topic('summary'), topic('second', side='left', collapsed=True, children=[topic('hidden')])],
                   summaries=[{'key': 'summary', 'topics': ['detail', 'another']}],
                   relations=[{'relKey': 'rel1', 'from': 'detail', 'to': 'second', 'label': 'link'}]),
               'floatingTopics': [{'tree': topic('extra'), 'x': -90, 'y': -110}]}
    load_presentation_map(ui, fixture)
    wait_for(lambda: 'detail' in ui.values(), 'presentation map')
    ui.motion('reduce')
    ui.click('.quick-save')
    wait_for(lambda: ui.saved_tree().get('key') == 'root' and not ui.script("return !!document.querySelector('.tab-dirty')"), 'clean map')
    ui.click('[aria-label="Zoom In"]')
    ui.click('[data-drop-key=second]')
    editor = "return [document.querySelector('.map').style.transform,document.querySelector('.node.selected')?.dataset.dropKey,__miniTest.saved]"
    before = ui.script(editor)
    assert before[1] == 'second'
    ui.script("""for(const opts of [{isComposing:true},{keyCode:229},{repeat:true}])
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'F5',cancelable:true,...opts}))""")
    assert not ui.script("return !!document.querySelector('.presentation')")

    def focused(key):
        return ui.script("return document.querySelector('.presentation .selected')?.dataset.dropKey===arguments[0]", key)

    # Shift+F5 presents directly from the selected topic.
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'F5',shiftKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.presentation[open]')"), 'presentation from selection')
    assert focused('second'), 'Shift+F5 starts on selected topic'
    ui.press_key('\ue00c')
    wait_for(lambda: not ui.script("return !!document.querySelector('.presentation')"), 'exit Shift+F5 presentation')

    ui.press_key('\ue035')  # F5
    wait_for(lambda: ui.script("return !!document.querySelector('.presentation[open]')"), 'presentation')
    assert ui.script("""const d=document.querySelector('.presentation'), r=d.getBoundingClientRect();
        return d.dataset.template==='midnight' && r.width===innerWidth && r.height===innerHeight &&
        !d.querySelector('[data-drop-key=hidden]') &&
        !d.querySelector('.topic-note-badge[title]') &&
        [...d.querySelectorAll('.node textarea')].every(el=>el.closest('[inert]'))""")
    ui.click('.presentation [data-drop-key=root] .topic-note-badge')
    assert ui.script("return document.querySelector('.presentation-note-body').innerText==='Introduction'")
    ui.press_key('n')
    ui.click('.presentation [data-drop-key=root] .open-link')
    wait_for(lambda: ui.script("return document.querySelector('.confirm-detail')?.innerText==='https://example.com/root'"), 'root link confirmation')
    ui.click('.close-tab-actions button:first-child')
    assert not ui.script("return !!document.querySelector('.presentation.focused')")

    ui.press_key('\ue014')  # Right -> first
    assert focused('first'), 'visual DFS starts at first right branch'
    assert ui.script("return document.activeElement.matches('.presentation .selected')"), 'keyboard focus follows the camera'
    assert ui.script("return document.querySelector('.presentation-progress')?.textContent?.trim()") == '1 / 6'
    assert ui.script("return document.querySelector('.presentation-breadcrumbs')?.textContent?.includes('first')")
    assert ui.script("""const d=document.querySelector('.presentation');
        return d.querySelectorAll('.presentation-topic').length===3 &&
        d.querySelector('.presentation-lines').getAttribute('d').split('M').length===4 &&
        !d.querySelector('.presentation-stage').getAnimations().length &&
        getComputedStyle(d.querySelector('[data-drop-key=second]')).opacity < .5""")

    # Progressive reveal (R): reveals direct children one by one before moving to child focus.
    ui.press_key('r')
    assert ui.script("return document.querySelector('.presentation-topic') && document.querySelectorAll('.presentation .presentation-topic').length===1")
    ui.press_key('\ue014')  # reveal child 1
    assert focused('first') and ui.script("return document.querySelectorAll('.presentation .presentation-topic').length===2")
    ui.press_key('\ue014')  # reveal child 2
    assert focused('first') and ui.script("return document.querySelectorAll('.presentation .presentation-topic').length===3")
    ui.press_key('\ue014')  # advance to detail
    assert focused('detail')
    ui.press_key('r')  # turn off progressive reveal

    # Direct relation highlights and speaker note card opens via N.
    assert ui.script("return document.querySelectorAll('.presentation .relation-layer > g.presentation-relation').length===1")
    ui.press_key('n')
    assert ui.script("return document.querySelector('.presentation-note')?.textContent?.includes('private note')")
    ui.press_key('n')
    assert not ui.script("return !!document.querySelector('.presentation-note')")
    ui.press_key('n')
    ui.press_key('?')
    ui.press_key('\ue00c')
    assert ui.script("return !!document.querySelector('.presentation-note') && !document.querySelector('.presentation-help')")
    ui.press_key('\ue00c')
    assert focused('detail') and not ui.script("return !!document.querySelector('.presentation-note')"), 'Escape closes the note before exiting'

    # Sibling navigation & summary bracket highlight
    ui.press_key('\ue015')  # Down -> another
    assert focused('another')
    ui.press_key('\ue014')  # Right -> summary
    assert focused('summary')
    assert ui.script("return !!document.querySelector('.presentation .summary-bracket.presentation-highlight')")
    ui.press_key('\ue014')  # Right -> second
    assert focused('second')
    ui.press_key('\ue00d')  # Space -> extra
    assert focused('extra') and ui.script("return document.querySelector('.presentation [aria-label=\"Next step\"]').disabled")
    ui.press_key('\ue012')  # Left -> second
    assert focused('second'), 'arrow keys still work after reaching the last topic'

    # Quick-jump outline search (O), shortcuts overlay (?), laser (L), blank screen (B), fullscreen (F), manual zoom (+/- / 0)
    ui.press_key('o')
    wait_for(lambda: ui.script("return !!document.querySelector('.presentation-outline input')"), 'outline drawer')
    ui.keys('.presentation-outline input', 'private\ue007')
    assert focused('detail') and not ui.script("return !!document.querySelector('.presentation-outline')")
    ui.press_key('?')
    assert ui.script("return !!document.querySelector('.presentation-help')")
    ui.press_key('\ue00c')  # Esc closes help without exiting presentation
    assert ui.script("return !!document.querySelector('.presentation[open]') && !document.querySelector('.presentation-help')")
    ui.press_key('?')
    ui.script("document.elementFromPoint(10,10).click()")
    assert focused('detail') and not ui.script("return !!document.querySelector('.presentation-help')"), 'dismissing help keeps the current topic'
    ui.press_key('l')
    assert ui.script("return !!document.querySelector('.presentation.laser-active .presentation-laser')")
    ui.click('.presentation [data-drop-key=detail] .topic-note-badge')
    assert not ui.script("return !!document.querySelector('.presentation-note')"), 'laser keeps notes private'
    ui.script("document.elementFromPoint(10,10).click()")
    assert focused('detail'), 'laser does not navigate'
    ui.drag_points([120, 180, 310, 250])
    assert ui.script("""return !!document.querySelector('.presentation-ink path') &&
        !document.querySelector('.presentation-pulse,.presentation.manual-view')"""), 'draw without panning or pulsing in reduced motion'
    right_click = {"actions": [{"type": "pointer", "id": "mouse", "actions": [
        {"type": "pointerDown", "button": 2}, {"type": "pointerUp", "button": 2}]}]}
    request(ui.api + '/actions', right_click)
    assert focused('detail') and not ui.script("return !!document.querySelector('.presentation-laser,.presentation-ink,.presentation-note,.context')"), 'right-click clears ink and exits only the laser'
    assert ui.script("return document.activeElement.matches('.presentation .selected')")
    request(ui.api + '/actions', right_click)
    assert focused('detail'), 'right-click in ordinary navigation stays in the presentation'
    ui.click('.presentation [data-drop-key=detail] .topic-note-badge')
    assert ui.script("return !!document.querySelector('.presentation-note')"), 'first click after right-click works normally'
    ui.press_key('\ue00c')
    ui.press_key('l')
    assert ui.script("return !!document.querySelector('.presentation-laser') && !document.querySelector('.presentation-ink path')"), 'the next laser session starts empty'
    ui.press_key('l')
    assert not ui.script("return !!document.querySelector('.presentation-laser')")
    ui.press_key('b')
    assert ui.script("return !!document.querySelector('.presentation-curtain.black')")
    ui.press_key('\ue00c')  # Esc dismisses curtain without exiting presentation
    assert ui.script("return !!document.querySelector('.presentation[open]') && !document.querySelector('.presentation-curtain')")
    ui.press_key('f')
    wait_for(lambda: ui.script("return __miniTest.fullscreen === true"), 'fullscreen enabled')
    before_zoom = ui.script("return document.querySelector('.presentation-stage').style.transform")
    ui.press_key('=')
    assert ui.script("return document.querySelector('.presentation-stage').style.transform") != before_zoom
    assert not ui.script("return document.querySelector('.presentation [aria-label=\"Reset view\"]').disabled")
    ui.press_key('0')
    assert ui.script("return document.querySelector('.presentation [aria-label=\"Reset view\"]').disabled")
    ui.press_key('=')
    ui.click('.presentation [aria-label="Reset view"]')
    assert ui.script("return document.activeElement.matches('.presentation .selected')"), 'reset returns keyboard focus'
    ui.press_key('\ue014')
    assert focused('another'), 'arrows still work after clicking Reset view'
    ui.press_key('\ue012')
    assert focused('detail')

    ui.press_key('\ue017')  # Delete
    ui.script("""for(const key of ['s','z','t','f']) document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true}));
        const data=new DataTransfer(); data.setData('text/plain','# pasted');
        document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true}))""")
    ui.click('.presentation [aria-label="Show overview"]')
    ui.click('.presentation [data-drop-key=extra]')
    assert focused('extra')
    ui.script("document.elementFromPoint(10,10).click()")
    assert not ui.script("return !!document.querySelector('.presentation.focused')")
    ui.press_key('\ue00c')
    wait_for(lambda: ui.script("return __miniTest.fullscreen === false"), 'fullscreen restored on exit')
    presentation_fullscreen(ui)
    assert not ui.script("return !!document.querySelector('.presentation,.find-bar,.tab-dirty,.topic-inspector')")
    assert ui.script(editor) == before
    assert ui.script("return document.querySelector('[aria-label=Undo]').disabled && document.querySelectorAll('.tab').length===1")
    ui.motion('no-preference')
    ui.click('.present-trigger')
    ui.click('.presentation [aria-label="Next step"]')
    assert focused('first')
    assert ui.script("return document.querySelector('.presentation-stage').getAnimations().length===1")
    presentation_laser(ui)
    ui.click('.presentation [aria-label="Exit presentation"]')
    assert ui.script("return document.activeElement.matches('.present-trigger')")
    assert ui.script(editor) == before
    ui.script("window.__miniTest.pendingText=new Promise(resolve=>window.__miniTest.releaseText=resolve)")
    ui.file_command('Import', 'Paste outline as tab')
    ui.click('.present-trigger')
    ui.script("window.__miniTest.releaseText('# Late outline'); delete window.__miniTest.pendingText")
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('paste the outline again')"), 'presentation cancels a late paste')
    ui.press_key('\ue00c')
    assert ui.script(editor) == before
    presentation_wide_map(ui)


def presentation_laser(ui):
    wait_for(lambda: ui.script("return !document.querySelector('.presentation-stage').getAnimations().length"), 'camera at rest')
    ui.click('.presentation-controls [aria-label="Laser pointer"]')
    ui.drag_points([120, 180, 122, 181])
    assert ui.script("return !!document.querySelector('.presentation-pulse') && !document.querySelector('.presentation-ink path')"), 'small movements count as a click'
    wait_for(lambda: ui.script("return !document.querySelector('.presentation-pulse')"), 'pulse fades')
    ui.drag_points([120, 180, 310, 250])
    assert ui.script("""const path=document.querySelector('.presentation-ink path');
        const start=path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
        return Math.abs(start.x-120)<1 && Math.abs(start.y-180)<1 &&
            path.getTotalLength()>190 && !document.querySelector('.presentation-pulse')"""), 'stroke starts under the pointer'
    ui.drag_points([310, 250, 160, 300])
    assert ui.script("""const ink=document.querySelector('.presentation-ink');
        return ink.childElementCount===2 && !ink.getAnimations({subtree:true}).length &&
            getComputedStyle(ink).opacity==='1'"""), 'strokes stay visible without a fade'
    width = "return document.querySelector('.presentation-ink path').getBoundingClientRect().width"
    before_zoom = ui.script(width)
    ui.press_key('=')
    assert ui.script(width) > before_zoom and ui.script("""const path=document.querySelector('.presentation-ink path');
        return getComputedStyle(path).vectorEffect==='non-scaling-stroke'"""), 'strokes zoom with the map at a constant line weight'
    ui.press_key('?')
    ui.press_key('\ue00c')
    ui.press_key('\ue014')
    wait_for(lambda: ui.script("""const stage=document.querySelector('.presentation-stage');
        return !stage.getAnimations().length && getComputedStyle(document.querySelector('.presentation-ink')).transform===
            getComputedStyle(stage).transform"""), 'ink follows the camera to the next topic')
    assert ui.script("""const ink=document.querySelector('.presentation-ink');
        return !!document.querySelector('.presentation .selected[data-drop-key=detail]') &&
            getComputedStyle(ink).visibility==='visible' && ink.childElementCount===2"""), 'help and topic changes keep all strokes'
    request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "actions": [
        {"type": "pointerMove", "duration": 0, "x": 80, "y": 200}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": 100, "x": 160, "y": 220}]}]})
    ui.press_key('l')
    request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "actions": [
        {"type": "pointerUp", "button": 0}]}]})
    assert ui.script("""return !!document.querySelector('.presentation .selected[data-drop-key=detail]') &&
        !document.querySelector('.presentation-ink')"""), 'leaving the laser mid-stroke clears ink without navigating'
    ui.script("document.elementFromPoint(10,10).click()")
    assert not ui.script("return !!document.querySelector('.presentation.focused')")


def presentation_wide_map(ui):
    branch = topic('wide', children=[topic(f'item-{i}') for i in range(150)])
    fixture = {'format': 'mini-mindmap', 'version': 4, 'type': 'map', 'tree': topic('root', children=[branch])}
    load_presentation_map(ui, fixture)
    wait_for(lambda: 'item-149' in ui.values(), 'wide map')
    ui.motion('reduce')
    ui.press_key('\ue035')
    scale = "return new DOMMatrix(getComputedStyle(document.querySelector('.presentation-stage')).transform).a"
    fitted = ui.script(scale)
    ui.press_key('-')
    assert 0 < ui.script(scale) < fitted < .2, 'minus zooms out below the fitted scale'
    ui.press_key('0')
    assert ui.script(scale) == fitted
    ui.script("""const map=document.querySelector('.presentation .map');
        __miniTest.cardLookups=0;
        map.querySelector=function(selector) {
          if (selector.includes('data-drop-key')) __miniTest.cardLookups++;
          return Element.prototype.querySelector.call(this,selector);
        }""")
    ui.press_key('r')
    ui.press_key('\ue014')
    ui.press_key('\ue014')
    assert ui.script("return !!document.querySelector('.presentation-topic[data-drop-key=item-0]')")
    assert ui.script("return __miniTest.cardLookups===0"), 'revealing one child must reuse the presentation card index'
    ui.press_key('o')
    wait_for(lambda: ui.script("return document.activeElement.matches('.presentation-outline input')"), 'outline keyboard focus')
    ui.press_key('\ue013')  # Wrap to the last row.
    assert ui.script("""const list=document.querySelector('.presentation-outline-list'),
        row=list.querySelector('.highlighted'), r=row.getBoundingClientRect(), box=list.getBoundingClientRect();
        return row.innerText==='item-149' && r.top>=box.top && r.bottom<=box.bottom+1"""), 'keyboard cursor stays in view'
    ui.press_key('\ue007')
    assert ui.script("return document.querySelector('.presentation .selected')?.dataset.dropKey==='item-149'")
    ui.press_key('\ue00c')


def presentation_fullscreen(ui):
    ui.script("""const api=window.__TAURI__.window;
        __miniTest.originalWindow=api.getCurrentWindow;
        api.getCurrentWindow=()=>({...__miniTest.originalWindow(), setFullscreen:async value=>{
            if (value) await new Promise(resolve=>__miniTest.finishFullscreen=resolve);
            __miniTest.fullscreen=value;
            if (!value) __miniTest.restored=true;
        }})""")
    ui.click('.present-trigger')
    ui.press_key('f')
    wait_for(lambda: ui.script("return !!__miniTest.finishFullscreen"), 'pending fullscreen request')
    ui.press_key('\ue00c')
    ui.script("__miniTest.finishFullscreen()")
    wait_for(lambda: ui.script("return __miniTest.restored && !__miniTest.fullscreen"), 'restore after late fullscreen request', 2)

    ui.script("""window.__TAURI__.window.getCurrentWindow=()=>({
        ...__miniTest.originalWindow(),isFullscreen:undefined,setFullscreen:undefined})""")
    ui.click('.present-trigger')
    ui.press_key('f')
    wait_for(lambda: ui.script("return document.fullscreenElement===document.documentElement"), 'browser fullscreen')
    ui.press_key('\ue00c')
    wait_for(lambda: ui.script("return !document.fullscreenElement && !document.querySelector('.presentation')"), 'exit browser fullscreen')
    ui.script("window.__TAURI__.window.getCurrentWindow=__miniTest.originalWindow")


def editing(ui):
    wait_for(lambda: ui.values(), 'fresh map canvas')
    ui.script("document.querySelector('.canvas').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:innerWidth-2, clientY:innerHeight-2}))")
    assert ui.script("const r=document.querySelector('.canvas-context').getBoundingClientRect(); return r.right<=innerWidth && r.bottom<=innerHeight")
    assert ui.script("return [...document.querySelectorAll('.canvas-context button')].every(button => button.querySelector('svg.menu-icon[aria-hidden=true]') && button.scrollWidth <= button.clientWidth)")
    ui.click('.canvas-context button:nth-child(3)')
    wait_for(lambda: ui.script("return !!window.__miniTest.clipboard"), 'copy PNG to clipboard')
    assert base64.b64decode(ui.script("return window.__miniTest.clipboard")).startswith(b'\x89PNG\r\n\x1a\n')
    ui.script("document.querySelector('.canvas').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:200, clientY:180}))")
    ui.click('.canvas-context button:nth-child(4)')
    wait_for(lambda: ui.script("return !!document.querySelector('.structure-panel')"), 'outline from canvas menu')
    ui.click('.structure-panel button[aria-label="Close"]')
    ui.motion("reduce")
    ui.click('.file-trigger')
    assert ui.script("return getComputedStyle(document.querySelector('.file-panel')).animationName") == 'none'
    ui.motion("no-preference")
    assert not ui.script("return !!document.querySelector('.top-chrome [aria-label=Export]')")
    ui.hover('.import-trigger')
    wait_for(lambda: ui.script("return !!document.querySelector('.import-panel')"), 'hover opens import')
    ui.hover('.import-panel [aria-label="Paste outline as tab"]', duration=220, pause=300)
    assert ui.script("return !!document.querySelector('.import-panel')"), 'diagonal movement into submenu keeps it open'
    ui.hover('.file-actions [aria-label="Save As…"]')
    wait_for(lambda: ui.script("return !!document.querySelector('.import-trigger[aria-expanded=false]') && !document.querySelector('.file-submenu')"), 'hovering Save As closes only the submenu')
    ui.click('.file-actions [aria-label=Import]')
    assert ui.script("return [...document.querySelectorAll('.import-panel button')].map(b=>b.getAttribute('aria-label'))") == ['Import as tabs…', 'Import XMind…', 'Paste outline as tab']
    ui.press_key('\ue012')  # left
    assert ui.script("return document.activeElement.matches('[aria-label=Import][aria-expanded=false]')")
    ui.press_key('\ue015')  # down
    ui.press_key('\ue014')  # right
    assert ui.script("return getComputedStyle(document.querySelector('.export-panel')).animationName") == 'none'
    assert ui.script("return document.querySelectorAll('.workspace-panel').length === 1 && document.activeElement.matches('.file-panel .export-panel [aria-label=PNG]')")
    assert ui.script("return [...document.querySelectorAll('.export-panel h3')].map(h=>h.textContent)") == ['Current tab','All tabs']
    ui.hover('.file-actions [aria-label=Save]')
    wait_for(lambda: ui.script("return document.activeElement.matches('.export-trigger[aria-expanded=false]')"), 'mouse closes keyboard-opened export without first crossing it')
    ui.press_key('\ue014')
    ui.press_key('\ue013')
    assert ui.script("return document.activeElement.getAttribute('aria-label')") == 'XMind'
    ui.press_key('\ue015')
    ui.press_key('\ue015')
    assert ui.script("return document.activeElement.getAttribute('aria-label')") == 'SVG'
    ui.press_key('\ue00c')
    assert ui.script("return document.activeElement.matches('[aria-label=Export][aria-expanded=false]') && !document.querySelector('.file-submenu')")
    ui.press_key('\ue00c')
    assert not ui.script("return !!document.querySelector('.workspace-panel')")
    assert not ui.script("return !!document.querySelector('.save-trigger,.bottom-bar [role=switch]')")
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'f',altKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return document.activeElement.matches('.file-actions button')"), 'file keyboard shortcut')
    ui.press_key('\ue00c')
    ui.click('.layout-trigger')
    assert ui.script("return document.activeElement.matches('.layout-options button[aria-pressed=true]')")
    ui.click('.layout-trigger')
    assert not ui.script("return !!document.querySelector('.workspace-panel')")
    editor = ".root-node textarea"
    ui.click('.root-node')
    assert ui.script("return document.activeElement?.matches('.root-node') && !document.activeElement.matches('textarea')")
    assert not ui.script("return !!document.querySelector('.drag-handle,.floating-move')")
    ui.click(editor)
    assert ui.script("""const e=new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true,cancelable:true});
              document.querySelector('.root-node textarea').dispatchEvent(e); return !e.defaultPrevented && !document.querySelector('.canvas').classList.contains('pan-ready');""")
    assert ui.script("return document.activeElement===document.querySelector(arguments[0])", editor)
    ui.click(editor)
    assert ui.script("const e=document.querySelector(arguments[0]); return e.selectionStart===e.selectionEnd", editor), 'click should position the editing caret'
    assert ui.script("""const e=document.querySelector(arguments[0]); e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
              const key=new KeyboardEvent('keydown',{key:'Tab',isComposing:true,bubbles:true,cancelable:true}); e.dispatchEvent(key);
              e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})); return !key.defaultPrevented;""", editor), 'IME composition should not trigger node shortcuts'
    assert len(ui.values()) == 1
    ui.keys(editor, "\ue009a\ue000Root 中文")
    ui.keys(editor, '\ue007')
    assert ui.script("return document.activeElement === document.querySelector('.root-node.selected')")
    assert ui.values() == ['Root 中文']
    ui.press_key('\ue007')
    wait_for(lambda: ui.script("return document.activeElement === document.querySelector(arguments[0])", editor), 'root can be edited again')
    ui.script("const data = new DataTransfer(); data.items.add(new File([new Uint8Array(10*1024*1024+1)], 'large.png', {type:'image/png'})); document.querySelector(arguments[0]).dispatchEvent(new ClipboardEvent('paste', {bubbles:true, cancelable:true, clipboardData:data}));", editor)
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('10 MB')"), 'oversized pasted image rejected')
    assert not ui.script("return !!document.querySelector('.root-node img')")
    ui.click('[role=alert] button')
    wait_for(lambda: ui.script("return !!document.querySelector('.tab.active .tab-dirty')"), 'unsaved tab indicator')
    before_shortcuts = ui.values()
    ui.keys(editor, '\ue009+\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1.1', 'Ctrl plus zooms the map from a topic editor')
    ui.keys(editor, '\ue009-\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1', 'Ctrl minus zooms out')
    ui.keys(editor, '\ue009=\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1.1', 'Ctrl equals also zooms in')
    assert ui.script("""const el=document.querySelector(arguments[0]);
              const e=new KeyboardEvent('keydown',{key:'-',code:'NumpadSubtract',ctrlKey:true,bubbles:true,cancelable:true});
              el.dispatchEvent(e); return e.defaultPrevented;""", editor), 'keypad zoom prevents browser zoom'
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1', 'keypad minus zooms out')
    assert ui.values() == before_shortcuts, 'zoom shortcuts must not edit topic text'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'+',ctrlKey:true,altKey:true,bubbles:true,cancelable:true})); window.dispatchEvent(new KeyboardEvent('keydown',{key:'+',ctrlKey:true,isComposing:true,bubbles:true,cancelable:true}))")
    assert ui.script("return document.querySelector('.map').dataset.zoom") == '1'
    ui.keys(editor, "\ue004")
    wait_for(lambda: len(ui.values()) == 2, "new child")
    assert ui.script("return getComputedStyle(document.querySelector('.children')).animationName") == 'branch-reveal'
    ui.motion("reduce")
    assert ui.script("return getComputedStyle(document.querySelector('.children')).animationName") == 'none'
    ui.motion("no-preference")
    ui.keys(".node.selected textarea", "Alpha")
    assert ui.script("""const e=document.activeElement; e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
              const key=new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}); e.dispatchEvent(key);
              e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})); return !key.defaultPrevented && document.activeElement===e;"""), 'IME Enter should leave the editor active'
    assert ui.script("""const e=document.activeElement, key=new KeyboardEvent('keydown',{key:'Enter',keyCode:229,bubbles:true,cancelable:true});
              e.dispatchEvent(key); return !key.defaultPrevented && document.activeElement===e;"""), 'IME keyCode 229 should not finish editing'
    ui.keys(".node.selected textarea", "\ue007")
    assert ui.values() == ['Root 中文', 'Alpha']
    assert ui.script("return document.activeElement === document.querySelector('.node.selected')")
    assert ui.script("""const key=new KeyboardEvent('keydown',{key:'Enter',repeat:true,bubbles:true,cancelable:true});
              document.activeElement.dispatchEvent(key); return key.defaultPrevented;""")
    assert ui.values() == ['Root 中文', 'Alpha'], 'holding Enter must not create siblings'
    ui.press_key('\ue007')
    wait_for(lambda: len(ui.values()) == 3, "new sibling")
    ui.keys(".node.selected textarea", "Beta")
    assert ui.values() == ["Root 中文", "Alpha", "Beta"], ui.values()
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 2, 'Branch curves')
    assert ui.script("return getComputedStyle(document.querySelector('.branch'), '::before').display") == 'none'
    assert abs(float(ui.script("return parseFloat(getComputedStyle(document.querySelector('.branch-layer path')).strokeWidth)")) - 1.5) < .01
    assert request(ui.api + '/execute/async', {"script": """const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{
              const m=document.querySelector('.map'), raw=makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg;
              const holder=document.createElement('div'); holder.style.cssText='position:fixed;left:-10000px'; holder.innerHTML=raw; document.body.appendChild(holder);
              const a=m.querySelector('.branch-layer path'), b=holder.querySelector('svg > g > path'), length=b.getTotalLength();
              const a0=a.getPointAtLength(0), b0=b.getPointAtLength(0);
              const matched=[0,.25,.5,1].every(t=>{const x=a.getPointAtLength(length*t), y=b.getPointAtLength(length*t); return Math.abs((y.x-x.x)-(b0.x-a0.x))<1 && Math.abs((y.y-x.y)-(b0.y-a0.y))<1});
              holder.remove(); done(matched && b.getAttribute('stroke-width')===getComputedStyle(a).strokeWidth); });""", "args": []})
    ui.keys(".node.selected textarea", "\ue009z\ue000")
    wait_for(lambda: "Beta" not in ui.values(), "undo")
    ui.keys(".node.selected textarea", "\ue009\ue008z\ue000")
    wait_for(lambda: "Beta" in ui.values(), "redo")


def dragging(ui):
    ui.script("document.activeElement?.blur()")
    ui.track_node_motion()
    coords = ui.script("""const card = name => [...document.querySelectorAll('.node')].find(el => el.querySelector('textarea')?.value === name);
              const a = card('Alpha').getBoundingClientRect(), b = card('Beta').getBoundingClientRect();
              return [Math.round(a.x + a.width/2), Math.round(a.y + a.height/2), Math.round(b.x + b.width/2), Math.round(b.y + b.height*0.2)];""")
    x1, y1, x2, y2 = coords
    request(ui.api + "/actions", {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": x1, "y": y1}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": 400, "x": x2, "y": y2}, {"type": "pointerUp", "button": 0}]}]})
    wait_for(lambda: ui.parent_of("Alpha") == "Beta", "dragging a topic into another topic")
    assert ui.script("""const card=document.querySelector('.node-row.depth-2 > .node.selected'), canvas=document.querySelector('.canvas');
              const template=canvas.dataset.template, size=[card.offsetWidth,card.offsetHeight];
              try {
                for(const theme of ['default','slate','midnight']) {
                  canvas.dataset.template=theme;
                  if(parseFloat(getComputedStyle(card).borderRadius)<=0 || getComputedStyle(card).outlineStyle==='none') return false;
                }
                card.classList.remove('selected');
                return parseFloat(getComputedStyle(card).borderRadius)>0 && card.offsetWidth===size[0] && card.offsetHeight===size[1];
              } finally { canvas.dataset.template=template; card.classList.add('selected'); }"""), 'rounded selection in all themes without resizing topics'
    assert ui.script("return window.__nodeMotionCalls") > 0, 'ordinary text moves should still animate'
    wait_for(lambda: ui.script("""const p=document.querySelector('.branch-layer path'), a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha');
              const m=document.querySelector('.map'), z=Number(m.dataset.zoom), r=a.getBoundingClientRect(), origin=m.getBoundingClientRect(), end=p.getPointAtLength(p.getTotalLength());
              return Math.abs(end.x-(r.left-origin.left)/z)<2 && Math.abs(end.y-(r.top+r.height/2-origin.top)/z)<2;"""), 'curve follows the moved topic')
    wait_for(lambda: not ui.script("return document.querySelector('.map').getAnimations({subtree:true}).some(a=>a.id==='node-move' && a.playState==='running')"), 'topic movement settles')
    previous_end = ui.script("const p=document.querySelector('.branch-layer path'); return p.getPointAtLength(p.getTotalLength()).x")
    ui.script("""const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha');
              window.__branchMotion=card.animate([{transform:'translate(0,0)'},{transform:'translate(24px,12px)'}],{duration:400});
              window.__branchMotion.id='node-move'; document.querySelector('.map').dispatchEvent(new Event('floatingmove'));""")
    wait_for(lambda: ui.script("""const p=document.querySelector('.branch-layer path'), a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha');
              const m=document.querySelector('.map'), z=Number(m.dataset.zoom), r=a.getBoundingClientRect(), origin=m.getBoundingClientRect(), end=p.getPointAtLength(p.getTotalLength());
              return Math.abs(end.x-arguments[0])>4 && Math.abs(end.x-(r.left-origin.left)/z)<2 && Math.abs(end.y-(r.top+r.height/2-origin.top)/z)<2;""", previous_end), 'curve follows an animating topic')
    ui.script("window.__branchMotion.cancel(); document.querySelector('.map').dispatchEvent(new Event('floatingmove'))")
    styles = ui.script("""const card = name => [...document.querySelectorAll('.node')].find(el => el.querySelector('textarea')?.value === name);
              return ['Root 中文', 'Beta', 'Alpha'].map(name => { const s=getComputedStyle(card(name)); return [s.borderTopWidth, s.borderBottomWidth, s.backgroundColor, s.fontSize]; });""")
    assert all(top == bottom and float(top[:-2]) > 0 for top, bottom, _, _ in styles), styles
    assert [item[2] for item in styles] == ['rgb(24, 24, 27)', 'rgb(255, 255, 255)', 'rgb(244, 244, 245)'], styles
    assert [item[3] for item in styles] == ['22px', '16px', '13.5px'], styles
    ui.keys(".node.selected textarea", "\ue009z\ue000")
    wait_for(lambda: ui.parent_of("Alpha") == "Root 中文", "undoing a drag")

    ui.script("document.activeElement?.blur()")
    coords = ui.script("""const card = name => [...document.querySelectorAll('.node')].find(el => el.querySelector('textarea')?.value === name);
              const a = card('Alpha').getBoundingClientRect(), b = card('Beta').getBoundingClientRect();
              return [Math.round(a.x+a.width/2), Math.round(a.y+a.height/2), Math.round(b.x+b.width/2), Math.floor(b.bottom-1)];""")
    x1, y1, x2, y2 = coords
    request(ui.api + "/actions", {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": x1, "y": y1}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": 400, "x": x2, "y": y2}, {"type": "pointerUp", "button": 0}]}]})
    wait_for(lambda: ui.values() == ['Root 中文', 'Beta', 'Alpha'], 'reorder sibling from target edge')
    ui.keys('.node.selected textarea', '\ue009z\ue000')
    wait_for(lambda: ui.values() == ['Root 中文', 'Alpha', 'Beta'], 'undo sibling reorder')

    ui.script("document.activeElement?.blur()")
    box = ui.script("""const cards=[...document.querySelectorAll('.node')].filter(el => ['Alpha','Beta'].includes(el.querySelector('textarea')?.value)).map(el=>el.getBoundingClientRect());
              return [Math.floor(Math.min(...cards.map(r=>r.left))-4), Math.floor(Math.min(...cards.map(r=>r.top))-4), Math.ceil(Math.max(...cards.map(r=>r.right))+4), Math.ceil(Math.max(...cards.map(r=>r.bottom))+4)];""")
    request(ui.api + '/actions', {"actions": [
        {"type":"pointer", "id":"mouse", "parameters":{"pointerType":"mouse"}, "actions":[{"type":"pointerMove","duration":0,"x":box[0],"y":box[1]},{"type":"pointerDown","button":0},{"type":"pointerMove","duration":300,"x":box[2],"y":box[3]},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.script("return document.querySelectorAll('.node.selected').length") == 2, 'marquee selected two topics')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.values() == ['Root 中文'], 'delete selected topics')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.values() == ['Root 中文', 'Alpha', 'Beta'], 'undo batch deletion')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.values() == ['Root 中文'], 'redo batch deletion')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.values() == ['Root 中文', 'Alpha', 'Beta'], 'restore topics for group drag')
    box = ui.script("""const cards=[...document.querySelectorAll('.node')].filter(el => ['Alpha','Beta'].includes(el.querySelector('textarea')?.value)).map(el=>el.getBoundingClientRect());
              return [Math.floor(Math.min(...cards.map(r=>r.left))-4), Math.floor(Math.min(...cards.map(r=>r.top))-4), Math.ceil(Math.max(...cards.map(r=>r.right))+4), Math.ceil(Math.max(...cards.map(r=>r.bottom))+4)];""")
    request(ui.api + '/actions', {"actions": [
        {"type":"pointer", "id":"mouse", "parameters":{"pointerType":"mouse"}, "actions":[{"type":"pointerMove","duration":0,"x":box[0],"y":box[1]},{"type":"pointerDown","button":0},{"type":"pointerMove","duration":300,"x":box[2],"y":box[3]},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.script("return document.querySelectorAll('.node.selected').length") == 2, 'reselect topics after deletion undo')
    point = ui.script("const r=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]")
    request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[
        {"type":"pointerMove","duration":0,"x":point[0],"y":point[1]},{"type":"pointerDown","button":0},
        {"type":"pointerMove","duration":350,"x":50,"y":ui.script('return window.innerHeight-80')},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.script("return document.querySelectorAll('.floating-topic').length") == 2, 'dragged both selected topics')
    assert ui.script("const s=getComputedStyle(document.querySelector('.floating-topic .root-node')); return [s.backgroundColor,s.color,parseFloat(s.borderTopWidth)>0,s.fontSize]") == ['rgb(49, 46, 129)', 'rgb(255, 255, 255)', True, '16px']
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))")
    wait_for(lambda: not ui.script("return !!document.querySelector('.floating-topic')") and len(ui.values()) == 3, 'undo group drag')

    # Select non-root topics individually and create a persistent summary through the context menu.
    ui.script("document.querySelector('.root-node').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}))")
    for name in ['Alpha', 'Beta']:
        ui.script("const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value===arguments[0]); card.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,ctrlKey:true}))", name)
        wait_for(lambda: ui.script("return document.querySelectorAll('.node.selected').length") >= (1 if name == 'Alpha' else 2), 'control-click selection')
    ui.script("const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha'); card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))")
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.context-actions button')].some(el=>el.textContent.includes('Add summary'))"), 'summary context action')
    assert ui.script("return [...document.querySelectorAll('.context button')].map(el=>el.textContent.trim())") == ['Add summary', 'Delete']
    assert not ui.script("return !!document.querySelector('.context .context-section, .context select')")
    ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')).click()")
    wait_for(lambda: ui.script("return !!document.querySelector('.summary-node textarea')"), 'summary bracket')
    assert ui.script("const s=getComputedStyle(document.querySelector('.summary-node > .node-row > .node')), b=getComputedStyle(document.querySelector('.summary-bracket')); return [s.backgroundColor,s.color,b.borderRightColor,parseFloat(b.borderRightWidth)>0]") == ['rgb(15, 118, 110)', 'rgb(255, 255, 255)', 'rgb(20, 184, 166)', True]
    ui.keys('.summary-node textarea', '\ue009a\ue000Project summary')
    wait_for(lambda: ui.script("return document.querySelector('.summary-node textarea').value") == 'Project summary', 'summary editing')
    assert ui.script("return document.querySelector('.summary-node > .node-row').classList.contains('depth-1')")
    before = ui.values()
    ui.keys('.summary-node textarea', '\ue007')
    assert ui.values() == before, 'Enter in the summary editor must not add a sibling'
    assert ui.script("return document.activeElement === document.querySelector('.summary-node > .node-row > .node.selected')")
    assert ui.script("""const card=document.querySelector('.summary-node > .node-row > .node'); card.focus();
              const event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); card.dispatchEvent(event); return event.defaultPrevented;""")
    assert ui.values() == before, 'Enter on the summary card must not add a sibling'
    assert ui.script("return document.querySelector('.map-tools [aria-label=\"Add Sibling Topic\"]').disabled")
    point = ui.script("const r=document.querySelector('.summary-node > .node-row > .node').getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2),50,window.innerHeight-80]")
    ui.drag_points(point)
    assert ui.values() == before and ui.script("return !!document.querySelector('.summary-bracket') && !document.querySelector('.floating-topic')"), 'dragging a summary title must preserve its summary'
    ui.click('.root-node')
    ui.click('.summary-node > .node-row > .node')
    assert ui.script("return document.querySelector('.summary-node > .node-row > .node').classList.contains('selected')"), 'summary titles remain selectable'
    ui.script("document.querySelector('.root-node').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}))")
    for name in ['Alpha', 'Project summary']:
        ui.script("const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value===arguments[0]); card.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,ctrlKey:true}))", name)
        wait_for(lambda: ui.script("return [...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value===arguments[0]).classList.contains('selected')", name), 'select summary drag group')
    point = ui.script("const r=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2),50,window.innerHeight-80]")
    ui.drag_points(point)
    assert ui.values() == before and ui.script("return !!document.querySelector('.summary-bracket') && !document.querySelector('.floating-topic')"), 'a group containing a summary title must not be dragged'
    ui.click('.root-node')
    ui.click('.summary-node > .node-row > .node')
    ui.keys('.summary-node textarea', '\ue004')
    wait_for(lambda: ui.script("return document.querySelectorAll('.summary-node .node').length") == 2, 'summary child topic')
    ui.keys('.summary-node .node.selected textarea', 'Summary child')
    ui.script("const card=document.querySelector('.summary-node > .node-row > .node'); card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))")
    ui.click('.context .format-buttons button[aria-label="Bold"]')
    wait_for(lambda: ui.script("return getComputedStyle(document.querySelector('.summary-node > .node-row > .node .node-text')).fontWeight") in ['700', 'bold'], 'summary topic formatting')
    ui.script("""const e=document.querySelector('.summary-node > .node-row > .node textarea'); e.focus();
              const raw=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR7AAAAAASUVORK5CYII=');
              const data=new DataTransfer(); data.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))], 'test.png', {type:'image/png'}));
              e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));""")
    wait_for(lambda: ui.script("return !!document.querySelector('.summary-node > .node-row > .node img')"), 'summary topic image')
    ui.script("const card=document.querySelector('.summary-node > .node-row > .node'); card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))")
    ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Create connection')).click()")
    ui.script("document.querySelector('.root-node').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-hit')"), 'summary topic connection')
    wait_for(lambda: ui.script("const d=JSON.parse(sessionStorage.getItem('recovery')||'null'); return !!d?.tree?.summaries?.length && !!d.tree.relations?.length"), 'summary recovery data')
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'summary recovery prompt')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return !!document.querySelector('.summary-node > .node-row > .node img') && !!document.querySelector('.relation-hit')"), 'restored summary image and connection')
    assert ui.script("const b=document.querySelector('.summary-bracket').getBoundingClientRect(), cards=[...document.querySelectorAll('.node')].filter(el=>['Alpha','Beta'].includes(el.querySelector('textarea')?.value)).map(el=>el.getBoundingClientRect()); return b.top<=Math.min(...cards.map(r=>r.top))+2 && b.bottom>=Math.max(...cards.map(r=>r.bottom))-2 && b.left>=Math.max(...cards.map(r=>r.right))")
    assert ui.script("return document.querySelector('.summary-delete').title") == 'Delete summary, its child topics, and their connections'
    ordinary_outlines = ui.script("return [...document.querySelectorAll('.node')].filter(n=>['Alpha','Beta'].includes(n.querySelector('textarea')?.value)).map(n=>getComputedStyle(n).outlineColor)")
    point = ui.script("const r=document.querySelector('.summary-delete').getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]")
    request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": point[0], "y": point[1]}]}]})
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.summary-node .node')].every(n=>getComputedStyle(n).outlineColor==='rgb(211, 76, 67)')"), 'summary deletion preview')
    assert ui.script("return document.querySelectorAll('.summary-node .node').length") == 2
    assert ui.script("return getComputedStyle(document.querySelector('.summary-node .node')).animationName") == 'summary-delete-preview'
    assert ui.script("return getComputedStyle(document.querySelector('.summary-bracket')).filter") != 'none'
    assert ui.script("return [...document.querySelectorAll('.node')].filter(n=>['Alpha','Beta'].includes(n.querySelector('textarea')?.value)).map(n=>getComputedStyle(n).outlineColor)") == ordinary_outlines
    assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{const m=document.querySelector('.map'), raw=makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg, svg=new DOMParser().parseFromString(raw,'image/svg+xml'); done(raw.includes('Project summary') && raw.includes('Summary child') && [...svg.querySelectorAll('path')].some(p=>p.getAttribute('stroke')==='rgb(20, 184, 166)' && Number(p.getAttribute('stroke-width'))===parseFloat(getComputedStyle(m.querySelector('.summary-bracket')).borderRightWidth)));});", "args": []})
    request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": 20, "y": 80}]}]})
    wait_for(lambda: ui.script("return document.querySelector('.summary-node .node').getAnimations().every(a=>a.playState!=='running')"), 'summary preview clears')
    ui.motion("reduce")
    ui.script("document.querySelector('.summary-delete').focus()")
    ui.press_key('\ue004')
    request(ui.api + '/actions', {"actions": [{"type": "key", "id": "keyboard", "actions": [
        {"type": "keyDown", "value": '\ue008'}, {"type": "keyDown", "value": '\ue004'},
        {"type": "keyUp", "value": '\ue004'}, {"type": "keyUp", "value": '\ue008'}]}]})
    assert ui.script("return document.activeElement===document.querySelector('.summary-delete') && document.activeElement.matches(':focus-visible')")
    assert ui.script("const s=getComputedStyle(document.querySelector('.summary-node .node')); return [s.outlineColor,s.animationName]") == ['rgb(211, 76, 67)', 'none']
    ui.script("document.querySelector('.summary-delete').blur()")
    ui.motion("no-preference")
    ui.track_node_motion()
    points = ui.script("""const a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height*0.25),50,window.innerHeight-80];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.floating-topic > .node-row > .node textarea')].some(el=>el.value==='Alpha')"), 'detach a summarized topic')
    assert ui.script("return window.__nodeMotionCalls") == 0, 'moving a summarized topic should not animate'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.parent_of('Alpha') == 'Root 中文', 'undo detaching a summarized topic')
    ui.track_node_motion()
    points = ui.script("""const card=name=>[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value===name);
              const a=card('Alpha').getBoundingClientRect(), b=card('Project summary').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)];""")
    ui.drag_points(points)
    wait_for(lambda: ui.parent_of('Alpha') == 'Project summary', 'move text into summary')
    assert ui.script("return window.__nodeMotionCalls") == 0, 'moving into a summary should not animate'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.parent_of('Alpha') == 'Root 中文', 'undo moving text into summary')
    ui.track_node_motion()
    points = ui.script("""const a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Summary child').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),50,window.innerHeight-80];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.floating-topic > .node-row > .node textarea')].some(el=>el.value==='Summary child')"), 'move text out of summary')
    assert ui.script("return window.__nodeMotionCalls") == 0, 'moving out of a summary should not animate'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.parent_of('Summary child') == 'Project summary', 'undo moving text out of summary')
    ui.script("""const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha');
              window.__summaryStart=card.getBoundingClientRect().right;
              window.__summaryAnimation=card.animate([{transform:'translateX(0px)'},{transform:'translateX(100px)'}],{duration:2000,fill:'forwards'});
              window.__summaryAnimation.id='node-move'; document.querySelector('.map').dispatchEvent(new Event('floatingmove'));""")
    wait_for(lambda: ui.script("const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha'); return card.getBoundingClientRect().right-window.__summaryStart>30"), 'summary member animation')
    wait_for(lambda: ui.script("const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha'); return document.querySelector('.summary-bracket').getBoundingClientRect().left>=card.getBoundingClientRect().right+10"), 'summary bracket follows animated topic')
    ui.script("window.__summaryAnimation.cancel(); document.querySelector('.map').dispatchEvent(new Event('floatingmove'))")
    ui.script("""const e=[...document.querySelectorAll('.node textarea')].find(el=>el.value==='Alpha'); e.focus();
              const raw=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR7AAAAAASUVORK5CYII=');
              const data=new DataTransfer(); data.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))], 'test.png', {type:'image/png'}));
              e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));""")
    wait_for(lambda: ui.script("return !![...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha')?.querySelector('img')"), 'grouped topic image')
    points = ui.script("""const card=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha');
              const a=card.querySelector('img').getBoundingClientRect(), b=document.querySelector('.summary-node > .node-row > .node').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)];""")
    request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[
      {"type":"pointerMove","duration":0,"x":points[0],"y":points[1]},{"type":"pointerDown","button":0},
      {"type":"pointerMove","duration":350,"x":points[2],"y":points[3]},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.parent_of('Alpha') == 'Project summary', 'move grouped image into summary')
    assert ui.script("return !!document.querySelector('.summary-bracket') && !!document.querySelector('.summary-node img')"), 'summary and image remain visible'
    points = ui.script("""const a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Beta').getBoundingClientRect();
              const b=document.querySelector('.summary-node > .node-row > .node').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height*0.25),Math.round(b.x+b.width/2),Math.round(b.y+b.height*0.25)];""")
    request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[
      {"type":"pointerMove","duration":0,"x":points[0],"y":points[1]},{"type":"pointerDown","button":0},
      {"type":"pointerMove","duration":350,"x":points[2],"y":points[3]},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('Keep at least one topic')"), 'last summary member stays outside')
    assert ui.parent_of('Beta') == 'Root 中文' and ui.script("return !!document.querySelector('.summary-bracket')")
    ui.click('[role=alert] button')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.parent_of('Alpha') == 'Root 中文', 'undo grouped image move')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: not ui.script("return !![...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha')?.querySelector('img')"), 'undo grouped topic image')
    ui.click('.summary-delete')
    wait_for(lambda: not ui.script("return !!document.querySelector('.summary-group')"), 'delete summary')
    wait_for(lambda: not ui.script("return !!document.querySelector('.relation-hit')"), 'delete summary removes its connection')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return document.querySelector('.summary-node textarea')?.value") == 'Project summary', 'undo summary deletion')
    assert ui.script("return [...document.querySelectorAll('.summary-node textarea')].some(el=>el.value.includes('Summary child'))")
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: not ui.script("return !!document.querySelector('.summary-group')"), 'redo summary deletion')

    ui.script("""const e=[...document.querySelectorAll('.node textarea')].find(el=>el.value==='Alpha'); e.focus();
              const canvas=document.createElement('canvas'); canvas.width=240; canvas.height=160;
              const raw=atob(canvas.toDataURL('image/png').split(',')[1]);
              const data=new DataTransfer(); data.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))], 'test.png', {type:'image/png'}));
              e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));""")
    wait_for(lambda: ui.script("const img=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha')?.querySelector('img'); return img?.complete && img.naturalWidth===240"), 'pasted topic image')
    ui.script("document.activeElement?.blur()")
    image_point = ui.script("const img=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').querySelector('img'); const r=img.getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]")
    request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[{"type":"pointerMove","duration":0,"x":image_point[0],"y":image_point[1]},{"type":"pointerDown","button":0},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.script("return !!document.querySelector('.preview img')"), 'image preview on click')
    ui.click('.overlay')
    before_image = ui.script("const r=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').querySelector('img').getBoundingClientRect(); return [r.width,r.height]")
    ui.track_node_motion()
    points = ui.script("""const card=name=>[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value===name);
              const a=card('Alpha').querySelector('img').getBoundingClientRect(), b=card('Beta').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)];""")
    request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[
        {"type":"pointerMove","duration":0,"x":points[0],"y":points[1]},{"type":"pointerDown","button":0},
        {"type":"pointerMove","duration":350,"x":points[2],"y":points[3]},{"type":"pointerUp","button":0}]}]})
    wait_for(lambda: ui.parent_of('Alpha') == 'Beta', 'drag topic from its image')
    assert not ui.script("return !!document.querySelector('.preview')"), 'dragging an image should not open preview'
    assert ui.script("return window.__nodeMotionCalls") == 0, 'image moves should not animate'
    dimensions = ui.script("const img=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha').querySelector('img'), r=img.getBoundingClientRect(); return [img.getAttribute('width'),img.getAttribute('height'),r.width,r.height]")
    assert abs(float(dimensions[0])-before_image[0]) < 0.1 and abs(float(dimensions[1])-before_image[1]) < 0.1 and abs(dimensions[2]-before_image[0]) < 0.1 and abs(dimensions[3]-before_image[1]) < 0.1, dimensions
    ui.track_node_motion()
    points = ui.script("""const a=[...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Beta').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),50,window.innerHeight-80];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.floating-topic > .node-row > .node textarea')].some(el=>el.value==='Beta')"), 'detach branch containing an image')
    assert ui.script("return window.__nodeMotionCalls") == 0, 'moves of a branch containing an image should not animate'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))")
    wait_for(lambda: ui.parent_of('Beta') == 'Root 中文' and ui.parent_of('Alpha') == 'Beta', 'undo image branch drag')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))")
    wait_for(lambda: ui.parent_of('Alpha') == 'Root 中文', 'undo image topic drag')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))")
    wait_for(lambda: not ui.script("return !![...document.querySelectorAll('.node')].find(el=>el.querySelector('textarea')?.value==='Alpha')?.querySelector('img')"), 'undo image paste')

    ui.click('[aria-label="Zoom In"]')
    assert ui.script("return document.querySelector('.zoom-controls output').textContent") == "110%"
    ui.script("const el = [...document.querySelectorAll('.node textarea')].find(x => x.value === 'Alpha').closest('.node'); el.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Create connection')).click()")
    ui.script("const el = [...document.querySelectorAll('.node textarea')].find(x => x.value === 'Beta').closest('.node'); el.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-hit')"), 'connection')
    ui.script("document.querySelector('.relation-hit').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))")
    topic_count = ui.script("return document.querySelectorAll('.node').length")
    assert ui.script("""const e=document.querySelector('.relation-editor');
              const key=new KeyboardEvent('keydown',{key:'Enter',keyCode:229,isComposing:true,bubbles:true,cancelable:true});
              e.dispatchEvent(key); return document.activeElement===e && !key.defaultPrevented;"""), 'IME Enter must not finish connection editing'
    ui.keys('.relation-editor', 'Connection')
    ui.keys('.relation-editor', '\ue007')
    wait_for(lambda: ui.script("return document.querySelector('.relation-label')?.textContent") == 'Connection', 'connection label')
    assert ui.script("return document.querySelectorAll('.node').length") == topic_count, 'connection Enter must not add topics'
    for button, count in [('Zoom Out', 6), ('Zoom In', 10), ('Zoom Out', 4)]:
        for _ in range(count):
            ui.click(f'[aria-label="{button}"]')
        wait_for(lambda: ui.script("""const map=document.querySelector('.map'), z=Number(map.dataset.zoom);
                  return [...map.querySelectorAll('.branch-layer,.relation-layer')].every(svg=>{
                    const m=svg.getScreenCTM(); return m && Math.abs(m.a-z)<.001 && Math.abs(m.d-z)<.001;
                  });"""), 'HTML topics and SVG connections use the same screen scale')
    # Real pointer gestures at 110% zoom: preview, one-step undo/redo, both handles, and Escape.
    ui.script("document.querySelector('.relation-hit').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
    wait_for(lambda: ui.script("return document.querySelectorAll('.relation-controls circle').length") == 2, 'connection handles')


def relations(ui):
    editor = ".root-node textarea"
    def curve_path():
        return ui.script("return document.querySelector('.relation-line').getAttribute('d')")
    def drag_handle(index, dx, dy, cancel=False):
        ui.script("document.querySelector('.relation-hit').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
        wait_for(lambda: ui.script("return document.querySelectorAll('.relation-controls circle').length") == 2, 'selected connection handles')
        x, y = ui.script("const r=document.querySelectorAll('.relation-controls circle')[arguments[0]].getBoundingClientRect(); return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]", index)
        assert ui.script("return document.elementFromPoint(arguments[0],arguments[1])?.matches('.relation-controls circle')", x, y), ui.script("return document.elementFromPoint(arguments[0],arguments[1])?.outerHTML", x, y)
        request(ui.api + '/actions', {"actions": [{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[
            {"type":"pointerMove","duration":0,"x":x,"y":y},{"type":"pointerDown","button":0},
            {"type":"pointerMove","duration":200,"x":x+dx,"y":y+dy}]}]})
        if callable(cancel):
            cancel()
        elif cancel:
            ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))")
        request(ui.api + '/actions', {"actions":[{"type":"pointer","id":"mouse","parameters":{"pointerType":"mouse"},"actions":[{"type":"pointerUp","button":0}]}]})
    initial_curve = curve_path()
    drag_handle(0, -60, -90)
    wait_for(lambda: curve_path() != initial_curve, 'reshaped connection')
    first_curve = curve_path()
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: curve_path() == initial_curve, 'one-step undo of control drag')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: curve_path() == first_curve, 'redo control drag')
    drag_handle(1, 40, -70)
    wait_for(lambda: curve_path() != first_curve, 'target control drag')
    custom_curve = curve_path()
    ui.script("const c=document.querySelector('.relation-controls circle'); c.focus(); c.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: curve_path() != custom_curve, 'keyboard control adjustment')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: curve_path() == custom_curve, 'undo keyboard control adjustment')
    drag_handle(0, -20, -20, cancel=True)
    wait_for(lambda: curve_path() == custom_curve, 'cancel control drag')
    # A save or wheel gesture must observe the document, never the temporary preview.
    drag_handle(0, -20, -20, cancel=lambda: ui.script("document.querySelector('.canvas').dispatchEvent(new WheelEvent('wheel',{deltaY:0,bubbles:true,cancelable:true}))"))
    wait_for(lambda: curve_path() == custom_curve, 'wheel cancels control drag')
    drag_handle(0, -20, -20, cancel=lambda: ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))"))
    wait_for(lambda: curve_path() == first_curve, 'undo interrupts control drag')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: curve_path() == custom_curve, 'interrupted preview created no redo entry')
    # Export bounds must include a curve pulled outside the topic rectangles, but no handles.
    request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{window.__curveExport=makeSvg(document.querySelector('.map'),document.querySelector('.canvas'),Number(document.querySelector('.map').dataset.zoom)); done(true);});", "args": []})
    assert ui.script("return window.__curveExport.svg.includes(arguments[0]) && !window.__curveExport.svg.includes('relation-controls')", custom_curve)
    assert ui.script("const map=document.querySelector('.map'), z=Number(map.dataset.zoom), p=document.querySelector('.relation-line').getBoundingClientRect(), r=map.getBoundingClientRect(); return window.__curveExport.height >= (Math.max(r.bottom,p.bottom)-Math.min(r.top,p.top))/z+63")
    ui.click('[aria-label="Fit Canvas"]')
    wait_for(lambda: ui.script("const p=document.querySelector('.relation-line').getBoundingClientRect(), c=document.querySelector('.canvas').getBoundingClientRect(); return p.left>=c.left && p.right<=c.right && p.top>=c.top && p.bottom<=c.bottom"), 'fit reshaped connection')
    # SVG text bounds measure glyph ink, which need not be centered on the text anchor.
    label_x = ui.script("return Number(document.querySelector('.relation-label').getAttribute('x'))")
    ui.script("document.querySelector('.relation-label').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-editor')"), 'inline connection editor')
    wait_for(lambda: ui.script("""const input=document.querySelector('.relation-editor'), box=input?.closest('foreignObject');
              if (!box) return false;
              const anchor=new DOMPoint(arguments[0],0).matrixTransform(box.getScreenCTM()), r=input.getBoundingClientRect();
              return Math.abs(Number(box.getAttribute('x'))+Number(box.getAttribute('width'))/2-arguments[0])<.01 &&
                Math.abs(r.left+r.width/2-anchor.x)<2;""", label_x), 'connection editor centered on the SVG label anchor')
    ui.keys('.relation-editor', '\ue009a\ue000Temporary')
    ui.keys('.relation-editor', '\ue009z\ue000')
    assert ui.script("return document.querySelector('.relation-editor').value") != 'Temporary'
    assert ui.values() == ['Root 中文', 'Alpha', 'Beta']
    ui.keys('.relation-editor', '\ue00c')
    wait_for(lambda: ui.script("return document.querySelector('.relation-label')?.textContent") == 'Connection', 'cancel connection edit')
    ui.script("document.querySelector('.relation-label').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-editor')"), 'connection editor before close')
    ui.keys('.relation-editor', '\ue009a\ue000Close label')
    ui.script("window.__miniTest.close({preventDefault(){}})")
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'close warns after connection edit')
    ui.click('.close-tab-actions button:first-child')
    wait_for(lambda: ui.script("return document.querySelector('.relation-label')?.textContent") == 'Close label', 'close commits connection label')
    ui.script("document.querySelector('.relation-label').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    wait_for(lambda: ui.script("return document.querySelectorAll('.relation-context button').length") == 2, 'connection context menu')
    assert ui.script("return [...document.querySelectorAll('.relation-context button')].every(button => button.querySelector('svg.menu-icon[aria-hidden=true]'))")
    ui.click('.relation-context button:first-child')
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-editor')"), 'connection context rename')
    ui.keys('.relation-editor', '\ue00c')
    ui.script("document.querySelector('.relation-label').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:300, clientY:300}))")
    ui.click('.relation-context button:last-child')
    wait_for(lambda: not ui.script("return !!document.querySelector('.relation-hit')"), 'connection context delete')
    ui.script("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.relation-hit')"), 'undo connection delete')
    before_pan = ui.script("return document.querySelector('.map').style.transform")
    pan_y = ui.script("return window.innerHeight - 100")
    request(ui.api + "/actions", {"actions": [{"type":"key", "id":"keyboard", "actions":[{"type":"keyDown","value":" "},{"type":"pause","duration":0},{"type":"pause","duration":150},{"type":"keyUp","value":" "}]}, {"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": 30, "y": pan_y}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": 150, "x": 95, "y": pan_y + 25}, {"type": "pointerUp", "button": 0}]}]})
    wait_for(lambda: ui.script("return document.querySelector('.map').style.transform") != before_pan, 'canvas pan')
    before_pan = ui.script("return document.querySelector('.map').style.transform")
    wheel_origin = ui.script("const r=document.querySelector('.map').getBoundingClientRect(); return [r.left,r.top]")
    ui.script("document.querySelector('.canvas').dispatchEvent(new WheelEvent('wheel',{deltaX:35,deltaY:45,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return document.querySelector('.map').style.transform") != before_pan, 'wheel pans canvas')
    wheel_end = ui.script("const r=document.querySelector('.map').getBoundingClientRect(); return [r.left,r.top]")
    assert abs(wheel_end[0] - wheel_origin[0] + 35) < 1 and abs(wheel_end[1] - wheel_origin[1] + 45) < 1, (wheel_origin, wheel_end)
    assert ui.script("const e=new WheelEvent('wheel',{deltaY:2,ctrlKey:true,bubbles:true,cancelable:true}); document.querySelector('.canvas').dispatchEvent(e); return e.defaultPrevented")
    view_one = ui.script("const map = document.querySelector('.map'); return [map.dataset.zoom, map.style.transform]")
    first_tab_values = ui.values()
    ui.click('[aria-label="New tab"]')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 2, "second tab")
    assert ui.script("return document.querySelectorAll('.tab-dirty').length") == 2
    assert ui.script("return document.querySelector('.zoom-controls output').textContent") == '100%'
    ui.click('[aria-label="Zoom Out"]')
    view_two = ui.script("const map = document.querySelector('.map'); return [map.dataset.zoom, map.style.transform]")
    assert view_two[0] != view_one[0]
    ui.click('.tab:first-child .tab-open')
    wait_for(lambda: ui.script("const map = document.querySelector('.map'); return [map.dataset.zoom, map.style.transform]") == view_one, 'restored first tab view')
    assert ui.values() == first_tab_values
    ui.click('.tab:nth-child(2) .tab-open')
    wait_for(lambda: ui.script("const map = document.querySelector('.map'); return [map.dataset.zoom, map.style.transform]") == view_two, 'restored second tab view')
    original_tabs = ui.script("return [...document.querySelectorAll('.tab .tab-open')].map(el => el.textContent)")
    coords = ui.script("const tabs = document.querySelectorAll('.tab'); const a=tabs[0].getBoundingClientRect(), b=tabs[1].getBoundingClientRect(); return [Math.round(a.x+a.width/2), Math.round(a.y+a.height/2), Math.round(b.right-8), Math.round(b.y+b.height/2)]")
    request(ui.api + '/actions', {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": coords[0], "y": coords[1]}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": 400, "x": coords[2], "y": coords[3]}, {"type": "pointerUp", "button": 0}]}]})
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.tab .tab-open')].map(el => el.textContent)") == original_tabs[::-1], 'reordered tabs')
    assert ui.script("return document.querySelector('.tab.active .tab-open').textContent") == original_tabs[1]
    assert ui.script("const map = document.querySelector('.map'); return [map.dataset.zoom, map.style.transform]") == view_two
    ui.keys(editor, '\ue009z\ue000')
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.tab .tab-open')].map(el => el.textContent)") == original_tabs, 'undo tab reorder')
    ui.keys(editor, '\ue009y\ue000')
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.tab .tab-open')].map(el => el.textContent)") == original_tabs[::-1], 'redo tab reorder')
    ui.keys(editor, '\ue009z\ue000')
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.tab .tab-open')].map(el => el.textContent)") == original_tabs, 'restore tab order')
    ui.click('[aria-label="New tab"]')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 3, 'third tab')
    ui.click('.tab.active .tab-close')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 2, 'closed third tab')
    assert request(ui.api + '/execute/async', {"script": "const done = arguments[arguments.length - 1]; requestAnimationFrame(() => requestAnimationFrame(() => done(!document.activeElement?.matches('.tab-open, .tab-close, .new-tab'))));", "args": []})
    ui.click(".tab.active .tab-close")
    wait_for(lambda: ui.script("return document.querySelector('dialog')?.open"), "close confirmation")
    ui.click(".close-tab-actions button")
    assert ui.script("return document.querySelectorAll('.tab').length") == 2
    ui.click(".tab.active .tab-close")
    ui.click(".close-tab-actions .confirm-action")
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 1, "closed tab")
