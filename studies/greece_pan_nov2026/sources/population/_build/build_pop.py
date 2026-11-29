import sys,csv,json
sys.path.insert(0,sys.argv[1]); import jsonstat
ids,rows,d=jsonstat.to_rows(sys.argv[2]); out=sys.argv[3]
names={'EL30':'Αττική','EL41':'Βόρειο Αιγαίο','EL42':'Νότιο Αιγαίο','EL43':'Κρήτη','EL51':'Ανατολική Μακεδονία και Θράκη','EL52':'Κεντρική Μακεδονία','EL53':'Δυτική Μακεδονία','EL54':'Ήπειρος','EL61':'Θεσσαλία','EL62':'Ιόνια Νησιά','EL63':'Δυτική Ελλάδα','EL64':'Στερεά Ελλάδα','EL65':'Πελοπόννησος','EL':'Ελλάδα (σύνολο)'}
def grp(a):
    if a=='Y_OPEN': return '75+'
    if a in('TOTAL','Y_LT1','UNK'): return None
    n=int(a[1:])
    if n<17: return None
    for lo,hi,l in [(17,24,'17-24'),(25,34,'25-34'),(35,44,'35-44'),(45,54,'45-54'),(55,64,'55-64'),(65,74,'65-74')]:
        if lo<=n<=hi: return l
    return '75+'
agg={}; unk={}
for r in rows:
    if r['time']!='2025' or r['sex']=='T': continue
    if r['age']=='UNK': unk[(r['geo'],r['sex'])]=r['value']
    g=grp(r['age'])
    if g: agg[(r['geo'],r['sex'],g)]=agg.get((r['geo'],r['sex'],g),0)+r['value']
order=['17-24','25-34','35-44','45-54','55-64','65-74','75+']
with open(out,'w',newline='') as f:
    w=csv.writer(f); w.writerow(['geo','region_name','sex','age_group','population_2025_01_01','source'])
    for geo in names:
        for s in ['M','F']:
            for g in order: w.writerow([geo,names[geo],s,g,agg[(geo,s,g)],'Eurostat demo_r_d2jan (single-year ages summed), 2025-01-01'])
tot={geo:sum(v for (g2,s,a),v in agg.items() if g2==geo) for geo in names}
print('17+ totals',tot); print('UNK',{k:v for k,v in unk.items() if v})
print('sum regions',sum(v for k,v in tot.items() if k!='EL'))
