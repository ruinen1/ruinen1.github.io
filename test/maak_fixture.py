import json, uuid
W = [("20976481","2026-12-05T11:00:00+00:00","De Weide 1","Ruinen 1",2,0,"gespeeld","Sportpark Schutlanden","Elbe 2","7908 HB Hoogeveen",False),
 (None,"2027-01-24T13:00:00+00:00","Ruinen 1","FC Zuidwolde 1",None,None,"gepland",None,"Wolvenweg 10","7963 BG Ruinen",True),
 (None,"2027-01-30T13:30:00+00:00","FC Hollandscheveld 1","Ruinen 1",None,None,"gepland",None,None,None,True),
 (None,"2027-02-06T15:00:00+00:00","Ruinen 1","Hardenberg '85 1",None,None,"gepland",None,"Wolvenweg 10","7963 BG Ruinen",True),
 (None,"2027-02-14T13:00:00+00:00","Ruinen 1","SVV'04 1",None,None,"gepland",None,"Wolvenweg 10","7963 BG Ruinen",True)]
w=[dict(id=str(uuid.uuid4()),wedstrijdcode=c,seizoen="2026-2027",soort="competitie",aftrap=a,thuisteam=t,uitteam=u,ruinen_thuis=t=="Ruinen 1",tegenstander=u if t=="Ruinen 1" else t,
  sportpark=sp,adres=ad,plaats=pl,goals_thuis=gt,goals_uit=gu,status=s,verzameltijd=None,bron="vvruinen",handmatige_velden=[],bijgewerkt_op="2026-12-16T20:55:46+00:00",tijd_bekend=tb) for c,a,t,u,gt,gu,s,sp,ad,pl,tb in W]
S=[("3e klasse F",1,"FC Zuidwolde 1",11,9,1,1,48,5,28),("3e klasse F",2,"Hardenberg '85 1",12,8,3,1,21,9,27),("3e klasse F",9,"vv Sweel 1",12,3,5,4,23,26,14),
 ("3e klasse F",10,"SVV'04 1",12,4,1,7,15,27,13),("3e klasse F",11,"Ruinen 1",12,3,4,5,14,27,13),("3e klasse F",12,"Dwingeloo 1",12,3,2,7,20,29,11),("3e klasse F",13,"SC Erica 1",12,2,3,7,15,29,9),
 ("Beker poulefase groep 3",1,"Pesse 1",3,3,0,0,14,2,9),("Beker poulefase groep 3",2,"Ruinen 1",3,1,1,1,9,4,4)]
s=[dict(seizoen="2026-2027",poule=p,positie=po,team=t,gs=a,gw=b,gl=c,vl=d,dv=e,dt=f,pt=g) for p,po,t,a,b,c,d,e,f,g in S]
namen=["Speler Een","Speler Twee","Speler Drie","Speler Vier","Speler Vijf","Keeper Zes","Speler Zeven","Speler Acht"]
sp=[dict(id=str(uuid.uuid4()),naam=n,sportlink_naam=n,functie=None,gast=False,actief=True,kan_rijden=False,aangemaakt_door="ophaaltaak") for n in namen]
stats=[dict(speler_id=x["id"],naam=x["naam"],gast=False,wedstrijden=4-i%3,goals=(5-i) if i<5 else 0,assists=(i%4),nul=2 if x["naam"]=="Keeper Zes" else 0,geel=0,rood=0) for i,x in enumerate(sp)]
inst=[{"sleutel":"onderdelen","waarde":{"agenda":True,"afmelden":True,"rijschema":True,"kantine":False,"koeljoppe":True,"blakers":True,"statuten":True}},
 {"sleutel":"verzamelen_thuis_min","waarde":60},{"sleutel":"verzamelen_uit_min","waarde":75},{"sleutel":"autos_per_uitwedstrijd","waarde":4},
 {"sleutel":"min_wedstrijden_ranglijst","waarde":3},{"sleutel":"meest_effectief","waarde":"goals_assists"},{"sleutel":"blaker_waarde","waarde":"1 blaker = 14 bier"},{"sleutel":"stats_vanaf","waarde":"2026-08-01"}]
json.dump(dict(wedstrijden=w,stand=s,sitestatus=dict(id=1,laatst_gelukt="2026-12-16T20:56:12+00:00",laatste_poging="2026-12-16T21:02:10+00:00",storing="De clubsite is niet bereikbaar; dit zijn de laatst bekende gegevens."),
  spelers=sp,stats=stats,instellingen=inst),open("fixture.json","w"))
