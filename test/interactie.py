import json, re
import sys; sys.argv = ["x", "beheer"]
exec(open('ui_test.py').read().split('fouten = []')[0])
ID = F['wedstrijden'][0]['id']
F['wedstrijden'][0]['goals_uit'] = 1  # Ruinen scoorde 1 in deze test
verzonden = []
def antw2(route):
    if '/rpc/bewaar_wedstrijd' in route.request.url:
        verzonden.append(json.loads(route.request.post_data)); return route.fulfill(status=200, content_type='application/json', body='null')
    return antwoord(route)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, locale='nl-NL', timezone_id='Europe/Amsterdam')
    ctx.route('**/*.supabase.co/**', antw2)
    sessie = {'access_token': 'x.y.z', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r', 'user': {'id': UID, 'email': 'a@b.nl', 'aud': 'authenticated', 'role': 'authenticated'}}
    ctx.add_init_script(f"localStorage.setItem('sb-fjflshepxnizrcrhxgqs-auth-token', {json.dumps(json.dumps(sessie))});")
    pg = ctx.new_page(); fouten = []; pg.on('pageerror', lambda e: fouten.append(str(e)))
    pg.goto(f'http://127.0.0.1:8000/#/beheer/w/{ID}'); pg.wait_for_timeout(1200)
    for n in ['Keeper Zes', 'Speler Twee', 'Speler Drie']:
        pg.get_by_role('button', name=n, exact=True).first.click()
    pg.get_by_role('button', name='Keeper Zes was keeper').click()
    pg.get_by_role('button', name='+ Doelpunt').click()
    sel = pg.locator('.goalrij select')
    sel.nth(0).select_option(label='Speler Twee'); sel.nth(1).select_option(label='Speler Drie')
    print(pg.locator('text=Klopt met de uitslag').count(), 'klopt-melding')
    pg.get_by_role('button', name='Opslaan').click(); pg.wait_for_timeout(800)
    print(json.dumps(verzonden, indent=1)[:900]); print('FOUTEN', fouten, 'hash', pg.evaluate('location.hash'))
    b.close()
