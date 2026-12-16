import json, sys, time, threading, http.server, functools
from playwright.sync_api import sync_playwright
F = json.load(open('fixture.json'))
SITE = '/home/claude/ruinen1/site'
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8000), functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ROL = sys.argv[1] if len(sys.argv) > 1 else 'anon'
UID = '11111111-1111-1111-1111-111111111111'
profiel = dict(id=UID, email='beheer@voorbeeld.nl', naam=None, rol='beheerder' if ROL=='beheer' else 'teamlid', status='actief', speler_id=F['spelers'][5]['id'])
def antwoord(route):
    url = route.request.url
    pad = url.split('.supabase.co')[1].split('?')[0]
    data = []
    if pad.startswith('/rest/v1/rpc/speler_statistieken'): data = F['stats']
    elif pad.startswith('/rest/v1/rpc/rol_tellingen'): data = [dict(speler_id=F['spelers'][2]['id'], rol='vlagger', aantal=3)]
    elif pad.startswith('/rest/v1/rpc/'): data = None
    else:
        t = pad.rsplit('/', 1)[-1]
        data = {'wedstrijden': F['wedstrijden'], 'stand': F['stand'], 'sitestatus': F['sitestatus'], 'spelers': F['spelers'], 'instellingen': F['instellingen'],
                'profielen': [profiel] if ROL != 'anon' else [], 'opvallend': [dict(id='o1', soort='staf', onderwerp='Trainer', tekst='zette de juiste wissels', volgorde=1)],
                'statuten': [dict(id='r1', tekst='Te laat op de training', prijs=1, volgorde=1, gearchiveerd=False)]}.get(t, [])
        acc = route.request.headers.get('accept', '')
        if 'vnd.pgrst.object' in acc and isinstance(data, list): data = data[0] if data else None
    route.fulfill(status=200, content_type='application/json', body=json.dumps(data))
fouten = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='nl-NL', timezone_id='Europe/Amsterdam')
    ctx.route('**/*.supabase.co/**', antwoord)
    if ROL != 'anon':
        sessie = {'access_token': 'x.y.z', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r',
                  'user': {'id': UID, 'email': profiel['email'], 'aud': 'authenticated', 'role': 'authenticated'}}
        ctx.add_init_script(f"localStorage.setItem('sb-fjflshepxnizrcrhxgqs-auth-token', {json.dumps(json.dumps(sessie))});")
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: fouten.append(str(e)))
    pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
    paginas = sys.argv[2].split(',') if len(sys.argv) > 2 else ['']
    for i, r in enumerate(paginas):
        pg.goto(f'http://127.0.0.1:8000/#/{r}'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'/tmp/shot-{ROL}-{i}.png', full_page=True)
        print(r or 'team', '->', pg.inner_text('#inhoud')[:160].replace('\n', ' | '))
    b.close()
print('FOUTEN:', fouten)
