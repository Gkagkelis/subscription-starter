"""PULSO 29N — ΕΚΔΟΣΗ 2: ολόκληρο το ερωτηματολόγιο «από κάτω προς τα πάνω».

Κάθε ένα από τα 1.000 συνθετικά πρόσωπα έχει (από bottomup.py) ομάδα ψήφου 2023 βαθμονομημένη στο επίσημο αποτέλεσμα
και έναν δότη από τα ατομικά δεδομένα του CIS 3584 (προεκλογική, 45.074). Εδώ προστίθεται δεύτερος δότης από το CIS 3582
(βαρόμετρο Οκτωβρίου 2026, 5.025) με το ίδιο προφίλ, για οικονομία, προβλήματα και Yolanda Díaz.
Οι απαντήσεις αντιστοιχίζονται στις επιλογές του ερωτηματολογίου. Έξοδοι: run/respondents_v2_1000.csv, run/evidence_v2.json
"""
import csv, json, os, sys
from collections import defaultdict
import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT); sys.path.insert(0, os.path.join(ROOT, 'questionnaire'))
import bottomup as B  # noqa: E402
from questions import Q  # noqa: E402

MD82 = os.path.join(ROOT, 'sources', 'cis', 'raw_md', 'md3582', '3582_etiq.csv')
REC82 = {'PP': 'PP', 'UPN': 'PP', 'PSOE': 'PSOE', 'VOX': 'VOX', 'Sumar': 'Sumar', 'ERC': 'REG', 'Junts': 'REG', 'EH Bildu': 'REG', 'EAJ-PNV': 'REG', 'BNG': 'REG', 'CCa': 'REG',
         'Otros partidos': 'OTH', 'En blanco': 'OTH', 'Voto nulo': 'OTH', 'PACMA': 'OTH'}
E7MAP = {'PP': 'Partido Popular (PP)', 'PSOE': 'PSOE', 'Vox': 'Vox', 'FA': 'Sumar', 'Podemos': 'Podemos', 'ERC': 'ERC', 'Junts': 'Junts', 'Bildu': 'EH Bildu', 'PNV': 'PNV',
         'BNG': 'BNG', 'SALF': 'SALF', 'FV': 'Άλλο κόμμα', 'AA': 'Άλλο κόμμα', 'CC': 'Άλλο κόμμα'}


def map_party(lab, kind='E7'):
    if lab in B.PARTY:
        p = B.PARTY[lab]
        if p == 'OTH':
            return 'Λευκό' if kind == 'E7' else 'Κανένα άλλο'
        return E7MAP[p]
    if lab in ('En blanco',):
        return 'Λευκό' if kind == 'E7' else 'Κανένα άλλο'
    if lab == 'Voto nulo':
        return 'Άκυρο' if kind == 'E7' else 'Κανένα άλλο'
    if lab == 'No votaría':
        return 'Δεν θα ψηφίσω' if kind == 'E7' else 'Κανένα άλλο'
    if lab in ('No sabe todavía', 'N.S.', 'Algún partido/opción de izquierdas. La izquierda', 'Algún partido/opción de derechas. La derecha'):
        return 'Δεν έχω αποφασίσει' if kind == 'E7' else 'ΔΓ/ΔΑ'
    if lab == 'N.C.':
        return 'Δεν επιθυμώ να απαντήσω' if kind == 'E7' else 'ΔΓ/ΔΑ'
    if lab.startswith(('Ninguno', '(NO LEER) No votaría', 'No votaría a ningún')):
        return 'Κανένα άλλο'
    if lab in ('No procede', ''):
        return None
    return 'Άλλο κόμμα'


def score5(v):
    v = v.split(' ')[0]
    if not v.isdigit():
        return None
    v = int(v)
    return 'Πολύ αρνητική' if v <= 2 else 'Αρκετά αρνητική' if v <= 4 else 'Ουδέτερη' if v <= 6 else 'Αρκετά θετική' if v <= 8 else 'Πολύ θετική'


def main():
    rng = np.random.default_rng(20261128 + 2)
    resp = list(csv.DictReader(open(os.path.join(ROOT, 'run', 'respondents_bottomup_1000.csv'), encoding='utf-8')))
    d84 = B.load_donors()
    by_reg = {d['raw']['REGISTRO']: d for d in d84}
    # δότες 3582
    f = open(MD82, encoding='utf-8-sig'); rd = csv.reader(f, delimiter=';'); H = [x.split(':')[0] for x in next(rd)]; ix = {k: i for i, k in enumerate(H)}
    d82 = []
    for x in rd:
        c = B.CCAA.get(x[ix['CCAA']])
        if not c:
            continue
        part, rv = x[ix['PARTICIPACIONG']], x[ix['RECUVOTOG']]
        rec = 'ABST' if part == 'No votó' else 'NORIGHT' if part in ('No tenía edad para votar', 'No tenía derecho a voto') else (REC82.get(rv, 'UNK') if part == 'Votó' else 'UNK')
        d82.append(dict(ccaa=c, sex='male' if x[ix['SEXO']] == 'Hombre' else 'female', age=B.age3(int(x[ix['EDAD']])),
                        edu='tertiary' if x[ix['NIVELESTENTREV']].startswith(B.TERT) else 'other', rec=rec, w=float(x[ix['PESO']].replace(',', '.')),
                        raw={k: x[ix[k]] for k in ('ECOESP', 'PESPANNA1', 'PPERSONAL1', 'VALORALIDERES_3', 'LIDERESCONOCE_3', 'REGISTRO')}))
    def pool82(c, rec, a, s, e):
        for keys in ((c, rec, a, s, e), (c, rec, a, s, None), (c, rec, a, None, None), (c, rec, None, None, None), (None, rec, a, None, None), (None, rec, None, None, None)):
            cand = [d for d in d82 if d['rec'] == rec and (keys[0] is None or d['ccaa'] == keys[0]) and (keys[2] is None or d['age'] == keys[2])
                    and (keys[3] is None or d['sex'] == keys[3]) and (keys[4] is None or d['edu'] == keys[4])]
            if len(cand) >= 10:
                return cand, sum(k is not None for k in keys)
        return [d for d in d82 if d['rec'] == rec], 1
    def pool84(c, rec, a, s, e):
        for keys in ((c, rec, a, s, e), (c, rec, a, s, None), (c, rec, a, None, None), (c, rec, None, None, None), (None, rec, None, None, None)):
            cand = [d for d in d84 if d['rec'] == rec and (keys[0] is None or d['ccaa'] == keys[0]) and (keys[2] is None or d['age'] == keys[2])
                    and (keys[3] is None or d['sex'] == keys[3]) and (keys[4] is None or d['edu'] == keys[4])]
            if len(cand) >= 10:
                return cand, sum(k is not None for k in keys)
        return [d for d in d84 if d['rec'] == rec], 1
    def pick(ds):
        w = np.array([d['w'] for d in ds]); return ds[int(rng.choice(len(ds), p=w / w.sum()))]
    TR = json.load(open(os.path.join(ROOT, 'run', 'problem_labels.json'), encoding='utf-8'))
    def problem(lab):
        if lab.startswith(('N.S.', 'N.C.')): return 'ΔΓ/ΔΑ'
        if lab.startswith(('Ninguno', 'No tiene')): return 'Κανένα'
        return next((v for k, v in TR.items() if lab.startswith(k)), 'Άλλο')
    E10 = [('El/la candidato', 'Ο αρχηγός του'), ('El partido que mejor representa', 'Η ιδεολογική μου ταύτιση'), ('Por el programa', 'Οι προγραμματικές του θέσεις'),
           ('El partido que está más capacitado', 'Οι προγραμματικές του θέσεις'), ('Intentar evitar', 'Η αποτροπή της επικράτησης άλλου κόμματος'),
           ('Se necesita un cambio', 'Η ανάγκη αλλαγής κυβέρνησης'), ('N.S.', 'ΔΓ/ΔΑ'), ('N.C.', 'ΔΓ/ΔΑ'), ('Ninguna', 'ΔΓ/ΔΑ')]
    PM = {'Pedro Sánchez': 'Pedro Sánchez', 'Alberto Núñez Feijóo': 'Alberto Núñez Feijóo', 'Santiago Abascal': 'Santiago Abascal', 'Yolanda Díaz': 'Yolanda Díaz'}
    REC_E11 = {'PP': 'PP', 'UPN': 'UPN', 'PSOE': 'PSOE', 'VOX': 'Vox', 'Sumar': 'Sumar', 'ERC': 'ERC', 'Junts': 'Junts', 'EH Bildu': 'EH Bildu', 'EAJ-PNV': 'PNV', 'BNG': 'BNG',
               'CCa': 'CC', 'Otro partido': 'Άλλο κόμμα', 'PACMA': 'Άλλο κόμμα', 'En blanco': 'Λευκό', 'Voto nulo': 'Άκυρο'}
    NET = {'Instagram': 'Instagram', 'Facebook': 'Facebook', 'Twitter/X': 'X', 'TikTok': 'TikTok', 'YouTube': 'YouTube', 'WhatsApp': 'WhatsApp / Telegram', 'Telegram': 'WhatsApp / Telegram',
           'En Internet (Google, foros, blogs, podcast)': 'Ενημερωτικές ιστοσελίδες', 'En redes de medios de comunicación (periódicos, radio, televisión)': 'Ενημερωτικές ιστοσελίδες'}
    LEAD = {'Pedro Sánchez': 1, 'Alberto Núñez Feijóo': 2, 'Santiago Abascal': 3, 'Gabriel Rufián': 6, 'Irene Montero': 7}
    out = []
    lv82 = defaultdict(int)
    for p in resp:
        a3, e2 = B.age3_band(p['age_band']), ('tertiary' if p['education'] == 'tertiary' else 'other')
        g = p['recall_group_2023']
        dA = by_reg[p['donor_registro']]['raw']
        ds82, lvl = pool82(p['ccaa'], g, a3, p['gender'], e2); lv82[lvl] += 1
        dB = pick(ds82)['raw']
        a = {}
        pv = dA['PROBVOTO'].split(' ')[0]
        a['E6'] = pv if pv.isdigit() else 'ΔΓ/ΔΑ'
        a['E7'] = map_party(dA['INTENCIONG']) or 'Δεν έχω αποφασίσει'
        has_party = a['E7'] in E7MAP.values() or a['E7'] == 'Άλλο κόμμα'
        alt = map_party(dA['INTENCIONGALTER'], kind='E9')
        a['E9'] = (alt or 'ΔΓ/ΔΑ') if (has_party or a['E7'] == 'Δεν έχω αποφασίσει') else 'SKIPPED'
        if a['E9'] == a['E7']:
            a['E9'] = 'Κανένα άλλο'
        a['E10'] = next((v for k, v in E10 if dA['RAZON1'].startswith(k)), 'Άλλος λόγος') if has_party else 'SKIPPED'
        if g == 'ABST': a['E11'] = 'Αποχή'
        elif g == 'NORIGHT': a['E11'] = 'Δεν είχα δικαίωμα ψήφου'
        else: a['E11'] = REC_E11.get(dA['RECUVOTOG'], 'Άλλο κόμμα')
        # Ε12 — αν ο δότης δεν ρωτήθηκε (Rufián/Montero μετά τις 21/10) → άλλος δότης του ίδιου κελιού που ρωτήθηκε
        dsA, _ = pool84(p['ccaa'], g, a3, p['gender'], e2)
        for nm, k in LEAD.items():
            v = dA[f'LIDERESVALORA_{k}']
            if v == '':  # δεν ρωτήθηκε (προστέθηκε 21/10)
                asked = [d for d in dsA if d['raw'][f'LIDERESVALORA_{k}'] != ''] or [d for d in d84 if d['rec'] == g and d['raw'][f'LIDERESVALORA_{k}'] != '']
                v = pick(asked)['raw'][f'LIDERESVALORA_{k}']
            a[f'E12|{nm}'] = score5(v) or ('Δεν γνωρίζω το πρόσωπο' if v == 'No procede' else 'ΔΓ/ΔΑ')
        vd = dB['VALORALIDERES_3']
        a['E12|Yolanda Díaz'] = score5(vd) or ('Δεν γνωρίζω το πρόσωπο' if vd == 'N.P.' else 'ΔΓ/ΔΑ')
        pm = dA['PREFPTE']
        a['E13'] = PM.get(pm) or ('Κανέναν' if pm.startswith('Ninguno') else 'ΔΓ/ΔΑ' if pm in ('N.S.', 'N.C.') else 'Άλλο πρόσωπο')
        ec = dB['ECOESP']
        a['E2'] = {'Muy buena': 'Πολύ καλή', 'Buena': 'Αρκετά καλή', '(NO LEER) Regular': 'Ούτε καλή ούτε κακή', 'Mala': 'Αρκετά κακή', 'Muy mala': 'Πολύ κακή'}.get(ec, 'ΔΓ/ΔΑ')
        a['E16'] = problem(dB['PESPANNA1']); a['E17'] = problem(dB['PPERSONAL1'])
        iv = dA['ESCIDEOL'].split(' ')[0]
        if iv.isdigit():
            x = (int(iv) - 1) * 10 / 9; lo = int(np.floor(x)); a['E22'] = str(min(10, lo + (1 if rng.random() < x - lo else 0)))
        else:
            a['E22'] = 'ΔΓ/ΔΑ'
        src = []
        for m in (dA['MEDIO_1'], dA['MEDIO_2']):
            if m == 'Televisión': src.append('Τηλεόραση')
            elif m == 'Radio': src.append('Ραδιόφωνο')
            elif m.startswith('Prensa'): src.append('Εφημερίδες' if rng.random() < 0.5 else 'Ενημερωτικές ιστοσελίδες')
            elif m == 'Redes sociales': src.append(NET.get(dA['REDES'], 'Άλλη πηγή'))
            elif m.startswith('Contactos'): src.append('Φίλοι και οικογένεια')
            elif m.startswith('(NO LEER) No se informa'): src.append('Δεν ενημερώνομαι')
            elif m.startswith('(NO LEER) Otros'): src.append('Άλλη πηγή')
        a['E26'] = '; '.join(dict.fromkeys(src)) or 'ΔΓ/ΔΑ'
        out.append({**{k: p[k] for k in ('respondent_id', 'ccaa', 'gdl', 'gender', 'age_band', 'education', 'income_quintile', 'settlement', 'household_type', 'weight', 'recall_group_2023')},
                    'donor_3584': p['donor_registro'], 'donor_3584_match_level': p['donor_match_level'], 'donor_3582': dB['REGISTRO'], 'donor_3582_match_level': lvl, **a})
    # Ε1: Eurobarometer — χωρίς ατομικά δεδομένα → ανεξάρτητη κλήρωση (όπως στην έκδοση 1)
    ev1 = json.load(open(os.path.join(ROOT, 'run', 'evidence.json'), encoding='utf-8'))
    d1 = ev1['E1']['dist']; k1 = list(d1); p1 = np.array([d1[k] for k in k1]); p1 = p1 / p1.sum()
    for r in out:
        r['E1'] = k1[int(rng.choice(len(k1), p=p1))]
    qids = [q['id'] for q in Q]
    cols = list(out[0].keys())[:15]
    ans = sorted({k for r in out for k in r if k not in cols}, key=lambda k: (int(k.split('|')[0][1:]), k))
    for q in qids:
        if q not in ans and not any(x.startswith(q + '|') for x in ans):
            ans.append(q)
    ans = sorted(ans, key=lambda k: (int(k.split('|')[0][1:]), k))
    with open(os.path.join(ROOT, 'run', 'respondents_v2_1000.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols + ans + ['label'], restval='NOT_ESTIMATED')
        w.writeheader()
        for r in out:
            w.writerow({**r, 'label': 'ΣΥΝΘΕΤΙΚΟΣ ΕΡΩΤΩΜΕΝΟΣ — ΟΧΙ ΠΡΑΓΜΑΤΙΚΟ ΠΡΟΣΩΠΟ (απαντήσεις πραγματικών δοτών CIS με το ίδιο προφίλ)'})
    # κατηγορίες τεκμηρίωσης έκδοσης 2
    U84, U82 = 'CIS 3584 ατομικά δεδομένα (45.074, 7–30/10/2026)', 'CIS 3582 ατομικά δεδομένα (5.025, 1–6/10/2026)'
    E = {'E1': ('E', ev1['E1']['source'], 'Χωρίς ατομικά δεδομένα: κληρώνεται ανεξάρτητα από το προφίλ.'),
         'E2': ('S', U82 + ', ECOESP', 'Δότης με ίδιο προφίλ. Το CIS δεν διαβάζει μεσαία επιλογή («regular» αυθόρμητα).'),
         'E6': ('E', U84 + ', PROBVOTO', 'Δότης με ίδιο προφίλ· ίδια κλίμακα 0–10.'),
         'E7': ('E', U84 + ', INTENCIONG', 'Άμεση πρόθεση ψήφου του δότη (όπως σε πραγματική έρευνα: με αναποφάσιστους). Ψήφος 2023 βαθμονομημένη στο επίσημο αποτέλεσμα.'),
         'E9': ('E', U84 + ', INTENCIONGALTER', 'Δότης με ίδιο προφίλ.'),
         'E10': ('S', U84 + ', RAZON1', 'Κατηγορίες CIS αντιστοιχισμένες στις κατηγορίες του ερωτηματολογίου.'),
         'E11': ('E', 'Επίσημο αποτέλεσμα 2023 (ομάδα ψήφου) + ' + U84 + ' (κόμμα μέσα στην ομάδα)', ''),
         'E12': ('S', U84 + ' (Sánchez, Feijóo, Abascal, Rufián, Montero) · ' + U82 + ' (Díaz)', 'Ατομική βαθμολογία 1–10 του δότη → 5 κατηγορίες (1–2 πολύ αρνητική … 9–10 πολύ θετική). Belarra, Ayuso, Alvise Pérez: δεν βαθμολογήθηκαν.'),
         'E13': ('E', U84 + ', PREFPTE', 'Δότης με ίδιο προφίλ (η βαθμονόμηση ψήφου 2023 διορθώνει την απόκλιση του CIS).'),
         'E16': ('E', U82 + ', PESPANNA1', 'Πρώτη αυθόρμητη αναφορά του δότη.'),
         'E17': ('E', U82 + ', PPERSONAL1', 'Πρώτη αυθόρμητη αναφορά του δότη.'),
         'E22': ('S', U84 + ', ESCIDEOL', 'Κλίμακα 1–10 του δότη → 0–10 (γραμμικά).'),
         'E26': ('S', U84 + ', MEDIO_1/2 + REDES', 'Έως 2 μέσα του δότη· «τύπος» μοιράζεται 50/50 σε εφημερίδες/ιστοσελίδες· το δίκτυο = το κύριο δίκτυο του δότη.')}
    ev2 = {}
    for q in Q:
        if q['id'] in E:
            c, s, n = E[q['id']]; ev2[q['id']] = dict(cls=c, source=s, note=n)
        else:
            ev2[q['id']] = dict(cls='NA', note=ev1.get(q['id'], {}).get('note', 'Χωρίς ισπανική πηγή.'))
    ev2['E12']['not_estimated_items'] = ['Ione Belarra', 'Isabel Díaz Ayuso', 'Alvise Pérez']
    json.dump(ev2, open(os.path.join(ROOT, 'run', 'evidence_v2.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('ok', len(out), 'levels 3582', dict(lv82))


if __name__ == '__main__':
    main()
