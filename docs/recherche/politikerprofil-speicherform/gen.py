import yaml,json,html,collections
C=yaml.load(open('committees.yaml'),Loader=yaml.CSafeLoader)
names={}
for c in C:
    names[c['thomas_id']]=(c['name'],None)
    for s in c.get('subcommittees',[]): names[c['thomas_id']+s['thomas_id']]=(s['name'],c['thomas_id'])
d=json.load(open('derived.json'))
L=yaml.load(open('legislators.yaml'),Loader=yaml.CSafeLoader)
leg={l['id']['bioguide']:l for l in L}
def nm(b):
    l=leg.get(b); 
    if not l: return b
    t=l['terms'][-1]; return f"{l['name'].get('official_full')} ({t['party'][0]}-{t['state']})"
def de(s): return f"{s[8:10]}.{s[5:7]}.{s[:4]}" if s else '–'
def periods(b,code):
    out=[];start=None;role=None
    for date,c,kind,v in d['events'].get(b,[]):
        if c!=code: continue
        if kind=='eintritt': start=date; role=v[0]
        elif kind=='austritt': out.append((start,date,role)); start=None
    if start: out.append((start,None,role))
    return out
CSS="""h1{margin:0;font-size:24px}.sub{color:var(--muted-foreground)}.card{border:1px solid var(--border);border-radius:var(--radius);padding:14px 16px;margin:16px 0}
h2{font-size:17px;margin:0 0 10px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:5px 8px;border-bottom:1px solid var(--border);vertical-align:top}
th{font-size:12px;color:var(--muted-foreground);text-transform:uppercase;letter-spacing:.03em}.tag{display:inline-block;font-size:11px;padding:1px 6px;border-radius:9px;margin-left:4px}
.q{background:var(--info);color:var(--info-foreground)}.h{background:var(--warning);color:var(--warning-foreground)}.w{background:var(--destructive);color:var(--destructive-foreground)}.ok{background:var(--success);color:var(--success-foreground)}
.note{background:var(--secondary);border-left:3px solid var(--ring);padding:8px 12px;font-size:13px}.sub1{padding-left:26px}
.legend span{margin-right:14px;font-size:13px}code{font-family:var(--font-mono);font-size:12px;background:var(--code-background);padding:1px 4px;border-radius:3px}"""
LEG="""<div class="legend"><span><span class="tag q">Quelle</span> aus congress-legislators, Datum = Tag des Quellstands</span><span><span class="tag h">Hand</span> Handeintrag, hat Vorrang</span><span><span class="tag w">prüfen</span> automatischer Hinweis</span></div>"""
# ---------- Profil Kiley
b='K000401';l=leg[b];t=l['terms'][-1]
codes=sorted({e[1] for e in d['events'][b]}|{k.split('|')[1] for k in d['final'] if k.startswith(b+'|')})
main=[c for c in codes if names[c][1] is None]
rows=[]
for c in main:
    for code in [c]+[s for s in codes if names[s][1]==c]:
        for s,e,role in periods(b,code):
            fin=d['final'].get(f'{b}|{code}')
            cls='sub1' if names[code][1] else ''
            rank=fin[2] if fin and e is None else ''
            status='<span class="tag ok">aktuell</span>' if e is None else ''
            rows.append(f"<tr><td class='{cls}'>{html.escape(names[code][0])} <code>{code}</code></td><td>{html.escape(role or 'Mitglied')}</td><td>{rank}</td><td>{de(s)}<span class='tag q'>Quelle</span></td><td>{de(e)}{'<span class=\"tag q\">Quelle</span>' if e else ''}</td><td>{status}</td></tr>")
party="".join(f"<tr><td>{p['party']}{' (Fraktion: '+p['caucus']+')' if p.get('caucus') else ''}</td><td>{de(p['start'])}</td><td>{de(p['end'])}</td><td><span class='tag q'>Quelle</span></td></tr>" for p in t['party_affiliations'])
prof=f"""<!doctype html><meta charset=utf-8><title>Profil {nm(b)}</title><style>{CSS}</style>
<p class=sub>PROTOTYP · Politikerprofil · echte Daten aus congress-legislators, Verlauf aus 33 Quellständen seit 01.01.2025</p>
<h1>{l['name']['official_full']}</h1><div class=sub>BioGuide <code>{b}</code> · Abgeordneter {t['state']}-{t['district']} · {t['party']}, Fraktion {t['caucus']} · Mandat {de(t['start'])} – {de(t['end'])}</div>
{LEG}
<div class=card><h2>Partei</h2><table><tr><th>Partei</th><th>von</th><th>bis</th><th>Herkunft</th></tr>{party}</table>
<p class=note>Hier liefert die Quelle das <b>rechtliche Datum</b> selbst (Parteiwechsel zum 09.03.2026). Eingetragen wurde es in congress-legislators erst am 24.03.2026.</p></div>
<div class=card><h2>Ausschüsse und Unterausschüsse</h2><table><tr><th>Ausschuss</th><th>Rolle</th><th>Rang</th><th>von</th><th>bis</th><th></th></tr>{''.join(rows)}</table>
<p class=note><span class="tag w">prüfen</span> Am 25.03.2026 verschwand Kiley aus allen Ausschüssen, am 15.07. bzw. 02.09.2026 tauchte er wieder auf. Ob er wirklich ausgeschieden ist (Folge des Parteiwechsels) oder ob das Skript der Quelle ihn als Parteilosen nur nicht zugeordnet hat, sagt die Quelle nicht. Genau hier würde ein Handeintrag ansetzen, z.&nbsp;B.:<br>
<code>{{"bioguide":"K000401","ausschuss":"HSJU","art":"durchgehend","von":"2025-01-21","bis":null,"notiz":"Lücke 25.03.–15.07.2026 ist Quellfehler, Beleg: …"}}</code><br>
Die Profilseite würde die Zeile dann mit <span class="tag h">Hand</span> zeigen, die Quellstände bleiben unverändert gespeichert.</p>
<p class=note>Die Startdaten im Januar bis April 2025 zeigen nur, wann congress-legislators die Listen veröffentlicht hat (Unterausschüsse im House erst am 04.04.2025), nicht wann Kiley rechtlich eingesetzt wurde.</p></div>
"""
open('profil.html','w').write(prof)
# ---------- Ausschuss HSED
code='HSED'
fin=[(k.split('|')[0],v) for k,v in d['final'].items() if k.split('|')[1]==code]
def side(s): 
    m=sorted([x for x in fin if x[1][1]==s],key=lambda x:x[1][2])
    return ''.join(f"<tr><td>{x[1][2]}</td><td>{html.escape(nm(x[0]))}</td><td>{x[1][0]}</td></tr>" for x in m)
subs=[(c,n[0]) for c,n in names.items() if n[1]==code]
subrows=''.join(f"<tr><td>{html.escape(n)} <code>{c}</code></td><td>{sum(1 for k in d['final'] if k.endswith('|'+c))}</td><td>{html.escape(', '.join(nm(k.split('|')[0]) for k,v in d['final'].items() if k.endswith('|'+c) and v[0]))}</td></tr>" for c,n in subs)
ev=sorted([(e[0],bb,e[2]) for bb,es in d['events'].items() for e in es if e[1]==code and e[0]>'2025-02-02'])
evrows=''.join(f"<tr><td>{de(x[0])}<span class='tag q'>Quelle</span></td><td>{html.escape(nm(x[1]))}</td><td>{'Eintritt' if x[2]=='eintritt' else 'Austritt'}</td></tr>" for x in ev)
aus=f"""<!doctype html><meta charset=utf-8><title>Ausschuss {code}</title><style>{CSS}</style>
<p class=sub>PROTOTYP · Ausschussverzeichnis · echte Daten aus congress-legislators</p>
<h1>{names[code][0]}</h1><div class=sub>Code <code>{code}</code> · House · Hauptausschuss · {len(fin)} Mitglieder (Stand 01.12.2026)</div>
{LEG}
<div class=card><h2>Unterausschüsse</h2><table><tr><th>Unterausschuss</th><th>Mitglieder</th><th>Chair / Ranking Member</th></tr>{subrows}</table></div>
<div class=card style="display:flex;gap:24px"><div style="flex:1"><h2>Mehrheit</h2><table><tr><th>Rang</th><th>Name</th><th>Rolle</th></tr>{side('majority')}</table></div>
<div style="flex:1"><h2>Minderheit</h2><table><tr><th>Rang</th><th>Name</th><th>Rolle</th></tr>{side('minority')}</table></div></div>
<div class=card><h2>Verlauf seit Februar 2025</h2><table><tr><th>Datum</th><th>Mitglied</th><th>Änderung</th></tr>{evrows}</table>
<p class=note>Der Austritt von Raúl Grijalva (gestorben 13.03.2025) steht mit 14.03.2025 im Verlauf: Todesfälle trägt congress-legislators schnell nach. Die übrigen Daten sind Tage der Skriptläufe der Quelle und liegen bis zu einige Wochen nach dem eigentlichen Wechsel.</p>
<p class=note>Die Rollenbezeichnungen sind in der Quelle uneinheitlich (<code>Chair</code> hier, <code>Chairman</code> in anderen Ausschüssen). Die Profile würden sie auf eine feste Werteliste abbilden.</p></div>
"""
open('ausschuss.html','w').write(aus)
