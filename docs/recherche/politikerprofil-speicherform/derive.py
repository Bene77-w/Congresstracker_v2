import yaml, glob, json, os, collections
snaps=sorted(glob.glob('snap/*.yaml'))
# per date keep last snapshot of the day (order by commit list: commits.txt is newest first)
order={l.split()[0]:i for i,l in enumerate(open('commits.txt'))}
snaps.sort(key=lambda p:(os.path.basename(p)[:10], -order[os.path.basename(p)[11:-5]]))
states=[]
for p in snaps:
    d=os.path.basename(p)[:10]
    data=yaml.load(open(p),Loader=yaml.CSafeLoader) or {}
    st={}
    for code,mems in data.items():
        for m in mems or []:
            st[(m['bioguide'],code)]=(m.get('title') or '', m.get('party'), m.get('rank'))
    states.append((d,st,{c:len(v or []) for c,v in data.items()}))
# events
events=collections.defaultdict(list)
prev={}
for d,st,_ in states:
    for k in set(prev)|set(st):
        a,b=prev.get(k),st.get(k)
        if a==b: continue
        if a is None: events[k[0]].append((d,k[1],'eintritt',b))
        elif b is None: events[k[0]].append((d,k[1],'austritt',a))
        elif a[0]!=b[0]: events[k[0]].append((d,k[1],'rolle',(a[0],b[0])))
    prev=st
json.dump({'dates':[s[0] for s in states],'counts':[s[2] for s in states],'final':{f'{k[0]}|{k[1]}':v for k,v in states[-1][1].items()},'events':events},open('derived.json','w'),default=list)
# interesting members: many events after 2025-03-01
c=collections.Counter({b:sum(1 for e in ev if e[0]>'2025-03-01') for b,ev in events.items()})
print(c.most_common(12))
print([ (s[0], len(s[1])) for s in states])
