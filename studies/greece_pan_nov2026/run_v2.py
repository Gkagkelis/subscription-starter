"""2η έκδοση (Προσθήκη 2 της προκαταχώρισης): τα σύνολα της Ε3 ανά ομάδα ψήφου 2023 τα ορίζουν πραγματικά δεδομένα· η AI persona
ορίζει μόνο ΠΟΙΟ πρόσωπο παίρνει ποια απάντηση μέσα σε κάθε ομάδα.
  python3 -I studies/greece_pan_nov2026/run_v2.py            (κεντρική k=0.70 + ευαισθησία k=0.77)
"""
import csv, glob, hashlib, json, os, sys
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import engine as E  # noqa: E402
import results as RS  # noqa: E402

RUN = os.path.join(HERE, 'run')
POLLS = os.path.join(HERE, 'sources', 'polls')
GRAY_ANS = ['Λευκό', 'Άκυρο', 'Αποχή', 'Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω']
OTH = 'OTHERS'
OFF = {'Νέα Δημοκρατία': 40.56, 'ΣΥΡΙΖΑ': 17.83, 'ΠΑΣΟΚ – ΚΙΝΑΛ': 11.84, 'ΚΚΕ': 7.69}   # % εγκύρων 25/6/2023 (Υπ. Εσωτερικών)
DONOR = ['Νέα Δημοκρατία', 'ΣΥΡΙΖΑ', 'ΠΑΣΟΚ – ΚΙΝΑΛ']
SUBS = ['KKE', 'LOIPA', 'GRAY']
PARTYLIKE = set(RS.PARTIES) | {'Άλλο κόμμα'}


def sub_of(q7):
    if q7 in DONOR:
        return q7
    if q7 == 'ΚΚΕ':
        return 'KKE'
    if q7 in ('Δεν ψήφισα', 'Δεν είχα δικαίωμα ψήφου', 'Λευκό / Άκυρο'):
        return 'GRAY'
    return 'LOIPA'


def metron_total(src):
    d = {}
    for r in csv.DictReader(open(os.path.join(POLLS, f'xt_{src}.csv'), encoding='utf-8')):
        if r['question_id'] == 'Q3' and r['measure'] == 'intention_raw' and r['breakdown'] == 'total':
            s = E.strip_acc(r['answer'])
            k = ('Λευκό/Άκυρο' if 'ΑΚΥΡΟ' in s else 'Αποχή' if 'ΨΗΦΙΣ' in s else 'Δεν έχω αποφασίσει' if 'ΑΝΑΠΟΦ' in s
                 else 'Δεν επιθυμώ να απαντήσω' if s == 'ΔΑ' else OTH if s.startswith('ΛΟΙΠ') else E.norm_party(r['answer']))
            d[k] = d.get(k, 0) + float(r['pct']) / 100
    return d


def split_blank(d):
    d = dict(d); v = d.pop('Λευκό/Άκυρο', 0)
    d['Λευκό'] = d.get('Λευκό', 0) + v / 2; d['Άκυρο'] = d.get('Άκυρο', 0) + v / 2   # ο πίνακας δεν τα χωρίζει (S)
    return d


def flows_wave(src):
    """{ομάδα: ({απάντηση: p}, σύνολο ρητών κομμάτων)} από ένα κύμα. ΓΚΡΙΖΑ (Metron) σπάει με την αναλογία του συνόλου του κύματος."""
    tot = metron_total(src) if src.startswith('metron') else None
    gray_tot = {k: tot[k] for k in ('Λευκό/Άκυρο', 'Αποχή', 'Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω')} if tot else None
    g = defaultdict(lambda: defaultdict(float)); listed = defaultdict(set)
    for r in csv.DictReader(open(os.path.join(POLLS, f'xt_{src}.csv'), encoding='utf-8')):
        if r['question_id'] != 'Q3' or r['breakdown'] != 'recall2023':
            continue
        rec = E.norm_recall(r['breakdown_value']); s = E.strip_acc(r['answer']); v = float(r['pct']) / 100
        if 'ΓΚΡΙΖΑ' in s:
            t = sum(gray_tot.values())
            for k, x in gray_tot.items():
                g[rec][k] += v * x / t
        elif s.startswith('ΑΝ/ΤΟΙ') or 'ΑΝΑΠΟΦ' in s:
            g[rec]['Δεν έχω αποφασίσει'] += v
        elif s.startswith('ΑΠΟΧΗ'):
            g[rec]['Αποχή'] += v
        elif s.startswith('ΛΟΙΠ') or s.startswith('ΑΛΛΟ'):
            g[rec][OTH] += v
        else:
            p = E.norm_party(r['answer']); g[rec][p] += v; listed[rec].add(p)
    return {rec: (split_blank(E._norm(dict(d))), listed[rec]) for rec, d in g.items()}


def donor_targets():
    waves = [flows_wave(s) for s in ('metron_202610', 'metron_202611', 'alco_202610', 'alco_202611')]
    out = {}
    for rec in DONOR:
        acc = defaultdict(float); n = 0; L = set()
        for w in waves:
            if rec in w:
                d, l = w[rec]; n += 1; L |= l
                for k, v in d.items():
                    acc[k] += v
        out[rec] = ({k: v / n for k, v in acc.items()}, L, n)
    return out


def rest_targets(k):
    """Αφαίρεση στη Metron Νοε.: υπόλοιπο ανά απάντηση → ομάδες ΚΚΕ/λοιπά/γκρίζα με πίνακες προέλευσης + IPF (σπόρος: AI persona)."""
    tot = split_blank(metron_total('metron_202611'))
    w = flows_wave('metron_202611')
    s = {rec: k * OFF[rec] / 100 for rec in DONOR}
    known = defaultdict(float)
    for rec in DONOR:
        d, L = w[rec]
        unl = [a for a in tot if a in PARTYLIKE and a not in L or a == OTH]
        ut = sum(tot[a] for a in unl)
        for a, v in d.items():
            if a == OTH:   # «λοιπά» της ομάδας → κόμματα που δεν αναφέρονται ρητά, ανάλογα με το σύνολο
                for b in unl:
                    known[b] += s[rec] * v * tot[b] / ut
            else:
                known[a] += s[rec] * v
    s_rest = 1 - sum(s.values())
    rest = {a: max(tot[a] - known[a], 0.0) for a in tot}
    t = sum(rest.values()); rest = {a: v * s_rest / t for a, v in rest.items()}
    ssub = {'KKE': k * OFF['ΚΚΕ'] / 100, 'GRAY': 1 - k}
    ssub['LOIPA'] = s_rest - ssub['KKE'] - ssub['GRAY']
    orig = defaultdict(dict)
    for r in csv.DictReader(open(os.path.join(POLLS, 'metron_202611_origin.csv'), encoding='utf-8')):
        o = r['origin_recall2023']; sub = 'KKE' if o == 'ΚΚΕ' else 'GRAY' if 'ΓΚΡΙΖΑ' in o else 'LOIPA' if o in ('ΛΟΙΠΑ', 'Ελληνική Λύση') else None
        if sub:
            orig[r['intention']][sub] = orig[r['intention']].get(sub, 0) + float(r['pct'])
    fixed = {}   # (sub, απάντηση) -> μάζα
    for intent, cols in (('ΕΛΑΣ', ['ΕΛ.Α.Σ. – Αλέξης Τσίπρας']), ('Ελπίδα για τη Δημοκρατία', ['Ελπίδα για τη Δημοκρατία – Μαρία Καρυστιανού']),
                         ('Αναποφάσιστοι/ΔΑ', ['Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω'])):
        o = orig[intent]; ot = sum(o.values())
        for c in cols:
            for sub in SUBS:
                fixed[(sub, c)] = rest[c] * o.get(sub, 0) / ot
    return rest, ssub, fixed, s


def ipf_rest(rest, ssub, fixed, seed):
    cols = list(rest)
    M = np.array([[fixed.get((sb, c), seed[sb].get(c, 0) + 0.5) for c in cols] for sb in SUBS], float)
    free = np.array([[(sb, c) not in fixed for c in cols] for sb in SUBS])
    Fm = np.where(free, 0, M)
    rt = np.array([ssub[sb] for sb in SUBS]) - Fm.sum(1)
    ct = np.array([rest[c] for c in cols]) - Fm.sum(0)
    X = np.where(free, M, 0)
    for _ in range(500):
        X *= np.where(free, (rt / np.maximum(X.sum(1), 1e-12))[:, None], 1)
        X *= np.where(free, (np.maximum(ct, 0) / np.maximum(X.sum(0), 1e-12))[None, :], 1)
    full = Fm + X
    return {sb: E._norm({c: full[i, j] for j, c in enumerate(cols) if full[i, j] > 1e-9}) for i, sb in enumerate(SUBS)}


def cat(a, listed):
    return a if (a in GRAY_ANS or a in listed) else OTH


def assign(persons, target, listed, rng):
    """target: {κατηγορία: p}. Κράτα την απάντηση v1 αν χωράει· αλλιώς Ε5/Ε6· αλλιώς ό,τι μένει. Επιστρέφει {pid: (νέα Ε3, τρόπος)}."""
    n = len(persons)
    cap = RS_lr({k: v for k, v in target.items()}, n)
    out = {}
    order = list(persons); rng.shuffle(order)
    for r in order:
        c = cat(r['Q3'], listed)
        if cap.get(c, 0) > 0:
            cap[c] -= 1; out[r['pid']] = (r['Q3'], 'κράτησε')
    for r in order:
        if r['pid'] in out:
            continue
        for alt in (r.get('Q5'), r.get('Q6')):
            if alt in PARTYLIKE and cap.get(cat(alt, listed), 0) > 0:
                cap[cat(alt, listed)] -= 1; out[r['pid']] = (alt, 'Ε5/Ε6'); break
    left = [c for c, v in cap.items() for _ in range(v)]
    rng.shuffle(left)
    for r in order:
        if r['pid'] in out:
            continue
        c = left.pop()
        if c == OTH:
            c = r['Q5'] if r.get('Q5') in PARTYLIKE and cat(r['Q5'], listed) == OTH else 'Άλλο κόμμα'
        out[r['pid']] = (c, 'κλήρωση')
    return out


def RS_lr(w, n):
    keys = list(w); q = np.array([w[k] for k in keys]); q = q / q.sum() * n
    b = np.floor(q).astype(int)
    for i in np.argsort(-(q - b))[:n - b.sum()]:
        b[i] += 1
    return dict(zip(keys, b.tolist()))


def fix_consistency(r, old, new):
    """Μηχανικοί κανόνες συνέπειας (S) για όσους άλλαξαν Ε3."""
    if new == old:
        return
    party_new, party_old = new in PARTYLIKE, old in PARTYLIKE
    if party_new:
        r['Q4'] = 'Όχι και τόσο βέβαιος/η'; r['Q6'] = 'Έχω ήδη αποφασίσει'
        r['Q5'] = old if party_old else (r['Q5'] if r['Q5'] != new else 'Κανένα άλλο')
        if r['Q2'] in RS.NOVOTE2:
            r['Q2'] = 'Μάλλον θα ψηφίσω'
    else:
        r['Q4'] = 'Δεν έχω επιλέξει κόμμα'
        r['Q6'] = old if party_old and old in RS.PARTIES else (r['Q6'] if r['Q6'] != 'Έχω ήδη αποφασίσει' else 'Δεν γνωρίζω / Δεν απαντώ')
        if new == 'Αποχή' and r['Q2'] not in RS.NOVOTE2:
            r['Q2'] = 'Μάλλον δεν θα ψηφίσω'
    if r['Q9'] == old:
        r['Q9'] = new


def build(k, seed=20261202):
    rng = np.random.default_rng(seed)
    rows = json.loads(json.dumps(RS_v1_rows()))
    by = defaultdict(list)
    for r in rows:
        by[sub_of(r['Q7'])].append(r)
    dt = donor_targets()
    rest, ssub, fixed, s = rest_targets(k)
    seed_ai = {sb: defaultdict(float) for sb in SUBS}
    listed_rest = {a for a in rest if a in PARTYLIKE}
    for sb in SUBS:
        for r in by[sb]:
            seed_ai[sb][cat(r['Q3'], listed_rest)] += 1
    pr = ipf_rest(rest, ssub, fixed, seed_ai)
    report = dict(k=k, donor_waves={g: dt[g][2] for g in DONOR}, sample_shares={**s, **ssub}, rest_dist={sb: {a: round(100 * v, 1) for a, v in sorted(d.items(), key=lambda x: -x[1])} for sb, d in pr.items()},
                  donor_dist={g: {a: round(100 * v, 1) for a, v in sorted(dt[g][0].items(), key=lambda x: -x[1])} for g in DONOR},
                  gray_ratio_persons_vs_sample=round(len(by['GRAY']) / len(rows) / ssub['GRAY'], 2))
    changed = defaultdict(int)
    for g in DONOR + SUBS:
        tgt, L = (dt[g][0], dt[g][1]) if g in DONOR else (pr[g], listed_rest)
        res = assign(by[g], tgt, L, rng)
        for r in by[g]:
            new, how = res[r['pid']]
            changed[how] += 1
            old = r['Q3']
            fix_consistency(r, old, new)
            r['Q3'] = new
            r['cls']['Q3'] = 'E' if g in DONOR else 'E+A'
    report['assignment'] = dict(changed)
    return rows, report


def RS_v1_rows():
    st = {r['pid']: r for r in json.load(open(os.path.join(RUN, 'stage2.json'), encoding='utf-8'))}
    ai = {}
    for f in sorted(glob.glob(os.path.join(HERE, 'ai_persona', 'out', 'batch_*.json'))):
        ai.update(json.load(open(f, encoding='utf-8')))
    rows = []
    for pid, r in st.items():
        o = ai[pid]
        for q in ['Q2', 'Q4', 'Q5', 'Q6', 'Q9', 'Q12', 'Q13', 'Q17', 'Q19']:
            r[q] = o[q]; r['cls'][q] = 'A'
        for q in ('Q10', 'Q11', 'Q18'):
            r[q] = o[q]; r['cls'][q] = 'E+A'
        if r.get('Q3') is None:
            r['Q3'] = o['Q3']
        rows.append(r)
    return rows


def summarize(rows, report, tag):
    res = dict(label='ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ', version=tag, n=len(rows), date='2026-11-29', method=report)
    res['Q3_intention'] = RS.dist(rows, 'Q3'); res['Q3_estimate'] = RS.estimate(rows, 'Q3')
    res['Q9_intention'] = RS.dist(rows, 'Q9'); res['Q9_estimate'] = RS.estimate(rows, 'Q9')
    q8 = RS.dist(rows, 'Q8')
    res['Q9_samaras_bounds_measured'] = dict(lower_sigoura=q8.get('Σίγουρα θα το ψήφιζα', 0),
                                             upper_sigoura_mallon=round(q8.get('Σίγουρα θα το ψήφιζα', 0) + q8.get('Μάλλον θα το ψήφιζα', 0), 1))
    src = defaultdict(int)
    for r in rows:
        if r['Q9'] == RS.SAM:
            src[r['Q3']] += 1
    res['samaras_from_Q3'] = dict(sorted(src.items(), key=lambda x: -x[1]))
    res['questions'] = {q: dict(dist=RS.dist(rows, q, multi=(q == 'Q13')), cls=sorted({r['cls'].get(q, '?') for r in rows}))
                        for q in [f'Q{i}' for i in range(1, 27)] if q not in ('Q3', 'Q9')}
    res['class_counts_Q3'] = {c: sum(1 for r in rows if r['cls']['Q3'] == c) for c in ('E', 'E+A')}
    return res


def main():
    out = {}
    for k, tag in ((0.70, 'v2_k070'), (0.77, 'v2_k077')):
        rows, rep = build(k)
        res = summarize(rows, rep, tag)
        out[tag] = res
        if tag == 'v2_k070':
            json.dump(rows, open(os.path.join(RUN, 'respondents_v2.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        print(tag, 'Q3 est', res['Q3_estimate']['final']); print(tag, 'Q9 est', res['Q9_estimate']['final'])
        print(tag, 'assign', rep['assignment'], 'gray ratio', rep['gray_ratio_persons_vs_sample'])
        print(tag, 'rest', rep['rest_dist'])
    js = json.dumps(out, ensure_ascii=False, indent=1)
    open(os.path.join(HERE, 'LOCKED_RESULTS_v2.json'), 'w', encoding='utf-8').write(js)
    h = hashlib.sha256(js.encode('utf-8')).hexdigest()
    open(os.path.join(HERE, 'LOCKED_RESULTS_v2.sha256'), 'w').write(f'{h}  LOCKED_RESULTS_v2.json\n')
    print('sha256', h)


if __name__ == '__main__':
    main()
