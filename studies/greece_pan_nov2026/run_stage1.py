"""Στάδιο 1: δημογραφικά, Ε7 (ψήφος 2023), Ε3 από δότες όπου υπάρχουν, Ε8 από δότες. Ό,τι λείπει σημαδεύεται για AI persona.
  python3 -I studies/greece_pan_nov2026/run_stage1.py
"""
import csv, json, os, sys
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import engine as E  # noqa: E402

RUN = os.path.join(HERE, 'run')
rng = np.random.default_rng(20261130)
GRAY = 'GRAY'; OTHERS = 'OTHERS'


def flows():
    """Metron Οκτ.+Νοε. 2026: P(Ε3 | ψήφος 2023) για ΝΔ, ΣΥΡΙΖΑ, ΠΑΣΟΚ (ίσο βάρος ανά κύμα). Επίσης η αναλογία των υποκατηγοριών της
    «γκρίζας ζώνης» στο σύνολο κάθε κύματος (λευκό-άκυρο / αποχή / αναποφάσιστοι / ΔΑ) για το σπάσιμό της."""
    acc = defaultdict(lambda: defaultdict(float)); gray = defaultdict(float); listed = defaultdict(set)
    for f in ('xt_metron_202610.csv', 'xt_metron_202611.csv'):
        rows = list(csv.DictReader(open(os.path.join(HERE, 'sources', 'polls', f), encoding='utf-8')))
        g = defaultdict(dict)
        for r in rows:
            if r['question_id'] != 'Q3' or r['measure'] != 'intention_raw':
                continue
            if r['breakdown'] == 'recall2023':
                rec = E.norm_recall(r['breakdown_value'])
                a = r['answer']; s = E.strip_acc(a)
                lab = GRAY if 'ΓΚΡΙΖΑ' in s else OTHERS if s.startswith('ΛΟΙΠ') else E.norm_party(a)
                g[rec][lab] = g[rec].get(lab, 0) + float(r['pct'])
                if lab not in (GRAY, OTHERS):
                    listed[rec].add(lab)
            elif r['breakdown'] == 'total':
                s = E.strip_acc(r['answer'])
                k = 'Λευκό/Άκυρο' if 'ΑΚΥΡΟ' in s else 'Αποχή' if 'ΨΗΦΙΣ' in s else 'Δεν έχω αποφασίσει' if 'ΑΝΑΠΟΦ' in s else 'Δεν επιθυμώ να απαντήσω' if s == 'ΔΑ' else None
                if k:
                    gray[k] += float(r['pct'])
        for rec, d in g.items():
            t = sum(d.values())
            for k, v in d.items():
                acc[rec][k] += v / t / 2
    gt = sum(gray.values())
    return {r: dict(d) for r, d in acc.items()}, {k: v / gt for k, v in gray.items()}, {r: sorted(s) for r, s in listed.items()}


Q8_OPTS = ['Σίγουρα θα το ψήφιζα', 'Μάλλον θα το ψήφιζα', 'Μάλλον δεν θα το ψήφιζα', 'Σίγουρα δεν θα το ψήφιζα', 'Δεν γνωρίζω / Δεν απαντώ']
OP_MAP = {'ΠΟΛΥ': 0, 'ΑΡΚΕΤΑ': 1, 'ΛΙΓΟ': 2, 'ΚΑΘΟΛΟΥ': 3, 'ΔΓ/ΔΑ': 4}
EU_OF_RECALL = {'Νέα Δημοκρατία': 'Ν.Δ.', 'ΣΥΡΙΖΑ': 'ΣΥΡΙΖΑ', 'ΠΑΣΟΚ – ΚΙΝΑΛ': 'ΠΑΣΟΚ', 'ΚΚΕ': 'ΚΚΕ', 'Ελληνική Λύση': 'ΕΛΛΗΝΙΚΗ ΛΥΣΗ',
                'Πλεύση Ελευθερίας': 'ΠΛΕΥΣΗ ΕΛΕΥΘΕΡΙΑΣ', 'ΝΙΚΗ': 'ΝΙΚΗ', 'ΜέΡΑ25': 'ΜΕΡΑ25'}


def q8_tables():
    """Opinion Poll Σεπ.+Νοε. 2026: Ε8 ανά ψήφο Ευρωεκλογών 2024 (υποκατάστατο της ψήφου 2023 — δηλώνεται) και σύνολο.
    Η κλίμακα ΠΟΛΥ/ΑΡΚΕΤΑ/ΛΙΓΟ/ΚΑΘΟΛΟΥ αντιστοιχίζεται στις 4 βαθμίδες του ερωτηματολογίου."""
    rows = list(csv.DictReader(open(os.path.join(HERE, 'sources', 'polls', 'samaras_xt.csv'), encoding='utf-8')))
    by = defaultdict(lambda: np.zeros(5)); cnt = defaultdict(int)
    for r in rows:
        if r['question_id'] != 'Q8' or r['firm'] != 'Opinion Poll' or r['field_start'] < '2026-09':
            continue
        if r['breakdown'] == 'total':
            key = 'TOTAL'
        elif r['breakdown_value'].startswith('ψήφος Ευρωεκλογών 2024: '):
            key = r['breakdown_value'].split(': ', 1)[1]
        else:
            continue
        a = OP_MAP.get(r['answer'].strip())
        if a is None:
            continue
        by[(key, r['source_id'])][a] += float(r['pct'])
    out = defaultdict(lambda: np.zeros(5)); n = defaultdict(int)
    for (key, src), v in by.items():
        out[key] += v / v.sum(); n[key] += 1
    return {k: v / n[k] for k, v in out.items()}


def main():
    persons = json.load(open(os.path.join(RUN, 'population_1000.json'), encoding='utf-8'))
    fl, gray, listed = flows()
    q8 = q8_tables()
    out = []
    for p in persons:
        rec = E.draw(p['recall_true'], rng)
        r = dict(pid=p['pid'], Q1='Ναι', Q20=p['sex_lab'], Q21=p['age_lab'], Q22=p['region'], Q23=p['urb_lab'], Q24=p['edu_lab'],
                 Q25=p['occ'], Q7=rec, cls={'Q7': 'S', 'Q20': 'S', 'Q21': 'S', 'Q22': 'S', 'Q23': 'S', 'Q24': 'S', 'Q25': 'S', 'Q1': 'S'})
        if rec in fl:
            a = E.draw(fl[rec], rng)
            if a == GRAY:
                r['Q3'] = E.draw(gray, rng); r['cls']['Q3'] = 'E'
            elif a == OTHERS:
                r['Q3'] = None; r['Q3_exclude'] = listed[rec]; r['cls']['Q3'] = 'A'   # «λοιπά» της ομάδας: η AI persona διαλέγει εκτός λίστας
            else:
                r['Q3'] = a; r['cls']['Q3'] = 'E'
        else:
            r['Q3'] = None; r['cls']['Q3'] = 'A'
        if r.get('Q3') == 'Λευκό/Άκυρο':
            r['Q3'] = 'Λευκό' if rng.random() < 0.5 else 'Άκυρο'   # ο πίνακας δεν τα χωρίζει — ισόποσα (S)
        key = EU_OF_RECALL.get(rec, 'TOTAL')
        v = q8.get(key, q8['TOTAL'])
        r['Q8'] = Q8_OPTS[int(rng.choice(5, p=v / v.sum()))]; r['cls']['Q8'] = 'E'
        out.append(r)
    json.dump(dict(flows=fl, gray=gray, listed=listed, q8={k: list(v) for k, v in q8.items()}),
              open(os.path.join(RUN, 'stage1_donors.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(out, open(os.path.join(RUN, 'stage1.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    c = defaultdict(int)
    for r in out:
        c[r['Q3'] or ('AI' if r['cls']['Q3'] == 'A' else '?')] += 1
    print('Q3', dict(sorted(c.items(), key=lambda x: -x[1])))
    c = defaultdict(int)
    for r in out:
        c[r['Q8']] += 1
    print('Q8', dict(c)); print('gray', gray); print('listed', listed)


if __name__ == '__main__':
    main()
