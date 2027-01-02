from io import BytesIO
import base64
import json
import time
import zipfile

from .browser import reference_file, request, wait_for


def delayed_launch(ui):
    launched = reference_file()
    url = '.inspector-field input'
    wait_for(lambda: ui.script("return !!__miniTest.launchListener && !document.querySelector('.quick-save:disabled')"), 'launch listener ready')
    ui.edit_metadata('Topic link')
    ui.script('''__miniTest.launches.push(new Promise(resolve=>__miniTest.releaseFile=resolve), {Err:'next queued file'});
              __miniTest.launchListener()''')
    wait_for(lambda: ui.script("return __miniTest.launches.length===1"), 'launch read started')
    ui.keys(url, 'not a url')
    ui.script("__miniTest.releaseFile(arguments[0])", launched)
    wait_for(lambda: ui.script("return !!document.querySelector('.inspector-error')"), 'invalid link during launch')
    assert ui.values() == ['Central Topic'] and ui.script("return __miniTest.launches.length===1")
    ui.press_key('\ue00c')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Second tab', 'dequeued file resumes after cancelling the draft')
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('next queued file')"), 'later launches drain in order')
    assert ui.script("return document.querySelectorAll('.tab').length===2 && !__miniTest.errors.length")
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.values() == ['Central Topic'], 'fresh map after delayed launch')


def launch_and_exchange(ui):
    launched = reference_file()
    url = '.inspector-field input'
    ui.script("localStorage.setItem('mini-mindmap-auto-save', 'false'); sessionStorage.removeItem('recovery'); sessionStorage.setItem('test-launches', JSON.stringify([arguments[0]]))", launched)
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Second tab', 'file opened at startup')
    assert ui.script("return document.querySelectorAll('.tab').length") == 2
    assert ui.script("return window.__miniTest.title") == 'Mini Mindmap · mini-mindmap-test'
    assert ui.script("return document.querySelector('main').dataset.theme") == 'midnight'
    ui.edit_metadata('Topic link')
    ui.keys(url, '\ue009a\ue000not a url')
    ui.script("window.__miniTest.launches.push(arguments[0]); window.__miniTest.launchListener()", launched)
    wait_for(lambda: ui.script("return !!document.querySelector('.inspector-error')"), 'invalid link blocks file launch')
    assert ui.script("return window.__miniTest.launches.length") == 1, 'blocked launch is still queued'
    ui.press_key('\ue00c')
    wait_for(lambda: ui.script("return !window.__miniTest.launches.length && !document.querySelector('.quick-save:disabled')"), 'queued launch resumes after cancelling the draft')
    ui.click('.tab:first-child .tab-open')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Reading notes 阅读笔记', 'reference document opens')
    assert ui.script("return document.querySelector('main').dataset.theme") == 'default'
    ui.click('.tab:nth-child(2) .tab-open')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Second tab', 'restored night theme tab')
    assert ui.script("return document.querySelector('main').dataset.theme") == 'midnight'
    ui.script("document.querySelector('.tab.active .tab-open').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector('.tab-rename')"), 'tab rename before file launch')
    ui.keys('.tab-rename', '\ue009a\ue000Pending title')
    assert not ui.script("return !!document.querySelector('.tab.active .tab-dirty')")
    ui.script("window.__miniTest.launches.push(arguments[0]); window.__miniTest.launchListener()", launched)
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Open workspace?', 'pending rename is committed before launch')
    ui.click('.close-tab-actions button:first-child')
    assert ui.script("return document.querySelector('.tab.active .tab-open').textContent") == 'Pending title'
    assert ui.script("return !!document.querySelector('.tab.active .tab-dirty')")
    ui.keys('.root-node textarea', '\ue009a\ue000Pending edit')
    wait_for(lambda: ui.script("return !!document.querySelector('.tab.active .tab-dirty')"), 'unsaved edit before file launch')
    ui.script("document.querySelector('.root-node textarea').dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})); window.__miniTest.launches.push(arguments[0]); window.__miniTest.launchListener()", launched)
    time.sleep(.2)
    assert ui.script("return window.__miniTest.launches.length") == 1, 'opening must wait for composition'
    ui.script("document.querySelector('.root-node textarea').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))")
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Open workspace?', 'confirmation before replacing unsaved work')
    ui.click('.close-tab-actions button:first-child')
    assert ui.script("return document.querySelector('.root-node textarea').value") == 'Pending edit'
    ui.script("sessionStorage.setItem('test-launches', JSON.stringify([arguments[0]]))", launched)
    wait_for(lambda: ui.script("return sessionStorage.getItem('recovery')?.includes('Pending edit')"), 'recovery draft before launch')
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Recover unsaved work?', 'recovery takes priority over opening')
    assert ui.script("return window.__miniTest.launches.length") == 1
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Open workspace?', 'confirmation after recovering draft')
    ui.click('.close-tab-actions button:first-child')
    assert ui.script("return document.querySelector('.root-node textarea').value") == 'Pending edit'
    ui.script("window.__miniTest.launches.push({Err:'simulated unreadable file'},arguments[0]); window.__miniTest.launchListener()", launched)
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'Open workspace?', 'queued file after an unreadable file')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == 'Second tab', 'file opened in running app')
    assert ui.script("return document.querySelector('[role=alert]')?.textContent.includes('simulated unreadable file')")
    ui.click('[role=alert] button')
    xmind_tab_count = ui.script("return document.querySelectorAll('.tab').length")
    xmind_original_title = ui.script("return window.__miniTest.title")
    ui.file_command('Export', 'XMind')
    wait_for(lambda: ui.script("return window.__miniTest.exports.some(item=>item.format==='xmind')"), 'XMind workspace export')
    xmind_data = ui.script("return window.__miniTest.exports.find(item=>item.format==='xmind').data")
    with zipfile.ZipFile(BytesIO(base64.b64decode(xmind_data))) as archive:
        xmind_sheets = json.loads(archive.read('content.json'))
        assert len(xmind_sheets) == xmind_tab_count
        assert 'metadata.json' in archive.namelist() and 'manifest.json' in archive.namelist()
        assert xmind_sheets[1]['rootTopic']['title'] == 'Second tab'
    ui.script("window.__miniTest.xmind={name:'roundtrip.xmind',contents:arguments[0]}", xmind_data)
    ui.file_command('Import', 'Import XMind…')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == xmind_tab_count * 2, 'XMind sheets appended')
    assert ui.script("return window.__miniTest.title") == xmind_original_title
    assert ui.script("return document.querySelector('.root-node textarea').value") == 'Second tab'
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == xmind_tab_count, 'undo XMind import')

    legacy_xml = '''<?xml version="1.0" encoding="UTF-8"?>
<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:svg="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="2.0">
<sheet id="legacy"><title>Legacy sheet</title><topic id="xml-root" structure-class="org.xmind.ui.logic.right"><title>旧版 XML 🌱</title>
<children><topics type="attached"><topic id="xml-a" style-id="style-a" xlink:href="https://example.com"><title>Alpha</title><notes><plain>备注内容</plain></notes><labels><label>标签</label></labels><xhtml:img xhtml:src="xap:attachments/pixel.png"/></topic><topic id="xml-b"><title>Beta</title></topic></topics>
<topics type="summary"><topic id="xml-summary"><title>XML summary</title></topic></topics>
<topics type="detached"><topic id="xml-f"><title>Independent XML</title><position svg:x="300" svg:y="100"/></topic></topics></children>
<summaries><summary id="xml-s" topic-id="xml-summary" range="(0,1)"/></summaries></topic>
<relationships><relationship id="xml-rel" end1="xml-a" end2="xml-b"><title>XML link</title></relationship></relationships></sheet></xmap-content>'''
    legacy_buffer = BytesIO()
    with zipfile.ZipFile(legacy_buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('content.xml', legacy_xml)
        archive.writestr('styles.xml', '<xmap-styles xmlns="urn:xmind:xmap:xmlns:style:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format"><styles><style id="style-a"><topic-properties fo:font-weight="bold" fo:font-size="18pt"/></style></styles></xmap-styles>')
        archive.writestr('attachments/pixel.png', base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg=='))
    legacy_data = base64.b64encode(legacy_buffer.getvalue()).decode()
    ui.script("window.__miniTest.xmind={name:'legacy.xmind',contents:arguments[0]}", legacy_data)
    ui.file_command('Import', 'Import XMind…')
    wait_for(lambda: ui.script("return document.querySelector('.root-node textarea')?.value") == '旧版 XML 🌱', 'XMind 8 XML import')
    assert ui.script("return document.querySelectorAll('.summary-group').length") == 1
    assert ui.script("return document.querySelector('.floating-topic textarea').value") == 'Independent XML'
    assert ui.script("return document.querySelector('.relation-label').textContent") == 'XML link'
    assert ui.script("return getComputedStyle(document.querySelector('[data-drop-key=xml-a] textarea')).fontWeight") == '700'
    wait_for(lambda: ui.script("return document.querySelector('[data-drop-key=xml-a] img')?.naturalWidth") == 1, 'legacy image resource')
    wait_for(lambda: ui.script("const d=JSON.parse(sessionStorage.getItem('recovery')||'null'); return d?.tabs?.at(-1)?.tree.children[0].notes==='备注内容'"), 'legacy notes retained in native recovery')
    assert ui.script("return JSON.parse(sessionStorage.getItem('recovery')).tabs.at(-1).tree.children[0].labels[0]") == '标签'
    assert ui.script("return window.__miniTest.title") == xmind_original_title
    assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/xmindXml.ts').then(({readXmindXml})=>{for(const xml of ['<!DOCTYPE xmap-content [<!ENTITY x SYSTEM \"file:///etc/passwd\">]><xmap-content/>','<xmap-content><broken>']) {try {readXmindXml(xml); done(false); return;} catch {}} done(true);});", "args": []}), 'unsafe and malformed XML rejected'
    assert request(ui.api + '/execute/async', {"script": """
                const done = arguments[arguments.length - 1];
                import('/src/xmindXml.ts').then(({readXmindXml}) => {
                    let topic = '<topic id="f100"><title>Level 100</title></topic>';
                    for (let i = 99; i >= 0; i--) topic = `<topic id="f${i}"><children><topics type="attached">${topic}</topics></children></topic>`;
                    const xml = `<xmap-content><sheet><topic id="root"><children><topics type="detached">${topic}</topics></children></topic></sheet></xmap-content>`;
                    let node = readXmindXml(xml)[0].rootTopic.children.detached[0], levels = 1;
                    while (node.children?.attached?.length) { node = node.children.attached[0]; levels++; }
                    done(levels);
                }).catch(error => done(String(error)));
            """, "args": []}) == 101, 'independent XML topic uses its own depth budget'
    before_new = ui.values()
    before_new_tabs = ui.script("return document.querySelectorAll('.tab').length")
    ui.click('.file-trigger')
    ui.click('.file-actions [aria-label="New workspace"]')
    wait_for(lambda: ui.script("return document.querySelector('#confirm-title')?.textContent") == 'New workspace?', 'confirm workspace discard')
    ui.click('.close-tab-actions button:first-child')
    assert ui.values() == before_new
    assert ui.script("return document.querySelectorAll('.tab').length") == before_new_tabs
    assert ui.script("return window.__miniTest.title") == xmind_original_title
    ui.click('.file-trigger')
    ui.click('.file-actions [aria-label="New workspace"]')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelectorAll('.tab').length") == 1, 'new workspace replaces all tabs')
    assert ui.values() == ['Central Topic']
    assert not ui.script("return !!document.querySelector('.tab-dirty,.floating-topic,.summary-group,.relation-hit')")
    wait_for(lambda: ui.script("return window.__miniTest.title") == 'Mini Mindmap', 'new workspace clears save destination')
    wait_for(lambda: ui.script("return sessionStorage.getItem('recovery')") is None, 'discarded workspace draft cleared')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    assert ui.values() == ['Central Topic']
    assert ui.script("return document.querySelectorAll('.tab').length") == 1
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.values() == ['Central Topic'], 'new workspace stays blank after restart')
    assert not ui.script("return !!document.querySelector('#confirm-title')")
