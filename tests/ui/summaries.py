import json

from .browser import contrast_ratio, request, topic, wait_for


def layouts(ui):
    fixture = {'format': 'mini-mindmap', 'version': 4, 'type': 'map', 'tree': {
        'key': 'root', 'text': 'Root', 'layout': 'mindmap',
        'children': [topic('a'), topic('b'), topic('c'), topic('d'), topic('e'),
            topic('outer', children=[topic('outer-a'), topic('outer-b')]),
            topic('left-a', side='left'), topic('left-b', side='left'),
            topic('left-c', side='left'), topic('left-outer', side='left')],
        'summaries': [{'key': 'outer', 'topics': ['a', 'b', 'c']},
            {'key': 'left-outer', 'topics': ['left-a', 'left-b', 'left-c']}],
    }}
    ui.script("localStorage.setItem('mini-mindmap-language','en'); sessionStorage.setItem('recovery',arguments[0])", json.dumps(fixture))
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'summary recovery')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelectorAll('.summary-group').length") == 2, 'separate summaries')
    ui.script("document.querySelector('[data-drop-key=a]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))")
    wait_for(lambda: ui.script("return [...document.querySelectorAll('.context-actions button')].some(el=>el.textContent.includes('Add summary'))"), 'single topic summary action')
    assert ui.script("return [...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')).disabled")

    def select_topics(topic_keys):
        ui.script("document.querySelector('.root-node').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}))")
        for key in topic_keys:
            ui.script("document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,ctrlKey:true}))", key)
            wait_for(lambda: ui.script("return document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`).classList.contains('selected')", key), 'select topics for summary rules')

    def create_summary(topic_keys):
        before = set(ui.script("return [...document.querySelectorAll('.summary-group')].map(el=>el.dataset.summaryKey)"))
        select_topics(topic_keys)
        ui.script("document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))", topic_keys[0])
        wait_for(lambda: ui.script("return [...document.querySelectorAll('.context-actions button')].some(el=>el.textContent.includes('Add summary') && !el.disabled)"), 'enabled summary action')
        ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')).click()")
        wait_for(lambda: ui.script("return document.querySelectorAll('.summary-group').length") == len(before)+1, 'summary created')
        return next(iter(set(ui.script("return [...document.querySelectorAll('.summary-group')].map(el=>el.dataset.summaryKey)")) - before))

    for choice in [['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'd'], ['outer', 'd'], ['outer-a', 'outer-b']]:
        select_topics(choice)
        ui.script("document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))", choice[0])
        wait_for(lambda: ui.script("return !!document.querySelector('.context-actions button')"), 'invalid summary selection menu')
        assert ui.script("return [...document.querySelectorAll('.context button')].map(el=>el.textContent.trim())") == ['Add summary', 'Delete'], choice
        assert ui.script("const b=[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')); return b.disabled && getComputedStyle(b).opacity==='0.45'"), choice
        ui.script("[...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')).click()")
        assert ui.script("return document.querySelectorAll('.summary-group').length") == 2, choice
        ui.press_key('\ue00c')
        assert ui.script("const b=document.querySelector('.map-tools [aria-label=\"Add summary\"]'); return b.disabled && getComputedStyle(b).opacity==='0.45'"), choice
    select_topics(['d', 'e'])
    assert not ui.script("return document.querySelector('.map-tools [aria-label=\"Add summary\"]').disabled")
    create_summary(['d', 'e'])

    collision = {'format': 'mini-mindmap', 'version': 4, 'type': 'map', 'tree': {
        'key': 'root', 'text': 'Root', 'layout': 'mindmap',
        'children': [topic('ra'), topic('rb'), topic('rc', children=[topic('right unrelated topic with a long title'), topic('rc2'), topic('rc3')]), topic('re'), topic('rf'),
            topic('rs', children=[topic(f'rd{i}') for i in range(10)]), topic('rs2', children=[topic(f'red{i}') for i in range(10)]),
            topic('la', side='left'), topic('lb', side='left'),
            topic('lc', side='left', children=[topic('left unrelated topic with a long title'), topic('lc2'), topic('lc3')]), topic('le', side='left'), topic('lf', side='left'),
            topic('ls', side='left', children=[topic(f'ld{i}') for i in range(10)]), topic('ls2', side='left', children=[topic(f'led{i}') for i in range(10)])],
        'summaries': [{'key': 'rs', 'topics': ['ra', 'rb']}, {'key': 'ls', 'topics': ['la', 'lb']},
            {'key': 'rs2', 'topics': ['re', 'rf']}, {'key': 'ls2', 'topics': ['le', 'lf']}],
    }}
    ui.script("sessionStorage.setItem('recovery',arguments[0])", json.dumps(collision))
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'summary collision recovery')
    ui.click('.close-tab-actions .confirm-action')
    def summary_avoids_branches():
        return ui.script("""const normal=[...document.querySelectorAll('[data-drop-key]')].filter(el=>!el.closest('.summary-group'));
                  const groups=[...document.querySelectorAll('.summary-group')];
                  const separated=(a,b)=>{a=a.getBoundingClientRect(); b=b.getBoundingClientRect();
                    return a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;};
                  return groups.length===4 && groups.every(group=>[...group.querySelectorAll('.summary-node [data-drop-key]')].every(card=>
                    normal.every(other=>separated(card,other)) && groups.filter(other=>other!==group).every(other=>
                      [...other.querySelectorAll('.summary-node [data-drop-key]')].every(otherCard=>separated(card,otherCard)))));""")
    wait_for(summary_avoids_branches, 'summary subtrees avoid unrelated branches')
    for _ in range(3): ui.click('[aria-label="Zoom Out"]')
    wait_for(summary_avoids_branches, 'summary subtrees avoid branches after zoom')
    for _ in range(3): ui.click('[aria-label="Zoom In"]')
    wait_for(summary_avoids_branches, 'summary subtrees avoid branches after restoring zoom')

    rules = {'format': 'mini-mindmap', 'version': 4, 'type': 'map', 'tree': {
        'key': 'root', 'text': 'Root', 'layout': 'mindmap',
        'children': [topic('a'), topic('b'), topic('c'), topic('d'), topic('e'),
            topic('parent', children=[topic('child')]), topic('left', side='left')],
    }}
    ui.script("sessionStorage.setItem('recovery',arguments[0]); location.reload()", json.dumps(rules))
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'summary rules recovery')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return !!document.querySelector('[data-drop-key=a]')"), 'summary rules topics')
    grouped = create_summary(['a', 'c'])
    wait_for(lambda: ui.script("const d=JSON.parse(sessionStorage.getItem('recovery')||'null'); return JSON.stringify(d?.tree?.summaries?.find(s=>s.key===arguments[0])?.topics)===JSON.stringify(['a','b','c'])", grouped), 'intervening summary member is saved')
    ui.click('[data-drop-key=a]')
    ui.script("""const card=document.querySelector('[data-drop-key=a]'); card.focus();
              card.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));""")
    wait_for(lambda: ui.script("return document.querySelector('.node.selected textarea')?.value") == 'New topic', 'new sibling inside summary')
    inserted = ui.script("return document.querySelector('.node.selected').dataset.dropKey")
    wait_for(lambda: ui.script("const d=JSON.parse(sessionStorage.getItem('recovery')||'null'); return d?.tree?.summaries?.find(s=>s.key===arguments[0])?.topics.includes(arguments[1])", grouped, inserted), 'new sibling joins the summary')
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: not ui.script("return !!document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`)", inserted), 'undo inserted summary member')

    for choice in [['a', 'left'], ['parent', 'child']]:
        select_topics(choice)
        ui.script("document.querySelector(`[data-drop-key=\"${arguments[0]}\"]`).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))", choice[0])
        wait_for(lambda: ui.script("return !!document.querySelector('.context-actions button')"), 'invalid summary selection menu')
        assert ui.script("return [...document.querySelectorAll('.context button')].map(el=>el.textContent.trim())") == ['Add summary', 'Delete']
        assert ui.script("return [...document.querySelectorAll('.context-actions button')].find(el=>el.textContent.includes('Add summary')).disabled")
    separate = create_summary(['d', 'e'])
    points = ui.script("""const a=document.querySelector('[data-drop-key=d]').getBoundingClientRect(), b=document.querySelector('[data-drop-key=a]').getBoundingClientRect();
              return [Math.round(a.x+a.width/2),Math.round(a.y+a.height/2),Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)];""")
    ui.drag_points(points)
    wait_for(lambda: ui.script("return document.querySelector('[role=alert]')?.textContent.includes('conflicting summaries')"), 'conflicting summary move rejected')
    assert ui.parent_of('d') == 'Root' and ui.script("return !!document.querySelector(`[data-summary-key=\"${arguments[0]}\"]`)", separate)
    ui.click('[role=alert] button')
    select_topics(['a', 'b', 'c'])
    ui.script("document.querySelector('[data-drop-key=a]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:300}))")
    ui.click('.context-actions button:last-child')
    wait_for(lambda: not ui.script("return !!document.querySelector(`[data-summary-key=\"${arguments[0]}\"]`)", grouped), 'empty summary deleted with its members')
    assert ui.script("return !!document.querySelector(`[data-summary-key=\"${arguments[0]}\"]`)", separate)
    ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
    wait_for(lambda: ui.script("return !!document.querySelector(`[data-summary-key=\"${arguments[0]}\"]`) && ['a','b','c'].every(k=>document.querySelector(`[data-drop-key=\"${k}\"]`))", grouped), 'undo summary member deletion')

    nested = {'format': 'mini-mindmap', 'version': 4, 'type': 'map', 'tree': {
        'key': 'root', 'text': 'Root', 'children': [topic('parent', children=[
            topic('a', children=[topic('a-child', text='A long visible descendant for summary geometry')]),
            topic('b', children=[topic('b-child')]), topic('summary', children=[topic('summary child')])]), topic('left', side='left')],
        'summaries': [{'key': 'summary', 'topics': ['a', 'b']}],
    }, 'floatingTopics': [{'x': 500, 'y': -180, 'tree': topic('floating', children=[topic('floating child')])}]}
    ui.script("sessionStorage.setItem('recovery',arguments[0])", json.dumps(nested))
    request(ui.api + '/refresh', {})
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'nested summary recovery')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return document.querySelector('.summary-node > .depth-2')?.style.getPropertyValue('--connector-offset')") == '0px', 'filled summary connector aligns to its center')
    assert ui.script("const s=getComputedStyle(document.querySelector('.summary-node > .depth-2 > .node')); return [s.backgroundColor,s.color,s.borderBottomWidth]") == ['rgb(15, 118, 110)', 'rgb(255, 255, 255)', '1px']
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 8, 'curves include both sides, floating topics and summary children')
    wait_for(lambda: ui.script("const b=document.querySelector('.summary-bracket').getBoundingClientRect(), c=document.querySelector('[data-drop-key=a-child]').getBoundingClientRect(); return b.left>=c.right-1"), 'summary bracket initially encloses the wide child')
    expanded_bracket_left = ui.script("return document.querySelector('.summary-bracket').getBoundingClientRect().left")
    ui.click('[data-drop-key=a] + .collapse')
    wait_for(lambda: ui.script("return document.querySelectorAll('.summary-group .node').length") == 2, 'partially collapsed group retains its summary and child')
    wait_for(lambda: ui.script("return document.querySelector('.summary-bracket').getBoundingClientRect().left < arguments[0]-1", expanded_bracket_left), 'summary bracket follows the remaining visible content')
    assert not ui.script("return !!document.querySelector('[data-drop-key=a-child]')")
    assert ui.script("return !!document.querySelector('[data-drop-key=b-child]')")
    ui.click('[data-drop-key=b] + .collapse')
    wait_for(lambda: not ui.script("return !!document.querySelector('.summary-group,.summary-bracket')"), 'collapsing every member hides the entire summary')
    assert ui.script("return !!document.querySelector('[data-drop-key=a]') && !!document.querySelector('[data-drop-key=b]')"), 'collapsed member cards remain visible'
    assert not ui.script("return !!document.querySelector('[data-drop-key=\"summary child\"]')"), 'hidden summary descendants are removed'
    ui.click('[data-drop-key=a] + .collapse')
    wait_for(lambda: ui.script("return document.querySelectorAll('.summary-group .node').length") == 2, 'expanding any member restores the summary and its child')
    assert not ui.script("return !!document.querySelector('[data-drop-key=b-child]')"), 'other members keep their collapsed state'
    ui.click('[data-drop-key=b] + .collapse')
    wait_for(lambda: ui.script("return !!document.querySelector('[data-drop-key=b-child]')"), 'all members expanded again')
    for visible in [True, False, True, True]:
        ui.script("window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))")
        wait_for(lambda: ui.script("return !!document.querySelector('.summary-group')") == visible, 'undo respects partial and complete collapse')
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 8, 'undo restores the expanded group')
    ui.click('[data-drop-key=parent] + .collapse')
    wait_for(lambda: not ui.script("return !!document.querySelector('.summary-group')"), 'summary hides when all members are hidden by an ancestor')
    ui.click('[data-drop-key=parent] + .collapse')
    wait_for(lambda: ui.script("return document.querySelectorAll('.summary-group .node').length") == 2, 'summary returns with its visible members')
    # Keep the following layout checks on their original six-curve sample.
    for member in nested['tree']['children'][0]['children'][:2]:
        member['children'] = []
    ui.script("sessionStorage.setItem('recovery',arguments[0]); location.reload()", json.dumps(nested))
    wait_for(lambda: ui.script("return !!document.querySelector('#confirm-title')"), 'original nested summary recovery')
    ui.click('.close-tab-actions .confirm-action')
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 6, 'original layout sample restored')
    assert ui.script("""const map=document.querySelector('.map'), root=map.querySelector(':scope > .node-row > .node').getBoundingClientRect(),
              left=document.querySelector('[data-drop-key=left]').getBoundingClientRect(), origin=map.getBoundingClientRect(), z=Number(map.dataset.zoom),
              values=map.querySelector('.branch-layer path').getAttribute('d').split('M')[1].match(/-?(?:\\d*\\.)?\\d+/g).map(Number);
              return Math.abs(values[0]-(root.left-origin.left)/z)<1 && Math.abs(values.at(-2)-(left.right-origin.left)/z)<1 && Math.abs(values.at(-1)-(left.top+left.height/2-origin.top)/z)<1;""")
    for button, count in [('Zoom Out', 5), ('Zoom In', 10), ('Zoom Out', 5)]:
        for _ in range(count): ui.click(f'[aria-label="{button}"]')
        wait_for(lambda: ui.script("""const map=document.querySelector('.map'), left=document.querySelector('[data-drop-key=left]').getBoundingClientRect(),
                  origin=map.getBoundingClientRect(), z=Number(map.dataset.zoom), values=map.querySelector('.branch-layer path').getAttribute('d').split('M')[1].match(/-?(?:\\d*\\.)?\\d+/g).map(Number);
                  return Math.abs(origin.left+values.at(-2)*z-left.right)<2 && Math.abs(origin.top+values.at(-1)*z-left.top-left.height/2)<2;"""), 'curve stays attached when zooming')
    geometry = ui.script("return [...document.querySelectorAll('.node')].map(n=>{const s=getComputedStyle(n); return [s.padding,s.borderTopWidth,s.borderBottomWidth,s.borderRadius,s.fontSize,s.fontWeight,n.offsetWidth,n.offsetHeight]})")
    ui.click('.settings-trigger')
    ui.click('.settings-nav [data-section="Appearance"]')
    ui.click('.settings-choice summary[aria-label="Theme"]')
    ui.click('.settings-choice[open] .settings-options button:nth-child(3)')
    wait_for(lambda: ui.script("return document.querySelector('main').dataset.theme") == 'midnight', 'night theme for all topic types')
    assert ui.script("return [...document.querySelectorAll('.node')].map(n=>{const s=getComputedStyle(n); return [s.padding,s.borderTopWidth,s.borderBottomWidth,s.borderRadius,s.fontSize,s.fontWeight,n.offsetWidth,n.offsetHeight]})") == geometry
    assert ui.script("return getComputedStyle(document.querySelector('.node-row.depth-2 > .node')).color") == 'rgb(217, 230, 240)'
    assert ui.script("return getComputedStyle(document.querySelector('.floating-topic .root-node')).backgroundColor") == 'rgb(24, 83, 97)'
    assert ui.script("return getComputedStyle(document.querySelector('.summary-node > .node-row > .node')).backgroundColor") == 'rgb(96, 52, 84)'
    colors = ui.script("""const style=s=>getComputedStyle(document.querySelector(s)), canvas=style('.canvas');
              return ['.map > .node-row > .root-node', '.node-row.depth-1 > .node', '.node-row.depth-2 > .node',
                '.floating-topic .root-node', '.summary-node > .node-row > .node', '.settings-dialog'].map(selector=>{
                const s=style(selector); return [selector,s.color,s.backgroundColor==='rgba(0, 0, 0, 0)' ? canvas.backgroundColor : s.backgroundColor];
              });""")
    for label, foreground, background in colors:
        assert contrast_ratio(foreground, background) >= 4.5, (label, foreground, background)
    assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{const m=document.querySelector('.map'), svg=new DOMParser().parseFromString(makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg,'image/svg+xml'); done([svg.querySelector('svg > rect').getAttribute('fill'), [...svg.querySelectorAll('svg > g > path')].filter(p=>p.getAttribute('d').includes('Q')).length]);});", "args": []}) == ['rgb(13, 16, 28)', 6]
    ui.click('.settings-actions button:last-child')
    before_move = ui.script("return document.querySelector('.branch-layer path').getAttribute('d')")
    point = ui.script("const r=document.querySelector('.floating-topic > .node-row > .node').getBoundingClientRect(); return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2),50,window.innerHeight-80]")
    ui.drag_points(point)
    wait_for(lambda: not ui.script("return document.querySelector('.map').getAnimations({subtree:true}).some(a=>a.id==='node-move' && a.playState==='running')"), 'floating topic movement settles')
    wait_for(lambda: ui.script("return document.querySelector('.branch-layer path').getAttribute('d')") != before_move, 'curves follow floating topics')
    wait_for(lambda: ui.script("""const map=document.querySelector('.map'), branches=[...map.querySelectorAll('.children > .branch')],
              branch=map.querySelector('.floating-topic .children > .branch'), index=branches.indexOf(branch), node=branch.querySelector(':scope > .node-row > .node').getBoundingClientRect(),
              origin=map.getBoundingClientRect(), z=Number(map.dataset.zoom), values=map.querySelector('.branch-layer path').getAttribute('d').split('M')[index+1].match(/-?(?:\\d*\\.)?\\d+/g).map(Number);
              return Math.abs(origin.left+values.at(-2)*z-node.left)<2 && Math.abs(origin.top+values.at(-1)*z-node.top-node.height/2)<2;"""), 'floating topic curve stays attached after moving')
    ui.click('.root-node + .collapse')
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 1, 'collapsed branches hide their curves')
    ui.click('.root-node + .collapse')
    wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == 6, 'expanded branches restore their curves')
    for index, layout, curves in [(2, 'logic', 6), (3, 'reverse', 6), (4, 'org', 6), (5, 'fishbone', 3), (6, 'reverse-fishbone', 3), (1, 'mindmap', 6)]:
        ui.click('.layout-trigger')
        assert ui.script("return document.querySelectorAll('.layout-options [aria-pressed=true]').length") == 1
        ui.click(f'.layout-options button:nth-child({index})')
        wait_for(lambda: ui.script("return document.querySelector('.map').classList.contains(arguments[0])", 'layout-'+layout), f'{layout} layout')
        wait_for(lambda: ui.script("return (document.querySelector('.branch-layer path')?.getAttribute('d')?.match(/Q/g)||[]).length") == curves, f'{layout} branch curves')
        assert request(ui.api + '/execute/async', {"script": "const done=arguments[arguments.length-1]; import('/src/export.ts').then(({makeSvg})=>{const m=document.querySelector('.map'), svg=new DOMParser().parseFromString(makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg,'image/svg+xml'); done([...svg.querySelectorAll('svg > g > path')].filter(p=>p.getAttribute('d').includes('Q')).length);});", "args": []}) == curves
        assert request(ui.api + '/execute/async', {"script": """const done=arguments[arguments.length-1]; requestAnimationFrame(()=>requestAnimationFrame(()=>import('/src/export.ts').then(({makeSvg})=>{
                  const m=document.querySelector('.map'), raw=makeSvg(m,document.querySelector('.canvas'),Number(m.dataset.zoom)).svg;
                  const holder=document.createElement('div'); holder.style.cssText='position:fixed;left:-10000px'; holder.innerHTML=raw; document.body.appendChild(holder);
                  const svg=holder.querySelector('svg'), b=[...svg.querySelectorAll('svg > g > path')].find(p=>p.getAttribute('d').includes('Q')),
                    a=document.createElementNS('http://www.w3.org/2000/svg','path'); a.setAttribute('d','M'+m.querySelector('.branch-layer path').getAttribute('d').split('M')[1]); svg.appendChild(a);
                  const length=b.getTotalLength(), a0=a.getPointAtLength(0), b0=b.getPointAtLength(0);
                  const ok=[0,.25,.5,1].every(t=>{const x=a.getPointAtLength(length*t), y=b.getPointAtLength(length*t); return Math.abs((y.x-x.x)-(b0.x-a0.x))<1 && Math.abs((y.y-x.y)-(b0.y-a0.y))<1});
                  holder.remove(); done(ok); })));""", "args": []}), f'{layout} exported curve differs from canvas'
        if 'fishbone' in layout:
            assert ui.script("return getComputedStyle(document.querySelector('.map > .node-row > .children > .branch'), '::before').display") == 'block'
            ui.click('.present-trigger')
            assert ui.script("""const toggle=document.querySelector('.presentation .map > .node-row > .collapse'),
                        spine=getComputedStyle(toggle,'::before');
                      return getComputedStyle(toggle).visibility==='hidden' && spine.visibility==='visible' &&
                        parseFloat(spine.width)>=toggle.offsetWidth"""), f'{layout} spine reaches the root during presentation'
            ui.press_key('\ue00c')
