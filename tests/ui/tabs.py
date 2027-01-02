from io import BytesIO
import base64
import json
import zipfile

from .browser import contrast_ratio, request, topic, wait_for


def navigation(ui):
    def centered(selector):
        return ui.script("""const r=document.querySelector(arguments[0])?.getBoundingClientRect();
                  const c=document.querySelector('.canvas').getBoundingClientRect();
                  return !!r && Math.abs(r.x+r.width/2-c.x-c.width/2)<2 && Math.abs(r.y+r.height/2-c.y-c.height/2)<2""", selector)
    assert centered('.root-node')
    assert ui.script("return document.querySelector('.map-tools [aria-label=\"Undo\"]').disabled")
    fg, bg = ui.script("return [getComputedStyle(document.querySelector('.map-tools button:enabled')).color, getComputedStyle(document.querySelector('.map-tools')).backgroundColor]")
    assert contrast_ratio(fg, bg) >= 4.5
    ui.click('.map-tools [aria-label="Add Child Topic"]')
    ui.keys('.node.selected textarea', 'Target 中文\ue007')
    ui.click('.map-tools [aria-label="Add Sibling Topic"]')
    ui.keys('.node.selected textarea', 'Target two\ue007')
    ui.click('.root-node + .collapse')
    assert ui.values() == ['Central Topic']
    ui.click('.workspace-actions .quick-save')
    wait_for(lambda: not ui.script("return !!document.querySelector('.tab-dirty')"), 'quick save')
    ui.keys('.root-node textarea', '\ue009f\ue000')
    wait_for(lambda: ui.script("return document.activeElement.matches('.find-bar input')"), 'Ctrl+F from editor')
    ui.keys('.find-bar input', 'target')
    assert ui.script("return document.querySelector('.find-bar output').textContent") == '2'
    assert not ui.script("return !!document.querySelector('.tab-dirty')"), 'typing a query must not expand or edit'
    ui.script("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))")
    assert ui.values() == ['Central Topic']
    ui.press_key('\ue007')
    wait_for(lambda: centered('.depth-1 > .node.selected'), 'locate hidden match')
    assert ui.script("return document.querySelector('.node.selected textarea').value") == 'Target 中文'
    ui.keys('.find-bar input', '\ue008\ue007\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.node.selected textarea').value") == 'Target two', 'reverse find wraps')
    ui.click('.find-bar [aria-label="Next match"]')
    assert ui.script("return document.querySelector('.find-bar output').textContent") == '1 / 2'
    ui.press_key('\ue00c')
    assert ui.script("return document.activeElement.matches('.node.selected') && !document.querySelector('.find-bar')")
    ui.click('.map-tools [aria-label="Undo"]')
    assert ui.values() == ['Central Topic'], 'one undo restores the collapsed branch'
    ui.click('.map-tools [aria-label="Redo"]')
    assert len(ui.values()) == 3
    ui.click('.map-tools [aria-label="Add floating note"]')
    ui.keys('.floating-note textarea', 'Target note')
    ui.click('.workspace-actions [aria-label="Find in map"]')
    ui.keys('.find-bar input', 'note\ue007')
    wait_for(lambda: centered('.floating-note.selected'), 'find a floating note')
    ui.click('.find-bar [aria-label="Close"]')
    ui.script("""window.redraws=0;
              window.branchObserver=new MutationObserver(records=>window.redraws+=records.length);
              branchObserver.observe(document.querySelector('.branch-layer path'),{attributes:true,attributeFilter:['d']})""")
    ui.keys('.floating-note textarea', ' updated')
    ui.click('[aria-label="Zoom In"]')
    ui.click('.zoom-reset')
    assert ui.script("return document.querySelector('.map').dataset.zoom") == '1'
    assert request(ui.api + '/execute/async', {"script": """const done=arguments[arguments.length-1];
              requestAnimationFrame(()=>requestAnimationFrame(()=>{branchObserver.disconnect(); done(redraws)}))""", "args": []}) == 0, 'note text and zoom should reuse branch geometry'
    def shortcut(key, **options):
        return ui.script("""const event=new KeyboardEvent('keydown',{key:arguments[0],ctrlKey:true,bubbles:true,cancelable:true,...arguments[1]});
                  document.activeElement.dispatchEvent(event);return event.defaultPrevented""", key, options)

    def tab_action(index):
        ui.script("document.querySelector('.tab.active .tab-open').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200}))")
        ui.click(f'.tab-menu button:nth-child({index})')

    assert not shortcut('t', isComposing=True)
    assert shortcut('t')
    wait_for(lambda: ui.script("return document.activeElement.matches('.root-node textarea')"), 'new tab ready for typing')
    assert ui.values() == ['Central Topic 2']
    ui.keys('.root-node textarea', '\ue009a\ue000Travel 旅行\ue007')
    tab_action(2)
    assert ui.script("return document.querySelector('.tab.active .tab-open').textContent") == 'Travel 旅行 · Copy'
    tab_action(1)
    ui.keys('.tab-rename', '\ue009a\ue000Summer\ue007')
    ui.keys('.root-node textarea', '\ue009a\ue000Mountain\ue007')
    assert shortcut('k')
    ui.keys('.tab-switcher input', '旅行\ue007')
    wait_for(lambda: ui.values() == ['Travel 旅行'], 'search and select original tab')
    assert shortcut('Tab')
    assert ui.values() == ['Mountain']
    tab_action(4)
    assert ui.script("return document.querySelector('.tab:nth-child(2)').classList.contains('active')")
    tab_action(3)
    wait_for(lambda: ui.script("return window.__miniTest.exports.some(item=>item.format==='minimap')"), 'export a single tab')
    exported = ui.script("return window.__miniTest.exports.find(item=>item.format==='minimap').data")
    with zipfile.ZipFile(BytesIO(base64.b64decode(exported))) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        assert len(manifest['maps']) == 1
        assert json.loads(archive.read(manifest['maps'][0]))['tree']['text'] == 'Mountain'
    assert shortcut('w')
    ui.click('.close-tab-actions .confirm-action')
    assert shortcut('z')
    wait_for(lambda: ui.values() == ['Mountain'], 'undo tab closure')
    ui.click('.quick-save')
    wait_for(lambda: not ui.script("return !!document.querySelector('.tab-dirty')"), 'saved all tabs')
    assert shortcut('Tab', shiftKey=True)
    assert shortcut('n')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 1, 'view change alone leaves file clean')
    ui.script("window.__miniTest.recent=['/notes/Spring.minimap','/notes/Winter.minimap']")
    ui.click('.file-trigger')
    ui.click('.export-trigger')
    assert ui.script("return document.activeElement.matches('.export-panel button')")
    ui.hover('.recent-entry button')
    wait_for(lambda: ui.script("return document.activeElement.matches('.export-trigger') && !document.querySelector('.file-submenu')"), 'hovering recent files closes clicked export and restores keyboard focus')
    ui.click('.recent-entry button:last-child')
    assert ui.script("return window.__miniTest.recent") == ['/notes/Winter.minimap']
    ui.click('.recent-entry button:first-child')
    wait_for(lambda: ui.script("return document.querySelector('.file-trigger span').textContent") == 'Winter', 'reopen recent workspace')
    assert ui.script("return document.querySelectorAll('.tab').length") == 3
    ui.click('.file-trigger')
    ui.click('.clear-recent')
    assert ui.script("return window.__miniTest.recent") == []
    ui.click('.file-actions [aria-label=Import]')
    ui.click('.import-panel [aria-label="Import as tabs…"]')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 6, 'append a whole workspace')
    assert ui.script("return document.querySelector('.file-trigger span').textContent") == 'Winter'
    assert shortcut('z')
    assert ui.script("return document.querySelectorAll('.tab').length") == 3
    assert shortcut('n')
    wait_for(lambda: ui.values() == ['Central Topic'], 'new blank workspace')
    ui.keys('.root-node textarea', '\ue009a\ue000Keep this\ue007')
    ui.script('window.__miniTest.saveCommand = null; window.__miniTest.cancelSave = true')
    assert shortcut('o')
    ui.click('.save-first')
    # The dialog closes before the archive is ready and Save As returns.
    wait_for(lambda: ui.script("""return __miniTest.saveCommand === 'save_as' &&
              !document.querySelector('dialog') && !!document.querySelector('.quick-save:enabled')"""),
             'Save As cancelled and workspace ready')
    assert ui.values() == ['Keep this']
    assert ui.script("return !!document.querySelector('.tab-dirty')")
    ui.script('window.__miniTest.cancelSave = false')
    assert shortcut('n')
    ui.click('.save-first')
    wait_for(lambda: ui.values() == ['Central Topic'], 'save and create')
    assert shortcut('o')
    wait_for(lambda: ui.values() == ['Keep this'], 'open single file as workspace')
    assert ui.script("return document.querySelectorAll('.tab').length") == 1

    # One overflowing tab strip and a tall map exercise both toolbar layouts.
    tabs = [{'tree': topic('map-' + str(i))} for i in range(13)]
    tabs[0]['tree'] = topic('A', children=[topic('task-' + str(i)) for i in range(18)])
    fixture = dict(format='mini-mindmap', version=4, type='workspace', active=0, tabs=tabs)
    ui.script("""localStorage.setItem('mini-mindmap-auto-save','true');
              localStorage.removeItem('mini-mindmap-display');
              sessionStorage.setItem('recovery',arguments[0])""", json.dumps(fixture))
    request(ui.api + '/refresh', {})
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: len(ui.values()) == 19, 'tall map')
    ui.click('.quick-save')
    wait_for(lambda: ui.script("return !document.querySelector('.tab-dirty')"), 'saved tab strip')
    ui.keys('.root-node textarea', '\ue009a\ue000B\ue007')
    wait_for(lambda: ui.script("return !!document.querySelector('.tab-dirty')"), 'pending auto-save')
    ui.script("const tabs=document.querySelector('.tabs'); tabs.scrollLeft=tabs.scrollWidth")
    def tab_positions():
        return ui.script("""return [document.querySelector('.tabs').scrollLeft,
                  document.querySelector('.new-tab').getBoundingClientRect().left]""")
    before = tab_positions()
    assert before[0] > 0
    wait_for(lambda: ui.script("return !document.querySelector('.tab-dirty')"), 'auto-save with tabs scrolled')
    assert tab_positions() == before, 'auto-save must not move tabs or the new-tab button'

    request(ui.api + '/goog/cdp/execute', {"cmd": "Emulation.setDeviceMetricsOverride",
        "params": {"width": 640, "height": 480, "deviceScaleFactor": 1, "mobile": False}})
    ui.click('.file-trigger')
    for section in ('import', 'export'):
        ui.hover(f'.file-actions .{section}-trigger')
        wait_for(lambda: ui.script("""const menu=document.querySelector(arguments[0]);
                    if (!menu || document.querySelectorAll('.file-submenu').length!==1) return false;
                    const r=menu.getBoundingClientRect();
                    return r.left>=document.querySelector('.file-panel').getBoundingClientRect().right &&
                      r.right<=innerWidth && r.top>=0 && r.bottom<=document.querySelector('.bottom-bar').getBoundingClientRect().top &&
                      menu.clientWidth>=menu.scrollWidth""",
            f'.{section}-panel'), f'{section} submenu fits small window on hover')
    ui.click('[aria-label="Fit Canvas"]')
    assert not ui.script("return !!document.querySelector('.file-panel,.file-submenu')")
    wait_for(lambda: ui.script("""const top=document.querySelector('.top-chrome').getBoundingClientRect().bottom,
              bottom=document.querySelector('.bottom-bar').getBoundingClientRect().top;
              return [...document.querySelectorAll('.node')].every(node=>{
                const r=node.getBoundingClientRect();
                return r.top>=top && r.bottom<=bottom;
              })"""), 'fitted topics clear both toolbar rows and the tab strip')
