import json,glob,csv,sys
AUX,OUT=sys.argv[1],sys.argv[2]
reg={'EL51':[1,2,3,4,5],'EL52':[6,7,8,9,10,11,12,13],'EL53':[14,15,16,17],'EL54':[18,19,20,21],'EL61':[22,23,24,25],'EL62':[26,27,28,29],'EL63':[30,31,32],'EL64':[33,34,35,36,37],'EL30':[38,40,41,60,61,62,63,64],'EL65':[43,44,45,46,47],'EL41':[48,49,50],'EL42':[51,52],'EL43':[53,54,55,56],'ABROAD':[57]}
ep2reg={e:r for r,l in reg.items() for e in l}
P={2:'ND',4:'SYRIZA',106:'PASOK_KINAL',3:'KKE',157:'SPARTIATES',108:'EL',131:'NIKI',123:'PLEFSI',122:'MERA25',158:'FONI_LOGIKIS',44:'ANTARSYA',15:'EK'}
cols=list(P.values())+['OTHERS']
src='Ministry of Interior official results platform, ekloges-prev.singularlogic.eu/2023/june (dyn/v/ep_<id>.js, file Updated field)'
rows=[]
for f in glob.glob(f'{AUX}/2023__june__dyn__v__ep_*.js'):
    d=json.load(open(f,encoding='utf-8-sig')); s=json.load(open(f.replace('__dyn__','__stat__'),encoding='utf-8-sig'))
    r={'constituency_id':d['EP_ID'],'constituency':s['Descr'],'geo':ep2reg[d['EP_ID']],'registered':d['Gramenoi'],'valid':d['Egkyra'],'invalid':d['Akyra'],'blank':d['Leyka'],'stations_counted':d.get('NumTm'),'stations_total':s.get('CountTm'),'updated':d['Updated']}
    r['voted']=r['valid']+r['invalid']+r['blank']
    for c in cols: r[c]=0
    for p in d['party']:
        r[P.get(p['PARTY_ID'],'OTHERS')]+=p['VOTES']
    rows.append(r)
rows.sort(key=lambda r:r['constituency_id'])
base=['constituency_id','constituency','geo','registered','voted','valid','invalid','blank','stations_counted','stations_total','updated']
with open(f'{OUT}/v2023b_constituency_results.csv','w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=base+cols+['source']); w.writeheader()
    for r in rows: r['source']=src; w.writerow(r)
names={'EL30':'Αττική','EL52':'Κεντρική Μακεδονία','EL53':'Δυτική Μακεδονία','EL51':'Ανατολική Μακεδονία και Θράκη','EL54':'Ήπειρος','EL61':'Θεσσαλία','EL64':'Στερεά Ελλάδα','EL63':'Δυτική Ελλάδα','EL65':'Πελοπόννησος','EL62':'Ιόνια Νησιά','EL41':'Βόρειο Αιγαίο','EL42':'Νότιο Αιγαίο','EL43':'Κρήτη','ABROAD':'Εκλογική περιφέρεια Εξωτερικού (εκλογείς εξωτερικού, κάλπες στο εξωτερικό)'}
nums=['registered','voted','valid','invalid','blank']+cols
agg={}
for r in rows:
    a=agg.setdefault(r['geo'],{k:0 for k in nums})
    for k in nums: a[k]+=r[k]
nat={k:sum(a[k] for a in agg.values()) for k in nums}
epik=json.load(open(f'{AUX}/2023__june__dyn1__v__epik_1.js',encoding='utf-8-sig'))
with open(f'{OUT}/v2023b_region_results.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['geo','region_name']+nums+['turnout_pct_of_register','blank_invalid_pct_of_voted']+[c+'_pct_valid' for c in cols]+['source'])
    for g in list(names)+['EL_SUM']:
        a=nat if g=='EL_SUM' else agg[g]
        w.writerow([g,'Σύνολο (άθροισμα 59 περιφερειών)' if g=='EL_SUM' else names[g]]+[a[k] for k in nums]+[round(a['voted']/a['registered']*100,2),round((a['blank']+a['invalid'])/a['voted']*100,2)]+[round(a[c]/a['valid']*100,2) for c in cols]+[src+'; aggregated by constituency->NUTS2 mapping'])
    w.writerow(['EL_OFFICIAL_EPIK','Επικράτεια (επίσημο αρχείο dyn1/v/epik_1.js)',epik['Gramenoi'],epik['Egkyra']+epik['Akyra']+epik['Leyka'],epik['Egkyra'],epik['Akyra'],epik['Leyka']]+['']*len(cols)+[round((epik['Egkyra']+epik['Akyra']+epik['Leyka'])/epik['Gramenoi']*100,2),'']+['']*len(cols)+[f"epik_1.js Updated {epik['Updated']}; Gramenoi differs from sum of constituency files (see SOURCES.md)"])
print(nat); print('epik',epik['Gramenoi'],epik['Egkyra'],epik['Akyra'],epik['Leyka'])
pv={P.get(p['PARTY_ID'],'OTHERS'):0 for p in epik['party']}
for p in epik['party']: pv[P.get(p['PARTY_ID'],'OTHERS')]+=p['VOTES']
print({c:(pv.get(c),nat[c]) for c in cols if pv.get(c)!=nat[c]})
