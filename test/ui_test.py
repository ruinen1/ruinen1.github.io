import json, sys, time, threading, http.server, functools
from playwright.sync_api import sync_playwright
F = json.load(open('fixture.json'))
SITE = '/home/claude/ruinen1.github.io/site'
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8000), functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ROL = sys.argv[1] if len(sys.argv) > 1 else 'anon'
UID = '11111111-1111-1111-1111-111111111111'
profiel = dict(blakercommissie=(ROL=='commissie'), id=UID, email='beheer@voorbeeld.nl', naam=None, rol='beheerder' if ROL=='beheer' else 'trainer' if ROL=='trainer' else 'teamlid', status='actief', speler_id=F['spelers'][5]['id'], eigenaar=(ROL=='beheer'))
AANROEPEN = []
def antwoord(route):
    url = route.request.url
    pad = url.split('.supabase.co')[1].split('?')[0]
    if pad.startswith('/storage/v1/object/sign/bewijzen') and __import__('os').environ.get('MUUR'):
        if route.request.method == 'GET': return route.fulfill(status=200, content_type='image/jpeg', body=open(__import__('os').environ['MUUR'] + '/' + pad.rsplit('/', 1)[1].split('-')[-1], 'rb').read())
        paden = json.loads(route.request.post_data or '{}').get('paths', [])
        return route.fulfill(status=200, content_type='application/json', body=json.dumps([dict(path=x, signedURL='/object/sign/bewijzen/' + x + '?token=x', error=None) for x in paden]))
    if pad.startswith('/storage/v1/object/sign/bewijzen'):
        return route.fulfill(status=200, content_type='application/json', body=json.dumps([dict(path='u/f.jpg', signedURL='/storage/v1/object/sign/bewijzen/u/f.jpg?token=x', error=None)]))
    if pad.startswith('/storage/v1/object/bewijzen/'):
        AANROEPEN.append('UPLOAD ' + pad); return route.fulfill(status=200, content_type='application/json', body=json.dumps(dict(Key=pad, Id='x')))
    if pad.startswith('/storage/v1/object/public/logos/'):
        return route.fulfill(status=200, content_type='image/png', body=open('../site/icons/logo-96.png','rb').read())
    data = []
    if route.request.method in ('POST','PATCH','DELETE') and not pad.startswith('/rest/v1/rpc/') and pad.startswith('/rest/v1/'): AANROEPEN.append(route.request.method+' '+pad.rsplit('/',1)[-1]+' '+(route.request.post_data or '')[:160])
    if pad.startswith('/rest/v1/rpc/speler_statistieken'): data = F['stats']
    elif pad.startswith('/rest/v1/rpc/rol_tellingen'): data = [dict(speler_id=F['spelers'][2]['id'], rol='vlagger', aantal=3)]
    elif pad.startswith('/rest/v1/rpc/motm_uitslag'): data = [dict(wedstrijd_id=F['wedstrijden'][2]['id'], speler_id=F['spelers'][0]['id'], stemmen=4, totaal=7), dict(wedstrijd_id=F['wedstrijden'][2]['id'], speler_id=F['spelers'][1]['id'], stemmen=3, totaal=7)]
    elif pad.startswith('/rest/v1/rpc/pas_trainingen_aan'): AANROEPEN.append(route.request.post_data); data = 7
    elif pad.startswith('/rest/v1/rpc/beheer_taken'): data = [dict(prio=1, soort='systeem', titel='Uitslagen en stand worden niet bijgewerkt', sub='De clubsite is niet bereikbaar', link='#/beheer/status'), dict(prio=2, soort='toegang', titel='3 spelers hebben nog geen account', sub=None, link='#/beheer/toegang')]
    elif pad.startswith('/rest/v1/rpc/systeemstatus'): data = dict(ophalen=F['sitestatus'], taken=[dict(naam='ruinen1-ophalen', schema='7 * * * *', laatst=dict(start='2026-12-18T11:07:00+00:00', status='succeeded'), fouten_24u=0), dict(naam='ruinen1-backup', schema='41 3 * * 1', laatst=None, fouten_24u=0)], push_telefoons=3, agenda_links=5, laatste_bericht='2026-12-18T10:00:00+00:00', trainingen_tot='2027-02-10T18:30:00+00:00', back_ups=[dict(naam='ruinen1-2026-12-18.json', op='2026-12-18T11:00:00+00:00')], aanroep_fouten_24u=2)
    elif pad.startswith('/rest/v1/rpc/gebruikers_statistiek'):
        import random as _r; _r.seed(3); nu = __import__('datetime').datetime.now(__import__('datetime').timezone.utc)
        ago = lambda **k: (nu - __import__('datetime').timedelta(**k)).isoformat()
        data = dict(aanvragen_open=1, gebruikers=[
            dict(id=UID, naam='Stefan (jij)', email='beheer@voorbeeld.nl', rol='beheerder', status='actief', eigenaar=True, blakercommissie=False, gekoppeld=True, aangemaakt='2026-12-15T10:00:00Z', laatste_inlog=ago(hours=20), laatst_actief=ago(minutes=1), apparaat='Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36', sessies=2, methode='password', wachtwoord=True, push=1, dagen30=6, indieningen=1, gegeven=14, proosten=5),
            dict(id='a', naam='Maarten', email='maarten@voorbeeld.nl', rol='beheerder', status='actief', eigenaar=False, blakercommissie=True, gekoppeld=True, aangemaakt='2026-12-16T10:00:00Z', laatste_inlog=ago(days=2), laatst_actief=ago(hours=3), apparaat='Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1', sessies=1, methode='otp', wachtwoord=False, push=1, dagen30=4, indieningen=0, gegeven=3, proosten=2),
            dict(id='b', naam='Keeper Zes', email='keeper@voorbeeld.nl', rol='teamlid', status='actief', eigenaar=False, blakercommissie=False, gekoppeld=True, aangemaakt='2026-12-18T10:00:00Z', laatste_inlog=ago(days=2), laatst_actief=ago(days=2), apparaat='Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36', sessies=1, methode='magiclink', wachtwoord=False, push=0, dagen30=1, indieningen=1, gegeven=0, proosten=0),
            dict(id='c', naam=None, email='nieuw@voorbeeld.nl', rol='teamlid', status='actief', eigenaar=False, blakercommissie=False, gekoppeld=False, aangemaakt='2026-12-19T10:00:00Z', laatste_inlog=None, laatst_actief=None, apparaat=None, sessies=0, methode=None, wachtwoord=False, push=0, dagen30=0, indieningen=0, gegeven=0, proosten=0)],
            per_dag=[dict(dag=(nu - __import__('datetime').timedelta(days=29 - i)).date().isoformat(), n=(0 if i < 24 else _r.randint(1, 5))) for i in range(30)],
            verbruik=dict(db_bytes=15_400_000, opslag=[dict(bucket='bewijzen', bytes=1_250_000, n=9), dict(bucket='backups', bytes=420_000, n=2), dict(bucket='logos', bytes=180_000, n=14)],
                rijen=dict(blakers=15, indieningen=3, berichten=42, pushapparaten=3), functies_6u=9, cron_24u=1466, cron_fouten_24u=0))
    elif pad.startswith('/rest/v1/rpc/inlog_check'): data = dict(status=__import__('os').environ.get('INLOG', 'account').split(':')[0], wachtwoord=__import__('os').environ.get('INLOG', '').endswith(':ww'))
    elif pad.startswith('/rest/v1/rpc/aantal_commissieleiders'): data = int(__import__('os').environ.get('LEIDERS', '2'))
    elif pad.startswith('/rest/v1/rpc/mijn_seizoen'): data = dict(wedstrijden=9, goals=4, assists=2, trainingen=20, trainingen_afwezig=3, taken=1, blakers=1, motm=2)
    elif pad.startswith('/rest/v1/rpc/wijzig_rooster'): AANROEPEN.append(route.request.post_data); data = dict(nieuw=1, gewijzigd=3, weg=0, binnenkort=True, voorbeeld=True)
    elif pad.startswith('/rest/v1/rpc/'): data = None
    elif pad.startswith('/functions/v1/'): data = {'verstuurd': 1}
    else:
        t = pad.rsplit('/', 1)[-1]
        data = {'wedstrijden': F['wedstrijden'], 'stand': F['stand'], 'sitestatus': F['sitestatus'], 'spelers': F['spelers'], 'instellingen': F['instellingen'],
                'profielen': ([profiel, dict(id='22222222-2222-2222-2222-222222222222', email='tweede@voorbeeld.nl', rol='beheerder', status='actief', eigenaar=False, speler_id=None), dict(id='33333333-3333-3333-3333-333333333333', email='oud@voorbeeld.nl', rol='teamlid', status='geblokkeerd', eigenaar=False, speler_id=None)] if ROL != 'anon' else []), 'opvallend': [dict(id='o1', soort='staf', onderwerp='Trainer', tekst='zette de juiste wissels', volgorde=1)],
                'wedstrijdrollen': [dict(wedstrijd_id=F['wedstrijden'][1]['id'], speler_id=F['spelers'][0]['id'], rol='koeljoppe'), dict(wedstrijd_id=F['wedstrijden'][1]['id'], speler_id=F['spelers'][1]['id'], rol='koeljoppe'), dict(wedstrijd_id=F['wedstrijden'][3]['id'], speler_id=F['spelers'][5]['id'], rol='koeljoppe'), dict(wedstrijd_id=F['wedstrijden'][3]['id'], speler_id=F['spelers'][2]['id'], rol='koeljoppe'), dict(wedstrijd_id=F['wedstrijden'][4]['id'], speler_id=F['spelers'][6]['id'], rol='hapjes'), dict(wedstrijd_id=F['wedstrijden'][4]['id'], speler_id=F['spelers'][7]['id'], rol='hapjes')], 'taakrooster': [dict(id='t1', zoekterm='Havelte', ruinen_thuis=True, taak='koeljoppe', speler_ids=[F['spelers'][3]['id'], F['spelers'][4]['id']], opmerking=None, wedstrijd_id=None), dict(id='t2', zoekterm='De Weide', ruinen_thuis=True, taak='koeljoppe', speler_ids=[], opmerking='Vereniging VV Ruinen', wedstrijd_id=None), dict(id='t3', zoekterm='Hollandscheveld', ruinen_thuis=False, taak='hapjes', speler_ids=[], opmerking=None, wedstrijd_id=F['wedstrijden'][4]['id'])], 'kratje': [dict(wedstrijd_id=F['wedstrijden'][1]['id'], status='niet_nagekomen')], 'opstellingen': F['opstellingen'], 'doelpunten': F['doelpunten'], 'kaarten': F['kaarten'], 'blakers': [dict(id='b1', speler_id=F['spelers'][0]['id'], reden='Kratje bier vergeten', prijs=1, status='open', datum='2026-12-10', toelichting='Thuiswedstrijd tegen SC Erica 1'), dict(id='b2', speler_id=F['spelers'][1]['id'], reden='Te laat', prijs=1, status='ingelost', datum='2026-12-01', toelichting=None, aangemaakt_op='2026-12-01T19:00:00+00:00', ingelost_op='2026-12-02T12:00:00+00:00', regel_id='r1'), dict(id='b5', speler_id=F['spelers'][0]['id'], reden='Te laat', prijs=1, status='ingelost', datum='2026-12-01', toelichting=None, aangemaakt_op='2026-12-01T19:00:00+00:00', ingelost_op='2026-12-05T12:00:00+00:00', regel_id='r1'), dict(id='b3', speler_id=F['spelers'][5]['id'], reden='Shirtje niet in de zak', prijs=1, status='open', datum='2026-12-18', toelichting=None, aangemaakt_op='2026-12-18T09:00:00+00:00', gegeven_door='Speler Een', gegeven_door_id='22222222-2222-2222-2222-222222222222'), dict(id='b4', speler_id=F['spelers'][5]['id'], reden='Geen polo', prijs=1, status='open', datum='2026-12-13', toelichting=None)], 'agenda_sleutels': [dict(sleutel='abc')], 'tegenstanders': [dict(naam=n, logo_pad='x.png') for n in ['FC Zuidwolde 1', 'Hardenberg \'85 1', 'De Weide 1', 'Pesse 1', 'Beilen 1', 'Hoogeveen 1']], 'seizoenen': [dict(id='2025-2026', start='2025-08-01', eind='2026-06-30', actief=False), dict(id='2026-2027', start='2026-08-01', eind='2027-06-30', actief=True)],
                'trainingen': [dict(id='aaaaaaaa-0000-0000-0000-000000000001', seizoen='2026-2027', begin='2026-12-22T18:30:00+00:00', eind='2026-12-22T20:00:00+00:00', locatie='Sportpark De Wolfsakker', status='gepland', opmerking=None, bijgewerkt_op='2026-12-18T10:00:00+00:00'),
                               dict(id='aaaaaaaa-0000-0000-0000-000000000002', seizoen='2026-2027', begin='2026-12-24T18:30:00+00:00', eind='2026-12-24T20:00:00+00:00', locatie=None, status='afgelast', opmerking='Kerst', bijgewerkt_op='2026-12-18T10:00:00+00:00'),
                               dict(id='aaaaaaaa-0000-0000-0000-000000000003', seizoen='2026-2027', begin='2027-01-05T18:30:00+00:00', eind='2027-01-05T20:00:00+00:00', locatie=None, status='gepland', opmerking=None, bijgewerkt_op='2026-12-18T10:00:00+00:00')],
                'trainingsafmeldingen': [dict(training_id='aaaaaaaa-0000-0000-0000-000000000001', speler_id=F['spelers'][2]['id']), dict(training_id='aaaaaaaa-0000-0000-0000-000000000003', speler_id=F['spelers'][5]['id'])],
                'trainingsredenen': [dict(training_id='aaaaaaaa-0000-0000-0000-000000000001', speler_id=F['spelers'][2]['id'], reden='Werk')],
                'trainingsschema': [dict(id='s1', weekdag=2, begintijd='19:30:00', eindtijd='21:00:00', locatie='Sportpark De Wolfsakker'), dict(id='s2', weekdag=4, begintijd='19:30:00', eindtijd='21:00:00', locatie=None)],
                'afmeldingen': [dict(wedstrijd_id=F['wedstrijden'][3]['id'], speler_id=F['spelers'][0]['id'], antwoord='ja'), dict(wedstrijd_id=F['wedstrijden'][3]['id'], speler_id=F['spelers'][1]['id'], antwoord='nee')],
                'afmeldredenen': [dict(wedstrijd_id=F['wedstrijden'][3]['id'], speler_id=F['spelers'][1]['id'], reden='Bruiloft')],
                'push_abonnementen': ([dict(endpoint='https://push.voorbeeld/1', profiel_id=UID, soorten=['blaker_nieuw', 'inlossen', 'regels', 'herinnering', 'beveiliging', 'toegang'])] if __import__('os').environ.get('PUSHAAN') else []), 'motm_stemmen': [],
                'blaker_proosten': [dict(blaker_id='b2', profiel_id='22222222-2222-2222-2222-222222222222')], 'blaker_seizoenen': [dict(seizoen='2025-2026', klassement=[dict(speler_id='x', naam='Speler Een', aantal=7), dict(speler_id='y', naam='Speler Twee', aantal=5)], ingelost=9)],
                'verjaardag_verzoeken': [dict(id='v1', speler_id=F['spelers'][1]['id'], oud_dag=3, oud_maand=3, dag=4, maand=3, reden='Typfout', status='open', ingediend_op='2026-12-18T10:00:00+00:00')],
                'blaker_bezwaren': [dict(id='z1', blaker_id='b1', speler_id=F['spelers'][int(__import__('os').environ.get('Z1', '0'))]['id'], reden='Ik was er wel op tijd', status='open', ingediend_op='2026-12-18T10:00:00+00:00'), dict(id='z2', blaker_id='b2', speler_id=F['spelers'][1]['id'], reden='Niet eerlijk', status='afgewezen', toelichting='Wel te laat', beslist_door_naam='Speler Een', ingediend_op='2026-12-02T10:00:00+00:00')],
                'blaker_indieningen': [dict(blaker_id='b2', speler_id=F['spelers'][k % 8]['id'], foto_pad=None, duim_pad=f'muur/00000000-0000-0000-0000-{k}.jpg', status='goedgekeurd', beoordeeld_op=f'2026-12-{18 - k * 2:02d}T20:00:00+00:00') for k in range(9) for _ in range(1 + (k % 3 == 0))] if __import__('os').environ.get('MUUR') else [dict(id='i3', blaker_id='b2', speler_id=F['spelers'][1]['id'], door=UID, foto_pad=None, duim_pad='muur/00000000-0000-0000-0000-000000000001.jpg', opmerking=None, status='goedgekeurd', reden=None, ingediend_op='2026-12-02T10:00:00+00:00', beoordeeld_op='2026-12-02T12:00:00+00:00'), dict(id='i1', blaker_id='b1', speler_id=F['spelers'][0]['id'], door=UID, foto_pad='u/f.jpg', opmerking='Dienblad na de wedstrijd', status='ingediend', reden=None, ingediend_op='2026-12-18T10:00:00+00:00', beoordeeld_op=None),
                                       dict(id='i2', blaker_id='b2', speler_id=F['spelers'][5]['id'], door=UID, foto_pad=None, opmerking=None, status='afgekeurd', reden='Geen bier op de foto', ingediend_op='2026-12-10T10:00:00+00:00', beoordeeld_op='2026-12-11T10:00:00+00:00', beoordeeld_door_naam='Speler Een')],
                'berichten': [dict(id=2, titel='Training afgelast', tekst='Woensdag geen training', url='http://127.0.0.1:8000/#/trainingen', op='2026-12-18T10:00:00+00:00'), dict(id=1, titel='Kratje bier', tekst='Jij neemt morgen het kratje mee', url=None, op='2026-12-10T18:00:00+00:00')],
                'mededelingen': [dict(id=1, tekst='Zaterdag na de wedstrijd barbecue', door=UID, geplaatst_op='2026-12-17T10:00:00+00:00', tot='2026-12-30', push=True)],
                'trainingsrust': [dict(id=1, van='2026-12-19', tot='2027-01-04', omschrijving='Kerstvakantie')], 'toegangsaanvragen': [],
                'wijzigingen': [dict(id=1, tabel='wedstrijden', actie='UPDATE', door=UID, op='2026-12-17T21:00:00+00:00', oud=dict(thuisteam='Ruinen 1', uitteam='Pesse 1', goals_thuis=None, goals_uit=None), nieuw=dict(thuisteam='Ruinen 1', uitteam='Pesse 1', goals_thuis=3, goals_uit=3)), dict(id=2, tabel='trainingen', actie='INSERT', door=UID, op='2026-12-18T09:00:00+00:00', oud=None, nieuw=dict(begin='2026-12-22T18:30:00+00:00', status='gepland')), dict(id=3, tabel='wedstrijden', actie='UPDATE', door=None, op='2026-12-18T09:00:00+00:00', oud={}, nieuw={})],
                'statuten': [dict(id='r2', tekst='Kratje bier vergeten', prijs=2, volgorde=2, gearchiveerd=False), dict(id='r1', tekst='Te laat op de training', prijs=1, volgorde=1, gearchiveerd=False)]}.get(t, [])
        if t == 'profielen' and 'id=eq.' in url: data = [x for x in data if ('id=eq.' + x['id']) in url]
        acc = route.request.headers.get('accept', '')
        if 'vnd.pgrst.object' in acc and isinstance(data, list): data = data[0] if data else None
    route.fulfill(status=200, content_type='application/json', body=json.dumps(data))
fouten = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='nl-NL', timezone_id='Europe/Amsterdam')
    ctx.route('**/*.supabase.co/**', antwoord)
    if ROL != 'anon':
        sessie = {'access_token': 'x.y.z', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(__import__('datetime').datetime.fromisoformat(__import__('os').environ['DATUM']).timestamp() if __import__('os').environ.get('DATUM') else time.time()) + 3600, 'refresh_token': 'r',
                  'user': {'id': UID, 'email': profiel['email'], 'aud': 'authenticated', 'role': 'authenticated'}}
        ctx.add_init_script(f"localStorage.setItem('sb-fjflshepxnizrcrhxgqs-auth-token', {json.dumps(json.dumps(sessie))});")
    import os, datetime
    if os.environ.get('DONKER'): ctx = None
    pg = (ctx or b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='nl-NL', timezone_id='Europe/Amsterdam', color_scheme='dark')).new_page()
    if ctx is None:
        pg.context.route('**/*.supabase.co/**', antwoord)
        if ROL != 'anon': pg.context.add_init_script(f"localStorage.setItem('sb-fjflshepxnizrcrhxgqs-auth-token', {json.dumps(json.dumps(sessie))});")
    if os.environ.get('DATUM'): pg.clock.set_fixed_time(datetime.datetime.fromisoformat(os.environ['DATUM']))
    if os.environ.get('PUSHAAN'): pg.add_init_script("Object.defineProperty(window,'PushManager',{value:function(){}});window.Notification=window.Notification||function(){};navigator.serviceWorker&&Object.defineProperty(navigator.serviceWorker,'ready',{get:()=>Promise.resolve({pushManager:{getSubscription:()=>Promise.resolve({endpoint:'https://push.voorbeeld/1'})}})});")
    if os.environ.get('ALSAPP'): pg.add_init_script("const _m=window.matchMedia.bind(window);window.matchMedia=(q)=>q.includes('standalone')?{matches:true,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}:_m(q);Object.defineProperty(Notification,'permission',{get:()=>'default'});")
    if os.environ.get('ONLINE'):
        def ws(w):
            def bericht(m):
                try: jr, ref, topic, ev, pl = json.loads(m)
                except Exception: return
                w.send(json.dumps([jr, ref, topic, 'phx_reply', {'status': 'ok', 'response': {'postgres_changes': []} if ev == 'phx_join' else {}}]))
                if ev == 'phx_join':
                    n = int(os.environ['ONLINE'])
                    w.send(json.dumps([None, None, topic, 'presence_state', {f'p{i}': {'metas': [{'phx_ref': f'r{i}'}]} for i in range(n)}]))
            w.on_message(bericht)
        pg.route_web_socket('**/realtime/v1/websocket**', ws)
    pg.on('pageerror', lambda e: fouten.append(str(e)))
    pg.on('console', lambda m: fouten.append(m.text) if m.type == 'error' else None)
    paginas = sys.argv[2].replace('WID', 'w/' + F['wedstrijden'][1]['id']).split(',') if len(sys.argv) > 2 else ['']
    for i, r in enumerate(paginas):
        pg.goto(f'http://127.0.0.1:8000/{os.environ.get("PAD", "")}#/{r}'); pg.wait_for_timeout(1500)
        if os.environ.get('PLAK'):
            pg.fill('#plak', open(os.environ['PLAK']).read()); pg.click('text=Lees de tekst'); pg.wait_for_timeout(500)
        if os.environ.get('JS'):
            pg.on('dialog', lambda d: (fouten.append('DIALOOG: ' + d.message[:200]) if os.environ.get('TOON_DIALOOG') else None, d.accept()))
            pg.evaluate(os.environ['JS']); pg.wait_for_timeout(800)
        pg.screenshot(path=f'/tmp/shot-{ROL}-{i}.png', full_page=True)
        print(r or 'team', '->', pg.inner_text('#inhoud')[:int(os.environ.get('LEN','160'))].replace('\n', ' | '))
    b.close()
print('AANROEPEN:', AANROEPEN)
print('FOUTEN:', fouten)
