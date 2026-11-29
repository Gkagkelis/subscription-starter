import sys,csv
sys.path.insert(0,sys.argv[1]); import jsonstat
RAW,OUT=sys.argv[2],sys.argv[3]
w=csv.writer(open(f'{OUT}/activity_lfs2025_national.csv','w',newline=''))
w.writerow(['dataset','table','sex','age','category','value','unit','status_flag','source'])
AGES={'Y15-19','Y20-24','Y25-29','Y30-34','Y35-39','Y40-44','Y45-49','Y50-54','Y55-59','Y60-64','Y65-69','Y70-74','Y_GE75','Y_GE15','Y15-24','Y25-64','Y65-74','Y_GE65','Y15-64','Y15-74','Y25-74','Y55-64','Y55-74','Y50-74','Y15-29'}
for ds,cat,unitf in [('lfsa_pganws','wstatus','THS_PER'),('lfsa_egaps','wstatus','THS_PER'),('lfsa_igar','reason','PC_POP')]:
    _,rows,_=jsonstat.to_rows(f'{RAW}/{ds}.json')
    for r in sorted(rows,key=lambda r:(r['sex'],r['age'],r[cat])):
        if r['age'] not in AGES or r['unit']!=unitf: continue
        w.writerow([ds,{'lfsa_pganws':'labour status','lfsa_egaps':'employed by professional status','lfsa_igar':'outside labour force not seeking work, main reason (% of total population of age group)'}[ds],r['sex'],r['age'],r[cat],r['value'],r['unit'],r['status'],f'Eurostat {ds}, LFS annual 2025'])
_,rows,_=jsonstat.to_rows(f'{RAW}/spr_pns_ben.json')
for r in sorted(rows,key=lambda r:(r['time'],r['spdepb'],r['sex'])):
    if r['spdepm']!='TOTAL': continue
    w.writerow(['spr_pns_ben','pension beneficiaries (persons; one person may hold several pension types; TOTAL counts persons once)',r['sex'],'all',f"{r['spdepb']}|{r['time']}",r['value'],'PER',r['status'],'Eurostat spr_pns_ben (ESSPROS)'])
# degurba
w2=csv.writer(open(f'{OUT}/degurba_region.csv','w',newline=''))
w2.writerow(['geo','measure','deg_urb','value','share','unit','source','note'])
_,rows,_=jsonstat.to_rows(f'{RAW}/lfst_r_lfsd2hh.json')
d={(r['geo'],r['deg_urb']):r['value'] for r in rows}
for geo in ['EL30','EL52','EL53','EL51','EL54','EL61','EL64','EL63','EL65','EL62','EL41','EL42','EL43','EL']:
    for du in ['DEG1','DEG2','DEG3']:
        v=d.get((geo,du)); t=d.get((geo,'TOTAL'))
        w2.writerow([geo,'private households',du,v if v is not None else '',round(v/t,4) if v is not None and t else '','THS_HH','Eurostat lfst_r_lfsd2hh, LFS 2025','household-based share (not persons); blank = not published (confidential/unreliable or category absent)'])
_,rows,_=jsonstat.to_rows(f'{RAW}/lfst_r_pgauwsn.json')
d={(r['deg_urb'],r['sex'],r['age']):r['value'] for r in rows if r['wstatus']=='POP' and r['citizen']=='TOTAL'}
for s in ['T','M','F']:
  for du in ['DEG1','DEG2','DEG3']:
    v=d.get((du,s,'Y_GE15')); t=d.get(('TOTAL',s,'Y_GE15'))
    w2.writerow(['EL',f'persons aged 15+ in private households, sex={s}',du,v,round(v/t,4) if v and t else '','THS_PER','Eurostat lfst_r_pgauwsn, LFS 2025','national only; no NUTS2 population-by-DEGURBA table found'])
_,rows,_=jsonstat.to_rows(f'{RAW}/edat_lfs_9913.json')
w3=csv.writer(open(f'{OUT}/edu_degurba_lfs2025_national.csv','w',newline=''))
w3.writerow(['geo','sex','age','deg_urb','isced','pct','flag','source'])
for r in sorted(rows,key=lambda r:(r['sex'],r['age'],r['deg_urb'],r['isced11'])):
    if r['isced11'] in('ED0-2','ED3_4','ED5-8'): w3.writerow(['EL',r['sex'],r['age'],r['deg_urb'],r['isced11'],r['value'],r['status'],'Eurostat edat_lfs_9913, LFS 2025'])
_,rows,_=jsonstat.to_rows(f'{RAW}/edat_lfs_9918.json')
w4=csv.writer(open(f'{OUT}/edu_lfs2025_region.csv','w',newline=''))
w4.writerow(['geo','sex','age','isced','pct','flag','source'])
for r in sorted(rows,key=lambda r:(r['geo'],r['sex'],r['age'],r['isced11'])):
    if r['citizen']=='TOTAL' and r['isced11'] in('ED0-2','ED3_4','ED5-8'): w4.writerow([r['geo'],r['sex'],r['age'],r['isced11'],r['value'],r['status'],'Eurostat edat_lfs_9918, LFS 2025'])
