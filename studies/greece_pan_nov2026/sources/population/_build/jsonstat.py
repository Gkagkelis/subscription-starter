import json, sys, itertools, csv
def to_rows(path):
    d=json.load(open(path))
    ids=d['id']; size=d['size']
    cats=[]
    for k in ids:
        idx=d['dimension'][k]['category']['index']
        if isinstance(idx,list): idx={c:i for i,c in enumerate(idx)}
        cats.append(sorted(idx,key=lambda c:idx[c]))
    vals=d['value']; st=d.get('status',{})
    if isinstance(vals,list): vals={str(i):v for i,v in enumerate(vals) if v is not None}
    rows=[]
    mult=[1]*len(size)
    for i in range(len(size)-2,-1,-1): mult[i]=mult[i+1]*size[i+1]
    for key,v in vals.items():
        n=int(key); rec={}
        for i,k in enumerate(ids):
            rec[k]=cats[i][(n//mult[i])%size[i]]
        rec['value']=v; rec['status']=st.get(key,'') if isinstance(st,dict) else ''
        rows.append(rec)
    return ids,rows,d
if __name__=='__main__':
    ids,rows,d=to_rows(sys.argv[1])
    w=csv.DictWriter(sys.stdout,fieldnames=ids+['value','status']); w.writeheader(); w.writerows(rows)
