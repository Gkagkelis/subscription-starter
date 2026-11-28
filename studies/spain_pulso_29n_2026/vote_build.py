"""Μέσος όρος δημοσκοπήσεων (κανόνας προκαταχώρισης), περιφερειακή δομή, έδρες και πιθανότητες ψήφου για το συνθετικό δείγμα.

Έξοδοι: run/poll_average.json, run/province_projection.csv, run/vote_probs.json, run/ccaa_electorate.json
"""
import csv, json, os, re
from collections import defaultdict
import numpy as np
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vote_model import ipf, dhondt

ROOT = os.path.dirname(os.path.abspath(__file__))
S = os.path.join(ROOT, 'sources')
EN2ES = {'Andalusia': 'Andalucía', 'Aragon': 'Aragón', 'Asturias': 'Asturias', 'Balearic Islands': 'Illes Balears', 'Canary Islands': 'Canarias',
         'Cantabria': 'Cantabria', 'Castile and León': 'Castilla y León', 'Castilla–La Mancha': 'Castilla-La Mancha', 'Catalonia': 'Cataluña',
         'Valencian Community': 'Comunitat Valenciana', 'Extremadura': 'Extremadura', 'Galicia': 'Galicia', 'Madrid': 'Madrid', 'Murcia': 'Región de Murcia',
         'Navarre': 'Navarra', 'Basque Country': 'País Vasco', 'La Rioja': 'La Rioja', 'Ceuta': 'Ceuta', 'Melilla': 'Melilla'}
P = ['PP', 'PSOE', 'Vox', 'FA', 'Podemos', 'FV', 'SALF', 'AA', 'ERC', 'Junts', 'Bildu', 'PNV', 'BNG', 'CC', 'OTH']
COLS = {'PP': 'PP', 'PSOE': 'PSOE', 'Vox': 'Vox', 'Podemos': 'Podemos', 'SALF': 'SALF', 'AA': 'AdelanteAndalucia', 'ERC': 'ERC', 'Junts': 'Junts',
        'Bildu': 'EHBildu', 'PNV': 'PNV', 'BNG': 'BNG', 'CC': 'CC', 'FV': 'FV_Compromis'}
EXCLUDED_SOURCES = ['adelaidereview.com.au']  # μη επαληθεύσιμη πηγή (βλ. προκαταχώριση: «καταχωρίσεις χωρίς επαληθεύσιμη πηγή»)


def num(v):
    m = re.findall(r'[0-9]+(?:\.[0-9]+)?', str(v or ''))
    if not m:
        return None
    vals = [float(x) for x in m[:2]]
    return sum(vals) / len(vals)  # «72–74» → 73


def poll_average():
    rows = list(csv.DictReader(open(os.path.join(S, 'polls', 'polls_nov2026.csv'), encoding='utf-8')))
    elig = [r for r in rows if '2026-11-17' <= r['fieldwork_end'] <= '2026-11-23' and not r['is_cis'] and r['internal_party_poll'] != 'yes'
            and 'internal' not in r['pollster'].lower() and r['PSOE'] and r['PP'] and not any(x in r['source_url'] for x in EXCLUDED_SOURCES)]
    latest = {}
    for r in sorted(elig, key=lambda r: (r['fieldwork_end'], int(num(r['sample_size']) or 0))):
        latest[r['pollster']] = r
    used = list(latest.values())
    vals = defaultdict(list)
    fa_total = []
    for r in used:
        for p, c in COLS.items():
            v = num(r.get(c))
            if v is not None and r.get(c) != '':
                vals[p].append(v)
        s = num(r['Sumar'])
        if s is not None:
            fv = num(r.get('FV_Compromis'))
            fa_total.append(s if (r['Sumar_col_includes_FV'] == 'yes' or fv is None) else s + fv)
    avg = {p: float(np.mean(v)) for p, v in vals.items()}
    rng = {p: (float(min(v)), float(max(v)), len(v)) for p, v in vals.items()}
    fa_tot = float(np.mean(fa_total))
    avg['FA'] = fa_tot - avg.get('FV', 0.0)
    rng['FA'] = (None, None, len(fa_total))
    rng['FA+FV'] = (float(min(fa_total)), float(max(fa_total)), len(fa_total))
    avg['OTH'] = 100 - sum(avg[p] for p in P if p != 'OTH')
    turn = [num(r['turnout_pct']) for r in used if num(r['turnout_pct'])]
    return dict(avg=avg, range=rng, fa_plus_fv=fa_tot, turnout=float(np.mean(turn)) if turn else None, turnout_n=len(turn),
                turnout_range=(min(turn), max(turn)) if turn else None,
                polls=[dict(pollster=r['pollster'], commissioner=r['commissioner'], end=r['fieldwork_end'], n=r['sample_size'], url=r['source_url']) for r in used])


def project(tgt, out_csv='province_projection.csv'):
    """Περιφερειακή δομή + έδρες για δεδομένα εθνικά μερίδια (tgt). Επιστρέφει (m, seats, prov)."""
    prov = list(csv.DictReader(open(os.path.join(S, 'seats', 'results_2023_by_province.csv'), encoding='utf-8')))
    seats26 = {r['province']: int(r['seats_2026']) for r in csv.DictReader(open(os.path.join(S, 'seats', 'seats_2026_by_province.csv'), encoding='utf-8'))}
    eu = {r['ccaa']: r for r in csv.DictReader(open(os.path.join(S, 'polls', 'eu2024_by_ccaa.csv'), encoding='utf-8'))}
    def g(r, k):
        return float(r.get(k) or 0)
    seed = np.zeros((len(prov), len(P)))
    rowtot = np.zeros(len(prov))
    for i, r in enumerate(prov):
        c = r['ccaa']
        e = eu.get(c, {})
        pod = g(e, 'Podemos'); sm = g(e, 'Sumar')
        q = pod / (pod + sm) if pod + sm > 0 else 0.4
        sumar = g(r, 'votes_Sumar')
        fv_share = 0.5 if c == 'Valencian Community' else 0.0  # Compromís ήταν μέσα στο Sumar 2023 (παραδοχή αφετηρίας· η τελική τιμή ορίζεται από το raking)
        vals = {'PP': g(r, 'votes_PP') + (g(r, 'votes_UPN') if c == 'Navarre' else 0), 'PSOE': g(r, 'votes_PSOE'), 'Vox': g(r, 'votes_Vox'),
                'FA': sumar * (1 - fv_share) * (1 - q), 'Podemos': sumar * (1 - fv_share) * q, 'FV': sumar * fv_share,
                'SALF': g(e, 'SALF') / 100 * g(r, 'valid_votes'), 'AA': 0.03 * g(r, 'valid_votes') if c == 'Andalusia' else 0.0,
                'ERC': g(r, 'votes_ERC'), 'Junts': g(r, 'votes_Junts'), 'Bildu': g(r, 'votes_EH Bildu'), 'PNV': g(r, 'votes_PNV'), 'BNG': g(r, 'votes_BNG'),
                'CC': g(r, 'votes_CC'), 'OTH': g(r, 'votes_others') + g(r, 'blank_votes') + (g(r, 'votes_UPN') if c != 'Navarre' else 0)}
        seed[i] = [max(vals[p], 1e-9 if p in ('PP', 'PSOE', 'Vox', 'FA', 'Podemos', 'SALF', 'OTH') else 0.0) for p in P]
        rowtot[i] = g(r, 'valid_votes')
    col = np.array([tgt[p] for p in P]) / 100 * rowtot.sum()
    m = ipf(seed, rowtot, col)
    # έδρες
    seats = defaultdict(int)
    out_rows = []
    for i, r in enumerate(prov):
        v = {p: m[i, j] for j, p in enumerate(P)}
        alloc = dhondt({p: x for p, x in v.items() if p != 'OTH'}, seats26[r['province']], valid_total=sum(v.values()))
        for p, s in alloc.items():
            seats[p] += s
        out_rows.append({'province': r['province'], 'ccaa': r['ccaa'], 'seats_2026': seats26[r['province']],
                         **{f'pct_{p}': round(100 * v[p] / sum(v.values()), 2) for p in P}, **{f'seats_{p}': alloc.get(p, 0) for p in P if p != 'OTH'}})
    with open(os.path.join(ROOT, 'run', out_csv), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
        w.writeheader(); w.writerows(out_rows)
    return m, seats, prov


def main():
    pa = poll_average()
    tgt = pa['avg']
    m, seats, prov = project(tgt)
    pa['seats'] = dict(seats)
    pa['seats_total'] = sum(seats.values())
    json.dump(pa, open(os.path.join(ROOT, 'run', 'poll_average.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    # --- πιθανότητες για το συνθετικό δείγμα ανά ΑΚ
    E7 = {'PP': 'Partido Popular (PP)', 'PSOE': 'PSOE', 'Vox': 'Vox', 'FA': 'Sumar', 'Podemos': 'Podemos', 'SALF': 'SALF', 'ERC': 'ERC', 'Junts': 'Junts',
          'Bildu': 'EH Bildu', 'PNV': 'PNV', 'BNG': 'BNG', 'FV': 'Άλλο κόμμα', 'AA': 'Άλλο κόμμα', 'CC': 'Άλλο κόμμα', 'OTH': 'Άλλο κόμμα'}
    by_reg = defaultdict(lambda: defaultdict(float))
    for i, r in enumerate(prov):
        reg = EN2ES[r['ccaa']]
        for j, p in enumerate(P):
            by_reg[reg][E7[p]] += m[i, j]
    intent_by_region = {reg: {k: v / sum(d.values()) for k, v in d.items()} for reg, d in by_reg.items()}
    # μη έγκυρες/μη απαντήσεις: CIS 3587 P10R (άμεση πρόθεση)
    cis = [r for r in csv.DictReader(open(os.path.join(S, 'cis', 'cis_marginals.csv'), encoding='utf-8')) if r['key'] == 'vote_intention_direct' and r['estudio'].startswith('3587')]
    def cp(prefix):
        return next(float(r['pct']) for r in cis if r['category'].startswith(prefix)) / 100
    nonvalid = {'Λευκό': cp('En blanco'), 'Άκυρο': cp('Voto nulo'), 'Δεν θα ψηφίσω': cp('No votaría'), 'Δεν έχω αποφασίσει': cp('No sabe'), 'Δεν επιθυμώ να απαντήσω': cp('N.C.')}
    # ανάκληση 2023 ανά ΑΚ (επίσημα, προσαρμογή για εκλογείς κατοίκους· CERA εκτός)
    res = {r['ccaa']: r for r in csv.DictReader(open(os.path.join(S, 'polls', 'results_2023_by_ccaa.csv'), encoding='utf-8'))}
    censo = {r['ccaa']: r for r in csv.DictReader(open(os.path.join(S, 'polls', 'censo_2026_by_ccaa.csv'), encoding='utf-8'))}
    REC = {'PP': 'PP', 'PSOE': 'PSOE', 'Vox': 'Vox', 'Sumar': 'Sumar', 'ERC': 'ERC', 'Junts': 'Junts', 'EHBildu': 'EH Bildu', 'PNV': 'PNV', 'BNG': 'BNG', 'CC': 'CC', 'UPN': 'UPN', 'Others': 'Άλλο κόμμα'}
    recall = {}
    for en, r in res.items():
        if en not in EN2ES:
            continue
        resident_share = float(censo[en]['electors_resident_spain']) / float(censo[en]['electors_total'])
        turnout = min(0.95, float(r['voters']) / (float(r['electorate']) * resident_share))
        valid = float(r['valid_votes']) / float(r['voters'])
        d = {'Αποχή': 1 - turnout, 'Άκυρο': turnout * (1 - valid), 'Λευκό': turnout * valid * float(r['blank_pct']) / 100}
        for k, lab in REC.items():
            if r.get(k):
                d[lab] = d.get(lab, 0) + turnout * valid * float(r[k]) / 100
        s = sum(d.values())
        recall[EN2ES[en]] = {k: v / s for k, v in d.items()}
    # πρόθεση | ανάκληση: IPF ανά ΑΚ με αρχικό πίνακα «πίστης» (0,7 στον διάδοχο, 0,3 αναλογικά) — δηλωμένη παραδοχή S
    SUCC = {'PP': ['Partido Popular (PP)'], 'PSOE': ['PSOE'], 'Vox': ['Vox'], 'Sumar': ['Sumar', 'Podemos', 'Άλλο κόμμα'], 'ERC': ['ERC'], 'Junts': ['Junts'],
            'EH Bildu': ['EH Bildu'], 'PNV': ['PNV'], 'BNG': ['BNG'], 'CC': ['Άλλο κόμμα'], 'UPN': ['Partido Popular (PP)'], 'Άλλο κόμμα': ['Άλλο κόμμα']}
    igr = {}
    for reg, rec in recall.items():
        cols_ = list(intent_by_region[reg])
        ct = np.array([intent_by_region[reg][c] for c in cols_])
        rows_ = list(rec)
        rt = np.array([rec[k] for k in rows_])
        sd = np.zeros((len(rows_), len(cols_)))
        for a, rk in enumerate(rows_):
            sd[a] = 0.3 * ct
            for c in SUCC.get(rk, []):
                if c in cols_:
                    sd[a, cols_.index(c)] += 0.7 / len([x for x in SUCC[rk] if x in cols_])
        mm = ipf(sd, rt / rt.sum(), ct / ct.sum())
        igr[reg] = {rk: {c: float(mm[a, b] / mm[a].sum()) for b, c in enumerate(cols_)} for a, rk in enumerate(rows_) if mm[a].sum() > 0}
    json.dump(dict(intent_by_region=intent_by_region, nonvalid=nonvalid, recall_2023=recall, intent_given_recall=igr),
              open(os.path.join(ROOT, 'run', 'vote_probs.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # ποσοστώσεις πληθυσμού: εκλογείς κάτοικοι 2026 (INE), χωρίς Ceuta/Melilla
    json.dump({EN2ES[k]: float(v['electors_resident_spain']) for k, v in censo.items() if k in EN2ES and k not in ('Ceuta', 'Melilla')},
              open(os.path.join(ROOT, 'run', 'ccaa_electorate.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('polls', len(pa['polls']), {p: round(tgt[p], 2) for p in P}, 'turnout', pa['turnout'], pa['turnout_n'])
    print('seats', dict(sorted(seats.items(), key=lambda kv: -kv[1])), pa['seats_total'])


if __name__ == '__main__':
    main()
