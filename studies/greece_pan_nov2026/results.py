"""Συγχώνευση AI persona + αποτελέσματα + εκτίμηση (όροφοι 1–2, κανόνες) + κλείδωμα.
  python3 -I studies/greece_pan_nov2026/results.py
"""
import csv, glob, hashlib, json, os, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(HERE, 'questionnaire'))
sys.path.insert(0, os.path.join(ROOT, 'research-engine'))
import questions as Q  # noqa: E402
from floor2.twofloor import Floor2Config, apply_rules  # noqa: E402

RUN = os.path.join(HERE, 'run')
PARTIES = Q.PARTIES
SAM = Q.SAMARAS
RULES = json.load(open(os.path.join(ROOT, 'research-engine', 'floor2', 'data', 'gr_rules.json'), encoding='utf-8'))['estimate']['by_pool']
F_R, F_L = RULES['right_of_ND']['near_threshold_factor'], RULES['left']['near_threshold_factor']
BLOCS = {'right_of_ND': ['Ελληνική Λύση', 'ΝΙΚΗ', 'Φωνή Λογικής', 'Σπαρτιάτες', 'Συμμαχία Ελλήνων'],
         'left': ['ΕΛ.Α.Σ. – Αλέξης Τσίπρας', 'ΣΥΡΙΖΑ – Προοδευτική Συμμαχία', 'Νέα Αριστερά', 'Πλεύση Ελευθερίας', 'ΜέΡΑ25']}
NTF = {**{p: F_R for p in BLOCS['right_of_ND']}, **{p: F_L for p in ['Νέα Αριστερά', 'Πλεύση Ελευθερίας', 'ΜέΡΑ25']}}
CFG = Floor2Config(blocs=BLOCS, near_threshold_factor=NTF, threshold=3.0)
NOVOTE3 = {'Λευκό', 'Άκυρο', 'Αποχή', 'Δεν επιθυμώ να απαντήσω'}
NOVOTE2 = {'Μάλλον δεν θα ψηφίσω', 'Σίγουρα δεν θα ψηφίσω'}
UND = 'Δεν έχω αποφασίσει'
FINE = {'Q10': 'Q10c', 'Q11': 'Q11c', 'Q18': 'Q18c'}


def dist(rows, key, multi=False):
    c = defaultdict(float)
    for r in rows:
        v = r.get(key)
        if v is None:
            continue
        for x in (v if multi else [v]):
            c[x] += 1
    n = len(rows)
    return {k: round(100 * v / n, 1) for k, v in sorted(c.items(), key=lambda x: -x[1])}


def estimate(rows, key):
    """Εκτίμηση επί των εγκύρων: εξαιρούνται όσοι δεν θα ψηφίσουν· αναποφάσιστοι → όπως οι αποφασισμένοι της ίδιας ομάδας ψήφου 2023
    (αν η ομάδα έχει < 5 αποφασισμένους, όπως όλοι οι αποφασισμένοι)· μετά κανόνες ορίου ανά δεξαμενή (όροφος 2)."""
    vot = [r for r in rows if r[key] not in NOVOTE3 and r['Q2'] not in NOVOTE2]
    dec = [r for r in vot if r[key] != UND]
    grp = defaultdict(lambda: defaultdict(float)); allc = defaultdict(float)
    for r in dec:
        grp[r['Q7']][r[key]] += 1; allc[r[key]] += 1
    tot = defaultdict(float)
    for r in dec:
        tot[r[key]] += 1
    n_und = 0
    for r in vot:
        if r[key] != UND:
            continue
        n_und += 1
        g = grp[r['Q7']] if sum(grp[r['Q7']].values()) >= 5 else allc
        s = sum(g.values())
        for k, v in g.items():
            tot[k] += v / s
    raw = {k: 100 * v / sum(tot.values()) for k, v in tot.items()}
    ruled = apply_rules(CFG, dict(tot))
    T = sum(ruled.values())
    fin = {k: round(100 * v / T, 1) for k, v in sorted(ruled.items(), key=lambda x: -x[1])}
    return dict(final=fin, before_rules={k: round(v, 1) for k, v in sorted(raw.items(), key=lambda x: -x[1])}, n_voters=len(vot), n_undecided=n_und)


def main():
    st = {r['pid']: r for r in json.load(open(os.path.join(RUN, 'stage2.json'), encoding='utf-8'))}
    ai = {}
    for f in sorted(glob.glob(os.path.join(HERE, 'ai_persona', 'out', 'batch_*.json'))):
        ai.update(json.load(open(f, encoding='utf-8')))
    assert len(ai) == 1000, len(ai)
    rows = []
    for pid, r in st.items():
        o = ai[pid]
        for q in ['Q2', 'Q4', 'Q5', 'Q6', 'Q9', 'Q12', 'Q13', 'Q17', 'Q19']:
            r[q] = o[q]; r['cls'][q] = 'A'
        for q, c in FINE.items():
            r[q] = o[q]; r['cls'][q] = 'E+A'
        if r.get('Q3') is None:
            r['Q3'] = o['Q3']
        rows.append(r)
    n = len(rows)
    res = dict(label='ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ', n=n, date='2026-11-29')
    res['Q3_intention'] = dist(rows, 'Q3')
    res['Q3_estimate'] = estimate(rows, 'Q3')
    res['Q9_intention'] = dist(rows, 'Q9')
    res['Q9_estimate'] = estimate(rows, 'Q9')
    q8 = dist(rows, 'Q8')
    res['Q9_samaras_bounds_measured'] = dict(lower_sigoura=q8.get('Σίγουρα θα το ψήφιζα', 0),
                                             upper_sigoura_mallon=round(q8.get('Σίγουρα θα το ψήφιζα', 0) + q8.get('Μάλλον θα το ψήφιζα', 0), 1),
                                             note='% επί του συνόλου των 1.000 (Ε8, μετρημένη)')
    # από πού παίρνει ο Σαμαράς
    src = defaultdict(int)
    for r in rows:
        if r['Q9'] == SAM:
            src[r['Q3']] += 1
    res['samaras_from_Q3'] = dict(sorted(src.items(), key=lambda x: -x[1]))
    src7 = defaultdict(int)
    for r in rows:
        if r['Q9'] == SAM:
            src7[r['Q7']] += 1
    res['samaras_from_Q7'] = dict(sorted(src7.items(), key=lambda x: -x[1]))
    res['questions'] = {}
    for q in [f'Q{i}' for i in range(1, 27)]:
        if q in ('Q3', 'Q9'):
            continue
        res['questions'][q] = dict(dist=dist(rows, q, multi=(q == 'Q13')), cls=sorted({r['cls'].get(q, '?') for r in rows}))
    res['class_counts_Q3'] = dict(sorted(defaultdict(int, {k: sum(1 for r in rows if r['cls']['Q3'] == k) for k in ('E', 'A')}).items()))
    # πίνακας Ε3 × Ε7
    xt = defaultdict(lambda: defaultdict(int))
    for r in rows:
        xt[r['Q7']][r['Q3']] += 1
    res['xt_Q7_Q3'] = {k: dict(v) for k, v in xt.items()}
    res['rules'] = dict(near_threshold_factor=NTF, band=[2.0, 4.0], source='floor2/data/gr_rules.json')
    js = json.dumps(res, ensure_ascii=False, indent=1, sort_keys=False)
    open(os.path.join(HERE, 'LOCKED_RESULTS.json'), 'w', encoding='utf-8').write(js)
    h = hashlib.sha256(js.encode('utf-8')).hexdigest()
    open(os.path.join(HERE, 'LOCKED_RESULTS.sha256'), 'w').write(f'{h}  LOCKED_RESULTS.json\n')
    with open(os.path.join(RUN, 'respondents_1000.csv'), 'w', encoding='utf-8', newline='') as f:
        keys = ['pid'] + [f'Q{i}' for i in range(1, 27)]
        w = csv.writer(f); w.writerow(keys + [f'cls_{k}' for k in keys[1:]])
        for r in rows:
            w.writerow([r['pid']] + ['; '.join(r[k]) if isinstance(r.get(k), list) else r.get(k, '') for k in keys[1:]] + [r['cls'].get(k, '') for k in keys[1:]])
    print('sha256', h)
    print('Q3 raw', res['Q3_intention']); print('Q3 est', res['Q3_estimate']); print('Q9 est', res['Q9_estimate'])
    print('bounds', res['Q9_samaras_bounds_measured']); print('from', res['samaras_from_Q3']); print(res['class_counts_Q3'])


if __name__ == '__main__':
    main()
