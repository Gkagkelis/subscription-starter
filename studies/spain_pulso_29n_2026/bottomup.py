"""Δεύτερη πρόβλεψη «από κάτω προς τα πάνω» (βλ. PREREGISTRATION.md, Προσθήκη).

Κάθε συνθετικό πρόσωπο παίρνει τις απαντήσεις ενός πραγματικού ερωτώμενου του CIS 3584 με το ίδιο προφίλ
(ΑΚ, φύλο, ηλικία, εκπαίδευση, ψήφος 2023). Η ψήφος 2023 του συνθετικού προσώπου βαθμονομείται στο επίσημο αποτέλεσμα,
οπότε διορθώνεται η απόκλιση του δείγματος του CIS. Το εθνικό αποτέλεσμα προκύπτει από το άθροισμα.
Έξοδοι: run/bottomup_cells.json, run/respondents_bottomup_1000.csv, LOCKED_PREDICTION_BOTTOMUP.json/.md/.sha256
"""
import csv, hashlib, json, os, re, sys
from collections import defaultdict
from datetime import datetime, timezone
import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
from vote_model import ipf  # noqa: E402
import vote_build  # noqa: E402

MD = os.path.join(ROOT, 'sources', 'cis', 'raw_md', 'md3584', 'csv', '3584_etiq.csv')
CCAA = {'Andalucía': 'Andalucía', 'Cataluña': 'Cataluña', 'Madrid (Comunidad de)': 'Madrid', 'Castilla y León': 'Castilla y León', 'Comunitat Valenciana': 'Comunitat Valenciana',
        'Galicia': 'Galicia', 'Castilla-La Mancha': 'Castilla-La Mancha', 'País Vasco': 'País Vasco', 'Canarias': 'Canarias', 'Aragón': 'Aragón', 'Extremadura': 'Extremadura',
        'Murcia (Región de)': 'Región de Murcia', 'Asturias (Principado de)': 'Asturias', 'Balears (Illes)': 'Illes Balears', 'Cantabria': 'Cantabria',
        'Navarra (Comunidad Foral de)': 'Navarra', 'Rioja (La)': 'La Rioja'}
TERT = ('Universitarios', 'FP de grado superior')
PARTY = {'PSOE': 'PSOE', 'PP': 'PP', 'UPN-PP': 'PP', 'UPN': 'PP', 'VOX': 'Vox', 'Frente Amplio (CHA-FA en Aragón y Comuns-FA en Cataluña)': 'FA', 'Sumar': 'FA', 'IU': 'FA',
         'Coalición de izquierdas': 'FA', 'CHA': 'FA', 'Comuns Sumar': 'FA', 'Más Madrid': 'FA', 'MÉS (PSM-Entesa)': 'FA', 'Ara Més-Front Ampli': 'FA', 'UPC (Unidad del Pueblo Canario)': 'FA',
         'Nueva Canarias': 'FA', 'En Comú Podem': 'FA', 'Más País': 'FA', 'EQUO': 'FA', 'MXME (Més per Menorca)': 'FA', 'Por Andalucía': 'FA', 'Podemos': 'Podemos', 'Unidas Podemos': 'Podemos',
         'Compromís': 'FV', 'Compromís: Front Valencià': 'FV', 'Se Acabó La Fiesta': 'SALF', 'Adelante Andalucía': 'AA', 'ERC': 'ERC', 'Junts': 'Junts', 'EH Bildu': 'Bildu', 'EAJ-PNV': 'PNV',
         'BNG': 'BNG', 'CCa': 'CC', 'Coalición Canaria-Municipalistas Primero Canarias': 'CC', 'En blanco': 'OTH'}
UNDEC = ('No sabe todavía', 'N.C.', 'Algún partido/opción de izquierdas. La izquierda', 'Algún partido/opción de derechas. La derecha', 'N.S.', 'Ninguno', 'No procede', '')
OUT = ('No votaría', 'Voto nulo')
P = vote_build.P
G = ['PP', 'PSOE', 'VOX', 'Sumar', 'REG', 'OTH', 'ABST', 'NORIGHT']
RECMAP = {'PP': 'PP', 'UPN': 'PP', 'PSOE': 'PSOE', 'VOX': 'VOX', 'Sumar': 'Sumar', 'ERC': 'REG', 'Junts': 'REG', 'EH Bildu': 'REG', 'EAJ-PNV': 'REG', 'BNG': 'REG', 'CCa': 'REG',
          'Otro partido': 'OTH', 'En blanco': 'OTH', 'Voto nulo': 'OTH', 'PACMA': 'OTH'}
REC_FALLBACK_PARTY = {'PP': 'PP', 'UPN': 'PP', 'PSOE': 'PSOE', 'VOX': 'Vox', 'Sumar': 'FA', 'ERC': 'ERC', 'Junts': 'Junts', 'EH Bildu': 'Bildu', 'EAJ-PNV': 'PNV', 'BNG': 'BNG', 'CCa': 'CC'}


def age3(a):
    return '18-34' if a < 35 else ('35-54' if a < 55 else '55+')


def age3_band(b):
    return '18-34' if b in ('18-24', '25-34') else ('35-54' if b in ('35-44', '45-54') else '55+')


def load_donors():
    f = open(MD, encoding='utf-8-sig')
    rd = csv.reader(f, delimiter=';')
    H = [x.split(':')[0] for x in next(rd)]
    ix = {k: i for i, k in enumerate(H)}
    out = []
    for x in rd:
        c = CCAA.get(x[ix['CCAA']])
        if not c:
            continue  # Ceuta/Melilla: εκτός πλαισίου (όπως ο συνθετικός πληθυσμός)
        part, rv = x[ix['PARTICIPACIONG']], x[ix['RECUVOTOG']]
        if part == 'No votó':
            rec = 'ABST'
        elif part in ('No tenía edad para votar', 'No tenía derecho a voto'):
            rec = 'NORIGHT'
        elif part == 'Votó' and rv in RECMAP:
            rec = RECMAP[rv]
        else:
            rec = 'UNK'
        it, sy = x[ix['INTENCIONG']], x[ix['SIMPATIA']]
        if it in OUT:
            vote = None
        elif it in PARTY:
            vote = PARTY[it]
        elif it in UNDEC:
            vote = PARTY.get(sy) or (REC_FALLBACK_PARTY.get(rv) if part == 'Votó' else None)
        else:
            vote = 'OTH'  # άλλο κόμμα με όνομα
        pv = x[ix['PROBVOTO']].split(' ')[0]
        tw = int(pv) / 10 if pv.isdigit() else 0.5
        out.append(dict(ccaa=c, sex='male' if x[ix['SEXO']] == 'Hombre' else 'female', age=age3(int(x[ix['EDADEXACTA']])),
                        edu='tertiary' if x[ix['NIVELESTENTREV']].startswith(TERT) else 'other', rec=rec, vote=vote, tw=tw,
                        w=float(x[ix['PESO']].replace(',', '.')), raw={k: x[ix[k]] for k in H}))
    return out


def main():
    donors = load_donors()
    vp = json.load(open(os.path.join(ROOT, 'run', 'vote_probs.json'), encoding='utf-8'))
    # επίσημες ομάδες ψήφου 2023 ανά ΑΚ (κάτοικοι)
    OFF = {'PP': 'PP', 'UPN': 'PP', 'PSOE': 'PSOE', 'Vox': 'VOX', 'Sumar': 'Sumar', 'ERC': 'REG', 'Junts': 'REG', 'EH Bildu': 'REG', 'PNV': 'REG', 'BNG': 'REG', 'CC': 'REG',
           'Άλλο κόμμα': 'OTH', 'Λευκό': 'OTH', 'Άκυρο': 'OTH', 'Αποχή': 'ABST'}
    official = {}
    for reg, d in vp['recall_2023'].items():
        o = defaultdict(float)
        for k, v in d.items():
            o[OFF[k]] += v
        official[reg] = o

    def pool(c, rec, a, s, e):
        for keys in ((c, rec, a, s, e), (c, rec, a, s, None), (c, rec, a, None, None), (c, rec, None, None, None), (None, rec, None, None, None)):
            cand = [d for d in donors if d['rec'] == rec and (keys[0] is None or d['ccaa'] == keys[0]) and (keys[2] is None or d['age'] == keys[2])
                    and (keys[3] is None or d['sex'] == keys[3]) and (keys[4] is None or d['edu'] == keys[4])]
            if len(cand) >= 10:
                return cand, sum(k is not None for k in keys)
        return [d for d in donors if d['rec'] == rec], 1

    def recall_dist(pop):
        """P(ψήφος 2023 | ΑΚ, φύλο, ηλικία, εκπαίδευση): κελιά CIS + raking στο επίσημο αποτέλεσμα ανά ΑΚ."""
        out = {}
        for reg in sorted({p['ccaa'] for p in pop}):
            cells = sorted({(p['gender'], age3_band(p['age_band']), 'tertiary' if p['education'] == 'tertiary' else 'other') for p in pop if p['ccaa'] == reg})
            rowt = np.array([sum(float(p['weight']) for p in pop if p['ccaa'] == reg and (p['gender'], age3_band(p['age_band']), 'tertiary' if p['education'] == 'tertiary' else 'other') == cl) for cl in cells])
            seed = np.zeros((len(cells), len(G)))
            for i, (s, a, e) in enumerate(cells):
                ds = [d for d in donors if d['ccaa'] == reg and d['sex'] == s and d['age'] == a and d['edu'] == e and d['rec'] != 'UNK']
                if len(ds) < 30:
                    ds = [d for d in donors if d['ccaa'] == reg and d['age'] == a and d['rec'] != 'UNK']
                for d in ds:
                    seed[i, G.index(d['rec'])] += d['w']
                seed[i] += 1e-6
            nr = sum(d['w'] for d in donors if d['ccaa'] == reg and d['rec'] == 'NORIGHT') / sum(d['w'] for d in donors if d['ccaa'] == reg and d['rec'] != 'UNK')
            colt = np.array([nr if g == 'NORIGHT' else official[reg].get(g, 0) * (1 - nr) for g in G])
            colt = colt / colt.sum() * rowt.sum()
            m = ipf(seed, rowt, colt)
            for i, cl in enumerate(cells):
                out[(reg,) + cl] = m[i] / m[i].sum()
        return out

    # ---- αναμενόμενη ψήφος σε 20.000 πρόσωπα
    pop20 = list(csv.DictReader(open(os.path.join(ROOT, 'run', 'population_frame_20k.csv'), encoding='utf-8')))
    RD = recall_dist(pop20)
    cache = {}
    def cell_vote(c, rec, a, s, e):
        k = (c, rec, a, s, e)
        if k not in cache:
            ds, lvl = pool(c, rec, a, s, e)
            v = defaultdict(float); tot = 0.0
            for d in ds:
                if d['vote']:
                    v[d['vote']] += d['w'] * d['tw']
                tot += d['w']
            cache[k] = (v, tot, len(ds), lvl)
        return cache[k]
    nat = defaultdict(float); reg_votes = defaultdict(lambda: defaultdict(float)); levels = defaultdict(int)
    for p in pop20:
        a, e = age3_band(p['age_band']), ('tertiary' if p['education'] == 'tertiary' else 'other')
        rd = RD[(p['ccaa'], p['gender'], a, e)]
        for gi, g in enumerate(G):
            if rd[gi] <= 0:
                continue
            v, tot, n, lvl = cell_vote(p['ccaa'], g, a, p['gender'], e)
            levels[lvl] += 1
            for party, x in v.items():
                val = float(p['weight']) * rd[gi] * x / tot
                nat[party] += val
                reg_votes[p['ccaa']][party] += val
    T = sum(nat.values())
    shares = {k: 100 * nat.get(k, 0) / T for k in P}
    # έδρες με το ίδιο επαρχιακό μοντέλο
    m, seats, prov = vote_build.project(shares, out_csv='province_projection_bottomup.csv')
    # ---- 1.000 πρόσωπα: ένας δότης ανά πρόσωπο → όλες οι απαντήσεις του
    pop = list(csv.DictReader(open(os.path.join(ROOT, 'run', 'population_frame.csv'), encoding='utf-8')))
    RD1 = recall_dist(pop)
    rng = np.random.default_rng(20261128)
    KEEP = ['INTENCIONG', 'INTENCIONGALTER', 'SIMPATIA', 'PROBVOTO', 'FIDELID', 'RAZON1', 'PARTIDOCAPAZ', 'PREFPTE', 'PARTIDOGANA', 'PARTICIPACIONG', 'RECUVOTOG', 'ESCIDEOL',
            'MEDIO_1', 'MEDIO_2', 'REDES'] + [f'LIDERESVALORA_{i}' for i in range(1, 8)]
    rows = []
    for p in pop:
        a, e = age3_band(p['age_band']), ('tertiary' if p['education'] == 'tertiary' else 'other')
        rd = RD1[(p['ccaa'], p['gender'], a, e)]
        g = G[int(rng.choice(len(G), p=rd / rd.sum()))]
        ds, lvl = pool(p['ccaa'], g, a, p['gender'], e)
        wts = np.array([d['w'] for d in ds])
        d = ds[int(rng.choice(len(ds), p=wts / wts.sum()))]
        rows.append({**p, 'recall_group_2023': g, 'donor_registro': d['raw']['REGISTRO'], 'donor_match_level': lvl, 'vote_rule': d['vote'] or '',
                     **{f'cis_{k}': d['raw'][k] for k in KEEP}, 'label': 'ΣΥΝΘΕΤΙΚΟΣ ΕΡΩΤΩΜΕΝΟΣ — ΟΧΙ ΠΡΑΓΜΑΤΙΚΟ ΠΡΟΣΩΠΟ (απαντήσεις δότη CIS 3584)'})
    with open(os.path.join(ROOT, 'run', 'respondents_bottomup_1000.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    # ---- κλείδωμα
    NAMES = {'PP': 'PP (με UPN στη Ναβάρα)', 'PSOE': 'PSOE', 'Vox': 'Vox', 'FA': 'Frente Amplio (Sumar)', 'Podemos': 'Podemos', 'FV': 'Compromís–Front Valencià', 'SALF': 'SALF',
             'AA': 'Adelante Andalucía', 'ERC': 'ERC', 'Junts': 'Junts', 'Bildu': 'EH Bildu', 'PNV': 'PNV', 'BNG': 'BNG', 'CC': 'Coalición Canaria', 'OTH': 'Λοιπά και λευκά'}
    order = sorted(P, key=lambda k: (k == 'OTH', -shares[k]))
    lock = {'title': 'PULSO ELECTORAL 29N — ΔΕΥΤΕΡΗ κλειδωμένη πρόβλεψη «από κάτω προς τα πάνω» (ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ)',
            'locked_at_utc': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'method': 'Κάθε συνθετικό πρόσωπο (20.000, GLOPOP-S Ισπανίας) απαντά όπως οι πραγματικοί ερωτώμενοι του CIS 3584 (45.074 συνεντεύξεις) με το ίδιο προφίλ: ΑΚ, φύλο, ηλικία, εκπαίδευση, ψήφος 2023 βαθμονομημένη στο επίσημο αποτέλεσμα. Καμία χρήση δημοσκοπήσεων.',
            'vote_share_pct_valid': {NAMES[k]: round(shares[k], 1) for k in order},
            'seats': {NAMES[k]: seats.get(k, 0) for k in order if k != 'OTH'},
            'blocs': {'PP+Vox': seats.get('PP', 0) + seats.get('Vox', 0), 'majority': 176},
            'donor_match_levels': {str(k): v for k, v in sorted(levels.items())},
            'first_prediction_reference': 'LOCKED_PREDICTION.json (μέσος όρος δημοσκοπήσεων) — αμετάβλητη'}
    p_ = os.path.join(ROOT, 'LOCKED_PREDICTION_BOTTOMUP.json')
    json.dump(lock, open(p_, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    h = hashlib.sha256(open(p_, 'rb').read()).hexdigest()
    open(os.path.join(ROOT, 'LOCKED_PREDICTION_BOTTOMUP.sha256'), 'w').write(f'{h}  LOCKED_PREDICTION_BOTTOMUP.json\n')
    first = json.load(open(os.path.join(ROOT, 'LOCKED_PREDICTION.json'), encoding='utf-8'))
    md = [f"# {lock['title']}", '', f"Κλειδώθηκε: **{lock['locked_at_utc']}** UTC · SHA-256: `{h}`", '', lock['method'], '',
          '| Κόμμα | Από κάτω προς τα πάνω | Έδρες | Πρώτη πρόβλεψη (δημοσκοπήσεις) | Έδρες |', '|---|---|---|---|---|']
    for k in order:
        n = NAMES[k]
        md.append(f"| {n} | {lock['vote_share_pct_valid'][n]}% | {lock['seats'].get(n, '—')} | {first['vote_share_pct_valid'].get(n, '—')}% | {first['seats'].get(n, '—')} |")
    md += ['', f"PP + Vox: **{lock['blocs']['PP+Vox']}** έδρες (πρώτη πρόβλεψη: {first['blocs']['PP+Vox']}) · πλειοψηφία 176", '',
           '> Κανόνες: internal_package/PREREGISTRATION.md (Προσθήκη). Δεν δημοσιεύεται πριν κλείσουν οι κάλπες.']
    open(os.path.join(ROOT, 'LOCKED_PREDICTION_BOTTOMUP.md'), 'w', encoding='utf-8').write('\n'.join(md) + '\n')
    print(h); print('\n'.join(md)); print('levels', dict(levels))


if __name__ == '__main__':
    main()
