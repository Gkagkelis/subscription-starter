"""Ισπανικός συνθετικός πληθυσμός από GLOPOP-S (ESP), ίδια μορφή με τον ελληνικό importer.

Μορφή αρχείου: gzip(int32 LE, 15 στήλες, column-major) — βλ. lib/synthetic-lab/population/glopop-reader.ts.
Κωδικοί: AGE 3=15-24 … 8=65+, GENDER 1=άνδρας, EDUC 1..5, RURAL 1=αγροτικό, INCOME πεμπτημόριο 1..5.
Αντιστοίχιση GDL→Αυτόνομη Κοινότητα: σειρά NUTS2 (ES11…ES70)· επιβεβαιώνεται από τους πληθυσμούς
των αρχείων. Ceuta (r117) και Melilla (r118) δεν υπάρχουν στο GLOPOP-S v5 → εκτός πλαισίου (≈0,3% του εκλογικού σώματος).

Έξοδος: run/population_frame.csv — 1.000 πρόσωπα 18+, ποσοστώσεις ανά Αυτόνομη Κοινότητα
(ανάλογα με το εκλογικό σώμα 2023) και βάρη raking σε φύλο × ηλικία (Eurostat demo_pjan, ES, 1/1/2025).
"""
import csv, gzip, json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
RAW = os.path.join(REPO, '.synthetic-lab-data', 'raw', 'glopop', 'ESP')
NCOLS = 15
COLS = ['HID', 'RELATE_HEAD', 'INCOME', 'WEALTH', 'RURAL', 'AGE', 'GENDER', 'EDUC', 'HHTYPE', 'HHSIZE_CAT',
        'AGRI_OWNERSHIP', 'FLOOR', 'WALL', 'ROOF', 'SOURCE']
KEEP = ['INCOME', 'RURAL', 'AGE', 'GENDER', 'EDUC', 'HHTYPE']
CCAA = {
    'ESPr101': 'Galicia', 'ESPr102': 'Asturias', 'ESPr103': 'Cantabria', 'ESPr104': 'País Vasco',
    'ESPr105': 'Navarra', 'ESPr106': 'La Rioja', 'ESPr107': 'Aragón', 'ESPr108': 'Madrid',
    'ESPr109': 'Castilla y León', 'ESPr110': 'Castilla-La Mancha', 'ESPr111': 'Extremadura',
    'ESPr112': 'Cataluña', 'ESPr113': 'Comunitat Valenciana', 'ESPr114': 'Illes Balears',
    'ESPr115': 'Andalucía', 'ESPr116': 'Región de Murcia', 'ESPr119': 'Canarias'}
AGE_BAND = {3: '18-24', 4: '25-34', 5: '35-44', 6: '45-54', 7: '55-64', 8: '65+'}
EDUC = {1: 'less_than_primary', 2: 'primary', 3: 'lower_secondary', 4: 'upper_secondary', 5: 'tertiary'}
HH = {1: 'single', 2: 'couple', 3: 'couple_with_children', 4: 'single_parent', 5: 'couple_with_relatives',
      6: 'couple_with_children_and_relatives', 7: 'single_parent_with_relatives', 8: 'other'}


def read_columns(path):
    with open(path, 'rb') as f:
        f.seek(-4, 2)
        isize = int.from_bytes(f.read(4), 'little')
    n = isize // (4 * NCOLS)
    out = {}
    with gzip.open(path, 'rb') as g:
        for c in COLS:
            buf = g.read(4 * n)
            if c in KEEP:
                out[c] = np.frombuffer(buf, '<i4').astype(np.int16)
    return n, out


def main(n_total=1000, seed=20261129, out_name='population_frame.csv', meta_name='population_meta.json'):
    rng = np.random.default_rng(seed)
    # ποσοστώσεις ανά ΑΚ = εκλογικό σώμα 2023 (επίσημα αποτελέσματα, sources/polls/results_2023_by_ccaa.csv)
    quotas = json.load(open(os.path.join(ROOT, 'run', 'ccaa_electorate.json'), encoding='utf-8'))
    tot = sum(quotas.values())
    raw = {k: n_total * v / tot for k, v in quotas.items()}
    alloc = {k: int(np.floor(v)) for k, v in raw.items()}
    for k in sorted(raw, key=lambda k: -(raw[k] - alloc[k]))[: n_total - sum(alloc.values())]:
        alloc[k] += 1
    rows, integrity = [], {}
    pid = 0
    for code, name in CCAA.items():
        n, cols = read_columns(os.path.join(RAW, f'synthpop_{code}.dat.gz'))
        adult = cols['AGE'] >= 3
        # η ζώνη 15–24 περιέχει 15–17: βάρος επιλογής 0,7 (≈7/10 ηλικίες) ώστε να προσεγγίζει τα 18–24
        p = np.where(cols['AGE'] == 3, 0.7, 1.0) * adult
        p = p / p.sum()
        k = alloc.get(name, 0)
        idx = rng.choice(n, size=k, replace=False, p=p)
        integrity[name] = {'glopop_rows': int(n), 'adults_15plus': int(adult.sum()), 'sampled': int(k)}
        for i in idx:
            pid += 1
            rows.append({'respondent_id': f'ES{pid:04d}', 'ccaa': name, 'gdl': code,
                         'gender': 'male' if cols['GENDER'][i] == 1 else 'female',
                         'age_band': AGE_BAND[int(cols['AGE'][i])], 'education': EDUC.get(int(cols['EDUC'][i]), 'unknown'),
                         'income_quintile': int(cols['INCOME'][i]) if 1 <= cols['INCOME'][i] <= 5 else '',
                         'settlement': 'rural' if cols['RURAL'][i] == 1 else 'urban',
                         'household_type': HH.get(int(cols['HHTYPE'][i]), 'other')})
    # raking φύλο × ηλικία προς Eurostat 2025 (μέσα σε κάθε ΑΚ κρατάμε τη σωστή ποσόστωση)
    target = json.load(open(os.path.join(ROOT, 'run', 'es_sex_age_2025.json'), encoding='utf-8'))
    w = np.ones(len(rows))
    keys_sa = [r['gender'] + '|' + r['age_band'] for r in rows]
    keys_r = [r['ccaa'] for r in rows]
    tr = {k: v / tot * len(rows) for k, v in quotas.items()}
    ts = {k: v * len(rows) for k, v in target.items()}
    for _ in range(50):
        for keys, t in ((keys_sa, ts), (keys_r, tr)):
            s = {}
            for kk, ww in zip(keys, w):
                s[kk] = s.get(kk, 0) + ww
            w = np.array([ww * t[kk] / s[kk] if s.get(kk) else ww for kk, ww in zip(keys, w)])
    w = w / w.mean()
    for r, ww in zip(rows, w):
        r['weight'] = round(float(ww), 4)
    out = os.path.join(ROOT, 'run', out_name)
    with open(out, 'w', newline='', encoding='utf-8') as f:
        wr = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        wr.writeheader()
        wr.writerows(rows)
    json.dump({'n': len(rows), 'seed': seed, 'allocation': alloc, 'integrity': integrity,
               'weight_min': float(w.min()), 'weight_max': float(w.max()),
               'excluded': 'Ceuta, Melilla (όχι στο GLOPOP-S v5)'},
              open(os.path.join(ROOT, 'run', meta_name), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('ok', len(rows), 'weights', round(w.min(), 2), round(w.max(), 2))


if __name__ == '__main__':
    if len(sys.argv) > 1:
        main(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4])
    else:
        main()
