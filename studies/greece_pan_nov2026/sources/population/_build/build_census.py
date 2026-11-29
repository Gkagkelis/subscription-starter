import sys,csv
sys.path.insert(0,sys.argv[1]); import jsonstat
RAW,OUT=sys.argv[2],sys.argv[3]
GEOS=['EL30','EL52','EL53','EL51','EL54','EL61','EL64','EL63','EL65','EL62','EL41','EL42','EL43','EL']
AG=['17-24','25-34','35-44','45-54','55-64','65-74','75+']
def single_group(n):
    for lo,hi,l in [(17,24,'17-24'),(25,34,'25-34'),(35,44,'35-44'),(45,54,'45-54'),(55,64,'55-64'),(65,74,'65-74')]:
        if lo<=n<=hi: return l
    return '75+' if n>=75 else None
# ---- activity, census single ages
_,rows,_=jsonstat.to_rows(f'{RAW}/cens_21a_r2.json')
act={}; pop1519={}
for r in rows:
    a=r['age']
    if not a.startswith('Y') or '-' in a or a.startswith('Y_LT'): continue
    if a=='Y_GE85': continue
    n=100 if a=='Y_GE100' else int(a[1:])
    if r['wstatus']=='TOTAL' and 15<=n<=19:
        k=(r['geo'],r['sex']); pop1519.setdefault(k,[0,0]); pop1519[k][1]+=r['value']
        if n>=17: pop1519[k][0]+=r['value']
    g=single_group(n)
    if not g: continue
    k=(r['geo'],r['sex'],g,r['wstatus']); act[k]=act.get(k,0)+r['value']
WS=['TOTAL','EMP','UNE','EDUC','INC','INAC_OTH','UNK']
lab={'EMP':'employed','UNE':'unemployed','EDUC':'student','INC':'retired_or_capital_income','INAC_OTH':'other_inactive_incl_homemakers','UNK':'unknown'}
with open(f'{OUT}/activity_census2021_region_sex_age.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['geo','sex','age_group','status_code','status','persons','share_of_age_group','source'])
    for geo in GEOS:
        for s in ['M','F','T']:
            for g in AG:
                tot=act.get((geo,s,g,'TOTAL'),0)
                for ws in WS[1:]:
                    v=act.get((geo,s,g,ws),0)
                    w.writerow([geo,s,g,ws,lab[ws],v,round(v/tot,4) if tot else '', 'Eurostat cens_21a_r2 (ELSTAT Census 2021, ref. 2021), single-year ages summed'])
# check
for geo in ['EL']:
    t=sum(act.get((geo,'T',g,'TOTAL'),0) for g in AG); print('census 17+ total EL',t, {ws:sum(act.get((geo,'T',g,ws),0) for g in AG) for ws in WS})
# ---- education, census 5-year ages
_,rows,_=jsonstat.to_rows(f'{RAW}/cens_21ae_r2.json')
m5={'Y25-29':'25-34','Y30-34':'25-34','Y35-39':'35-44','Y40-44':'35-44','Y45-49':'45-54','Y50-54':'45-54','Y55-59':'55-64','Y60-64':'55-64','Y65-69':'65-74','Y70-74':'65-74','Y75-79':'75+','Y80-84':'75+','Y_GE85':'75+','Y20-24':'17-24','Y15-19':'17-24'}
ed={'ED0':'ED0-2','ED1':'ED0-2','ED2':'ED0-2','ED3':'ED3-4','ED4':'ED3-4','ED5':'ED5-8','ED6':'ED5-8','ED7':'ED5-8','ED8':'ED5-8','UNK':'UNK','NAP':'NAP'}
edu={}
for r in rows:
    if r['wstatus']!='TOTAL' or r['age'] not in m5 or r['isced11'] not in ed: continue
    v=r['value']
    if r['age']=='Y15-19':
        a,b=pop1519[(r['geo'],r['sex'])]; v=v*a/b
    k=(r['geo'],r['sex'],m5[r['age']],ed[r['isced11']]); edu[k]=edu.get(k,0)+v
with open(f'{OUT}/edu_sex_age_region.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['geo','sex','age_group','isced','persons','share_of_known','source','note'])
    for geo in GEOS:
        for s in ['M','F','T']:
            for g in AG:
                known=sum(edu.get((geo,s,g,e),0) for e in ['ED0-2','ED3-4','ED5-8'])
                for e in ['ED0-2','ED3-4','ED5-8','UNK','NAP']:
                    v=edu.get((geo,s,g,e),0)
                    w.writerow([geo,s,g,e,round(v),round(v/known,4) if e not in('UNK','NAP') and known else '','Eurostat cens_21ae_r2 (ELSTAT Census 2021)',
                      'DERIVED: 20-24 + 15-19 x (pop17-19/pop15-19 from cens_21a_r2); assumes 15-19 education mix uniform by single age (overstates ED0-2 for 17-24)' if g=='17-24' else ''])
for s in ['T']:
    for g in AG:
        known=sum(edu.get(('EL',s,g,e),0) for e in ['ED0-2','ED3-4','ED5-8'])
        print(g,[round(edu.get(('EL',s,g,e),0)/known*100,1) for e in ['ED0-2','ED3-4','ED5-8']])
# ---- employment status x sector
_,rows,_=jsonstat.to_rows(f'{RAW}/cens_21empn_r2.json')
m5b=dict(m5)
emp={}
for r in rows:
    if r['age'] not in m5b or r['wstatus'] in ('TOTAL','NAP'): continue
    nace=r['nace_r2']
    sec={'A':'A_agriculture','O-Q':'O-Q_public_admin_education_health','TOTAL':'TOTAL'}.get(nace)
    if nace not in('TOTAL','A','O-Q'): continue
    v=r['value']
    if r['age']=='Y15-19':
        a,b=pop1519[(r['geo'],r['sex'])]; v=v*a/b
    k=(r['geo'],r['sex'],m5b[r['age']],r['wstatus'],sec); emp[k]=emp.get(k,0)+v
with open(f'{OUT}/emp_status_sector_census2021.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['geo','sex','age_group','emp_status','nace_group','persons','source','note'])
    for geo in GEOS:
        for s in ['M','F','T']:
            for g in AG:
                for ws in ['SAL','SELF_S','SELF_NS','CFAM_COOP','UNK']:
                    for sec in ['TOTAL','A_agriculture','O-Q_public_admin_education_health']:
                        w.writerow([geo,s,g,ws,sec,round(emp.get((geo,s,g,ws,sec),0)),'Eurostat cens_21empn_r2 (ELSTAT Census 2021)',
                          ('17-24 DERIVED as in edu file; ' if g=='17-24' else '')+('O-Q is NOT public sector: includes private schools/clinics, excludes state enterprises' if sec.startswith('O') else '')])
print({ws:round(sum(emp.get(('EL','T',g,ws,'TOTAL'),0) for g in AG)) for ws in ['SAL','SELF_S','SELF_NS','CFAM_COOP','UNK']})
