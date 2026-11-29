"""Χτίζει τις μόνιμες ελληνικές εισόδους του Floor 2 από τα δεδομένα του φακέλου data/:
  1. πίνακες μετακινήσεων (εθνικός + ανά εκλογική περιφέρεια, με bootstrap) για διαδοχικά ζεύγη εκλογών·
  2. παράμετροι PTV (θερμοκρασία ανά μπλοκ) από ELNES/EES, αν υπάρχουν·
  3. κανόνες ορίου/χρήσιμης ψήφου από δημοσκοπήσεις vs αποτελέσματα, αν υπάρχουν.
Έξοδος: data/gr_transitions_<a>__<b>.json, data/gr_ptv_params.json, data/gr_rules.json, data/INPUTS_SUMMARY.md
  python3 -I research-engine/floor2/build_greek_inputs.py
"""
import csv, gzip, json, os, sys
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from floor2 import ecological, ptv, rules  # noqa: E402

DATA = os.path.join(HERE, 'data')
PAIRS = [('v2019', 'v2023a'), ('v2023a', 'v2023b'), ('v2023b', 'e2024')]   # αρχεία gr_results_<εκλογή>_ekd.csv.gz (ταίριασμα ανά εκλογικό διαμέρισμα)
META = {'unit_id', 'unit_name', 'unit_type', 'ekd_id', 'ekd_name', 'den_id', 'municipal_unit', 'dhm_id', 'municipality', 'pen_id', 'regional_unit',
        'region', 'constituency_id', 'constituency', 'n_stations', 'station_seq', 'registered', 'voters', 'valid', 'blank', 'invalid', 'roll_catal_v'}
MIN_SHARE_KEEP = 1.0  # κόμματα κάτω από 1% εθνικά → «OTH»


def load(election):
    p = os.path.join(DATA, f'gr_results_{election}_ekd.csv.gz')
    if not os.path.exists(p):
        return None
    rows = [r for r in csv.DictReader(gzip.open(p, 'rt', encoding='utf-8')) if r.get('unit_type', 'EKD') == 'EKD']
    for r in rows:
        r['unit_id'] = r['ekd_id']      # κλειδί ταιριάσματος ανάμεσα σε εκλογές
    return rows


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def party_cols(row):
    """Ονομαστικές στήλες + OTHERS. Οι στήλες P<id> ΕΙΝΑΙ ανάλυση του OTHERS (README_results.md) — δεν προστίθενται ξανά."""
    return [k for k in row if k not in META and not (k.startswith('P') and k[1:].isdigit())]


def categories(rows):
    parties = party_cols(rows[0])
    tot = {p: sum(num(r[p]) for r in rows) for p in parties}
    valid = sum(tot.values())
    keep = [p for p in parties if 100 * tot[p] / valid >= MIN_SHARE_KEEP and p.upper() not in ('OTHERS', 'OTH')]
    return keep, {p: round(100 * tot[p] / valid, 2) for p in parties}


def matrix(rows, keep):
    """Ανά τμήμα: κόμματα (keep), OTH, NONVALID (λευκά+άκυρα), ABST (εγγεγραμμένοι − ψηφίσαντες)."""
    cats = keep + ['OTH', 'NONVALID', 'ABST']
    out = {}
    for r in rows:
        v = [num(r[p]) for p in keep]
        allp = sum(num(r[k]) for k in party_cols(r))
        reg, vot = num(r['registered']), num(r['voters'])
        if reg <= 0:
            continue
        nonvalid = num(r['blank']) + num(r['invalid'])
        out[r['unit_id']] = (v + [max(allp - sum(v), 0), nonvalid, max(reg - vot, 0)], r.get('constituency', ''))
    return cats, out


def transitions(a, b, n_boot=40):
    A, B = load(a), load(b)
    if A is None or B is None:
        return None
    ka, sha = categories(A)
    kb, shb = categories(B)
    ca, ma = matrix(A, ka)
    cb, mb = matrix(B, kb)
    ids = sorted(set(ma) & set(mb))
    X = np.array([ma[i][0] for i in ids]); Y = np.array([mb[i][0] for i in ids])
    groups = np.array([ma[i][1] for i in ids])
    res = ecological.fit(X, Y, ca, cb, groups=groups, n_boot=n_boot)
    js = dict(from_election=a, to_election=b, units_matched=len(ids), units_a=len(ma), units_b=len(mb),
              origin=ca, dest=cb, national=ecological.table(res), fit=res['fit'],
              p5={o: dict(zip(cb, map(lambda x: round(float(x), 3), res['p5'][i]))) for i, o in enumerate(ca)},
              p95={o: dict(zip(cb, map(lambda x: round(float(x), 3), res['p95'][i]))) for i, o in enumerate(ca)},
              regional={g: ecological.table(res, g) for g in res.get('regional', {})},
              national_shares_a=sha, national_shares_b=shb,
              note='Μερίδια επί εγγεγραμμένων· ABST = αποχή, NONVALID = λευκά+άκυρα, OTH = κόμματα < 1% εθνικά. Οικολογική εκτίμηση — όχι ατομικά δεδομένα.')
    json.dump(js, open(os.path.join(DATA, f'gr_transitions_{a}__{b}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return js


def ptv_params():
    out = {}
    for f in sorted(os.listdir(DATA)):
        if not (f.startswith('gr_ptv_') and f.endswith('.csv.gz')):
            continue
        rows = list(csv.DictReader(gzip.open(os.path.join(DATA, f), 'rt', encoding='utf-8')))
        pcols = [k for k in rows[0] if k.startswith('ptv_')]
        parties = [k[4:] for k in pcols]
        recs = []
        for r in rows:
            d = {k[4:]: num(r[k]) for k in pcols if r.get(k) not in ('', None)}
            if d:
                recs.append(dict(ptv=d, vote=r.get('vote_intention')))
        tau, ll = ptv.fit_temperature(recs, parties)
        out[f] = dict(n=len(recs), parties=parties, temperature=tau, loglik=ll)
    json.dump(out, open(os.path.join(DATA, 'gr_ptv_params.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return out


def rules_params():
    p = os.path.join(DATA, 'gr_poll_vs_result.csv')
    if not os.path.exists(p):
        return None
    hist = []
    for r in csv.DictReader(open(p, encoding='utf-8')):
        pre, res = num(r.get('poll_mean')), num(r.get('official_pct_valid'))
        if pre > 0 and res > 0:
            hist.append(dict(party=r['party'], election=r['election'], pre=pre, result=res, bloc_leader=r['party'] in ('ND', 'SYRIZA')))
    est = rules.estimate(hist)
    POOL = {'EL': 'right_of_ND', 'NIKI': 'right_of_ND', 'FONI': 'right_of_ND', 'SPARTIATES': 'right_of_ND', 'ANEL': 'right_of_ND', 'XA': 'right_of_ND',
            'MERA25': 'left', 'PLEFSI': 'left', 'NEA_ARISTERA': 'left', 'LAE': 'left', 'EK': 'centre', 'POTAMI': 'centre'}
    est = dict(overall=est, by_pool=rules.estimate_by_pool(hist, POOL))
    json.dump(dict(estimate=est, pairs=hist), open(os.path.join(DATA, 'gr_rules.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return est


def main():
    lines = ['# Ελληνικές είσοδοι Floor 2 — σύνοψη', '']
    for a, b in PAIRS:
        js = transitions(a, b)
        if not js:
            lines.append(f'- {a} → {b}: λείπουν δεδομένα'); continue
        lines += [f'## Μετακινήσεις {a} → {b}', f'Τμήματα: {js["units_matched"]} (ταίριαξαν) · RMSE προσαρμογής {js["fit"]["rmse"]:.4f}', '',
                  '| από \\ προς | ' + ' | '.join(js['dest']) + ' |', '|' + '---|' * (len(js['dest']) + 1)]
        for o in js['origin']:
            lines.append(f'| {o} | ' + ' | '.join(f'{100 * js["national"][o][d]:.0f}' for d in js['dest']) + ' |')
        lines.append('')
    pp = ptv_params()
    lines += ['## Πιθανότητα ψήφου ανά κόμμα (PTV)', ''] + ([f'- {k}: n={v["n"]}, θερμοκρασία τ={v["temperature"]}' for k, v in pp.items()] or ['- δεν υπάρχουν δεδομένα PTV'])
    rp = rules_params()
    lines += ['', '## Κανόνες ορίου / χρήσιμης ψήφου', '', f'- {rp}' if rp else '- δεν υπάρχουν ζεύγη δημοσκόπηση–αποτέλεσμα']
    open(os.path.join(DATA, 'INPUTS_SUMMARY.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
