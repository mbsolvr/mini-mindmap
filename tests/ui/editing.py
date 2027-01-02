from .browser import request, wait_for


def metadata(ui):
    note = '.inspector-textarea'
    url = '.inspector-field input'
    label = '.inspector-inline-form input'
    for done in ('click', 'keyboard'):
        ui.edit_metadata('Topic note')
        ui.keys(note, 'one edit')
        if done == 'click':
            ui.click('.inspector-primary')
        else:
            ui.keys(note, '\ue009\ue007\ue000')
        assert ui.script("return !document.querySelector('.topic-inspector') && document.querySelector('.topic-note-badge')?.title==='one edit'")
        ui.click('[aria-label="Undo"]')
        assert ui.script("return !document.querySelector('.topic-note-badge,.tab-dirty')"), 'one undo reverts the entire note'

    ui.edit_metadata('Topic note')
    ui.keys(note, 'first draft')
    ui.click('.quick-save')
    wait_for(lambda: ui.saved_tree().get('notes') == 'first draft', 'toolbar saves active note')
    ui.click('.topic-note-badge')
    ui.keys(note, '\ue009a\ue000auto draft')
    wait_for(lambda: ui.saved_tree().get('notes') == 'auto draft', 'autosave while typing a note')
    ui.keys(note, '\ue009a\ue000find draft\ue009f\ue000')
    wait_for(lambda: ui.script("return !!document.querySelector('.find-bar') && document.querySelector('.topic-note-badge')?.title==='find draft'"), 'find keeps active note')
    ui.press_key('\ue00c')
    ui.click('.topic-note-badge')
    ui.keys(note, '\ue009a\ue000tab draft')
    ui.click('.new-tab')
    ui.click('.tab-open')
    assert ui.script("return document.querySelector('.topic-note-badge')?.title") == 'tab draft'
    wait_for(lambda: ui.saved_tree().get('notes') == 'tab draft', 'autosave after tab switch')

    ui.edit_metadata('Topic link')
    ui.keys(url, 'not a url\ue009s\ue000')
    wait_for(lambda: ui.script("return !!document.querySelector('.inspector-error')"), 'invalid link stops save')
    ui.press_key('\ue035')  # F5
    ui.click('.present-trigger')
    assert ui.script("return !document.querySelector('.presentation') && document.querySelector('.inspector-field input')?.value==='not a url'"), 'presentation preserves the invalid draft'
    ui.click('.tab:nth-child(2) .tab-open')
    assert ui.script("return !!document.querySelector('.tab:first-child.active') && document.querySelector('.inspector-field input')?.value==='not a url'"), 'invalid link survives attempted tab switch'
    ui.click('.new-tab')
    assert ui.script("return document.querySelectorAll('.tab').length===2 && !!document.querySelector('.inspector-error')")
    ui.click('.quick-save')
    assert ui.script("return document.querySelector('.inspector-field input')?.value") == 'not a url'
    assert ui.script("return document.querySelector('.quick-save').textContent") == 'Save'
    assert 'link' not in ui.saved_tree()
    ui.keys(url, '\ue009a\ue000example.org:8080/path')
    ui.keys('.inspector-field:nth-child(2) input', 'Docs\ue009s\ue000')
    wait_for(lambda: ui.saved_tree().get('link') == {'url': 'https://example.org:8080/path', 'label': 'Docs'}, 'Ctrl+S saves link and label')
    ui.keys(url, '\ue009a\ue000HTTPS://Example.com/next')
    ui.click('.quick-save')
    wait_for(lambda: ui.saved_tree().get('link', {}).get('url') == 'https://example.com/next', 'toolbar commits changed link')

    for shortcut_key in ('o', 'e'):
        ui.edit_metadata('Topic link')
        ui.keys(url, '\ue009a\ue000example.org/' + shortcut_key)
        ui.script("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:arguments[0],altKey:true,bubbles:true,cancelable:true}))", shortcut_key)
        wait_for(lambda: ui.script("return !document.querySelector('.topic-inspector') && document.querySelector('.open-link')?.title.endsWith(arguments[0])", 'https://example.org/' + shortcut_key), 'toolbar shortcut commits valid link')
        if shortcut_key == 'o':
            ui.press_key('\ue00c')

    ui.edit_metadata('Topic labels')
    ui.keys(label, 'W'*60 + '\ue007')
    assert ui.script("""const pill=document.querySelector('.node-label'), card=pill.closest('.node');
              return pill.scrollWidth<=pill.clientWidth+1 && pill.getBoundingClientRect().right<=card.getBoundingClientRect().right""")
    assert request(ui.api + '/execute/async', {"script": """const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{
              const m=document.querySelector('.map'), raw=makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg;
              const holder=document.createElement('div'); holder.style.cssText='position:fixed;left:-10000px'; holder.innerHTML=raw; document.body.appendChild(holder);
              const text=[...holder.querySelectorAll('text')].find(t=>t.textContent==='W'.repeat(60));
              const dot=text?.previousElementSibling, pill=dot?.previousElementSibling;
              const r=text?.getBoundingClientRect(), p=pill?.getBoundingClientRect();
              holder.remove(); done(dot?.matches('circle') && pill?.matches('rect') &&
                r.left>=p.left && r.right<=p.right && r.top>=p.top && r.bottom<=p.bottom);
            });""", "args": []}), 'SVG retains the full label inside its pill'
    ui.click('[aria-label="Add Child Topic"]')
    ui.edit_metadata('Topic labels', '.depth-1 > .node')
    ui.keys(label, 'child\ue007')
    ui.keys(label, 'draft')
    ui.click('.root-node .node-label')
    assert ui.script("return document.querySelector('.inspector-inline-form input').value") == '', 'label draft stays on its topic'

    ui.click('.inspector-tabs button:first-child')
    ui.keys(note, '\ue009a\ue000close draft')
    ui.script("window.__miniTest.close({preventDefault(){}})")
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'close warns about active note')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return window.__miniTest.destroyed"), 'close with active note')
    assert ui.script("return JSON.parse(sessionStorage.getItem('recovery')).tabs[0].tree.notes") == 'close draft'
    assert ui.script("return window.__miniTest.errors") == []
    ui.script("window.addEventListener('pagehide', () => sessionStorage.removeItem('recovery'), {once:true})")
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.values(), 'fresh map after metadata tests')


def clipboard(ui):
    url = '.inspector-field input'

    def paste(target):
        return ui.script("""const data=new DataTransfer();
          data.setData('text/plain', '# Plan\\n- First');
          const e=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});
          document.querySelector(arguments[0]).dispatchEvent(e);
          return e.defaultPrevented""", target)

    assert not paste('.root-node textarea'), 'text editors keep native paste'
    assert ui.values() == ['Central Topic']
    assert paste('.root-node')
    wait_for(lambda: ui.values() == ['Plan', 'First'], 'canvas paste replaces blank map')
    ui.click('[aria-label="Undo"]')
    wait_for(lambda: ui.values() == ['Central Topic'], 'one undo reverts the outline')
    assert not ui.script("return !!document.querySelector('.tab-dirty')")

    def reject_outline(text_js, message):
        ui.script("window.__miniTest.clipboardText=" + text_js)
        ui.file_command('Import', 'Paste outline as tab')
        for source in ('menu', 'canvas'):
            if source == 'canvas':
                assert ui.script('''const data=new DataTransfer(); data.setData('text/plain',__miniTest.clipboardText);
                          const e=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});
                          document.querySelector('.root-node').dispatchEvent(e); return e.defaultPrevented''')
            wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes(arguments[0])", message), f'{source} rejects oversized outline')
            assert ui.values() == ['Central Topic'] and ui.script("return document.querySelectorAll('.tab').length===1 && !document.querySelector('.tab-dirty,.topic-note-badge')")
            ui.click('[role=alert] button')
        ui.script("delete window.__miniTest.clipboardText")

    reject_outline("'# A\\n> '+'x'.repeat(1000000)+'\\n- B\\n> important'", '1,000,000')
    reject_outline("'# Too large\\n'+' '.repeat(16*1024*1024)", '16 MB')

    ui.script("window.__miniTest.pendingText=new Promise(resolve=>window.__miniTest.releaseText=resolve)")
    ui.file_command('Import', 'Paste outline as tab')
    ui.edit_metadata('Topic link')
    ui.keys(url, 'example.org/draft')
    # Leave the input without submitting. The draft is still local to the inspector.
    ui.script("document.querySelector('.topic-inspector .inspector-primary').focus()")
    ui.script("window.__miniTest.releaseText('# Late outline'); delete window.__miniTest.pendingText")
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('paste the outline again')"), 'new edit cancels late paste')
    assert ui.values() == ['Central Topic'] and ui.script("return document.querySelectorAll('.tab').length") == 1
    assert ui.script("return document.querySelector('.inspector-field input')?.value==='example.org/draft' && !document.querySelector('.open-link')"), 'late paste keeps the link draft uncommitted'
    ui.press_key('\ue00c')
    ui.click('[role=alert] button')

    ui.script("window.__miniTest.pendingText=new Promise(resolve=>window.__miniTest.releaseText=resolve)")
    ui.file_command('Import', 'Paste outline as tab')
    ui.click('.file-trigger')
    ui.click('.file-actions [aria-label="New workspace"]')
    wait_for(lambda: ui.script("return !document.querySelector('.quick-save:disabled')"), 'new workspace before clipboard response')
    ui.script("window.__miniTest.releaseText('# Stale outline'); delete window.__miniTest.pendingText")
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('paste the outline again')"), 'stale clipboard rejected')
    assert ui.values() == ['Central Topic'] and not ui.script("return !!document.querySelector('.tab-dirty')")
    ui.click('[role=alert] button')

    ui.script("document.querySelector('.tab-open').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))")
    ui.keys('.tab-rename', '\ue009a\ue000Plan\ue007')
    ui.script("window.__miniTest.clipboardText='# New outline'")
    ui.file_command('Import', 'Paste outline as tab')
    wait_for(lambda: ui.values() == ['New outline'], 'pasted outline in separate tab')
    assert ui.script("return [...document.querySelectorAll('.tab-open')].map(el=>el.textContent)") == ['Plan', 'New outline']
    ui.script("window.addEventListener('pagehide', () => sessionStorage.removeItem('recovery'), {once:true})")
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.values(), 'fresh map after clipboard tests')


def zoom_and_close(ui):
    def canvas_center_point():
        return ui.script("""const map=document.querySelector('.map'), bounds=map.getBoundingClientRect(),
                  viewport=document.querySelector('.canvas').getBoundingClientRect(), zoom=Number(map.dataset.zoom);
                  return [(viewport.left+viewport.width/2-bounds.left)/zoom,
                    (viewport.top+viewport.height/2-bounds.top)/zoom];""")
    for tall in [False, True]:
        ui.script("document.querySelector('.map').style.minHeight=arguments[0] ? `${document.querySelector('.canvas').clientHeight+400}px` : ''", tall)
        center_point = canvas_center_point()
        ui.click('[aria-label="Zoom In"]')
        wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1.1', 'centered zoom in')
        assert all(abs(a-b) < 0.1 for a, b in zip(canvas_center_point(), center_point)), ('zoom in anchor', tall)
        ui.click('[aria-label="Zoom Out"]')
        wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1', 'centered zoom out')
        assert all(abs(a-b) < 0.1 for a, b in zip(canvas_center_point(), center_point)), ('zoom out anchor', tall)
    ui.script("document.querySelector('.map').style.removeProperty('min-height')")
    assert ui.script("return getComputedStyle(document.querySelector('.canvas')).backgroundColor") == 'rgb(250, 250, 250)'
    assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{const m=document.querySelector('.map'), svg=new DOMParser().parseFromString(makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg,'image/svg+xml'); done(Number(svg.querySelectorAll('g')[1].querySelector('rect').getAttribute('stroke-width')) === parseFloat(getComputedStyle(m.querySelector('.root-node')).borderTopWidth));});", "args": []})
    wait_for(lambda: ui.script("return !!window.__miniTest.close"), 'close guard')
    ui.script("document.querySelector('.tab-open').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.tab-rename')"), 'tab rename before close')
    ui.keys('.tab-rename', '\ue009a\ue000Uncommitted title')
    for composition in [{'isComposing': True}, {'keyCode': 229}]:
        ui.script("document.querySelector('.tab-rename').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...arguments[0]}))", composition)
        assert ui.script("return document.querySelector('.tab-rename')?.value") == 'Uncommitted title', 'IME candidate confirmation keeps tab rename active'
    ui.keys('.tab-rename', '\ue009+\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1.1', 'Ctrl plus while renaming a tab')
    ui.keys('.tab-rename', '\ue009-\ue000')
    wait_for(lambda: ui.script("return document.querySelector('.map').dataset.zoom") == '1', 'Ctrl minus while renaming a tab')
    assert ui.script("return document.querySelector('.tab-rename').value") == 'Uncommitted title'
    assert not ui.script("return !!document.querySelector('.tab-dirty')")
    ui.script("window.__miniTest.close({preventDefault(){}})")
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'close warns about pending tab rename')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return window.__miniTest.destroyed"), 'close completes')
    assert ui.script("const d=JSON.parse(sessionStorage.getItem('recovery')); return d.tree.tabTitle") == 'Uncommitted title'
    # The simulated window stays alive until refresh, including its pending draft timer.
    ui.script("window.addEventListener('pagehide', () => sessionStorage.removeItem('recovery'), {once:true})")
    request(ui.api + '/refresh', {})
