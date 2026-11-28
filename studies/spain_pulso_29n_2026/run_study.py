"""PULSO ELECTORAL 29N — εκτέλεση 1.000 συνθετικών προσώπων (Ισπανία).

Ακολουθεί τους κανόνες της Viewscope v2 (μηχανισμός EGPS: απαντά μόνο όπου υπάρχει τεκμηρίωση):
  E  = ισπανική πηγή, ίδιος πληθυσμός, ισοδύναμη ερώτηση, πεδίο < 3 ετών
  S  = χρειάστηκε αντιστοίχιση κλίμακας/διατύπωσης ή η πηγή είναι ≥ 3 ετών ή δηλωμένη παραδοχή
  T  = πηγή άλλου γεωγραφικού επιπέδου (π.χ. ΕΕ) — δεν χρησιμοποιείται εδώ
  NA = χωρίς βάση → δεν παράγεται απάντηση (NOT_ESTIMATED)
Είσοδοι: run/population_frame.csv, run/evidence.json, run/vote_probs.json (από vote_build.py).
Μηδενικές κλήσεις API. Σταθερό seed.
"""
import csv, hashlib, json, os, sys
import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, 'questionnaire'))
from questions import Q, PARTIES, REGIONAL  # noqa: E402

SEED = 20261129
LABEL = 'ΣΥΝΘΕΤΙΚΟΣ ΕΡΩΤΩΜΕΝΟΣ — ΟΧΙ ΠΡΑΓΜΑΤΙΚΟ ΠΡΟΣΩΠΟ'


def norm(d):
    s = sum(max(0.0, float(v)) for v in d.values())
    return {k: max(0.0, float(v)) / s for k, v in d.items()} if s > 0 else {}


def draw(rng, dist):
    keys = list(dist)
    p = np.array([dist[k] for k in keys])
    return keys[int(rng.choice(len(keys), p=p / p.sum()))]


def inv_cdf(dist, u):
    keys = sorted(dist, key=lambda k: float(k))
    tot = sum(float(v) for v in dist.values())
    dist = {k: float(v) / tot for k, v in dist.items()}
    c = 0.0
    for k in keys:
        c += dist[k]
        if u <= c:
            return k
    return keys[-1]


def main():
    pop = list(csv.DictReader(open(os.path.join(ROOT, 'run', 'population_frame.csv'), encoding='utf-8')))
    ev = json.load(open(os.path.join(ROOT, 'run', 'evidence.json'), encoding='utf-8'))
    vp = json.load(open(os.path.join(ROOT, 'run', 'vote_probs.json'), encoding='utf-8'))
    qby = {q['id']: q for q in Q}
    rng = np.random.default_rng(SEED)
    out = []
    for r in pop:
        a = {}
        reg = r['ccaa']
        u = rng.random()  # λανθάνουσα προδιάθεση συμμετοχής (συνδέει Ε6 και Ε7)
        # --- Ε11 ανάκληση 2023 (επίσημα αποτελέσματα ανά ΑΚ· 18–24: μερίδιο χωρίς δικαίωμα 3/7, παραδοχή S)
        rec = vp['recall_2023'][reg]
        if r['age_band'] == '18-24' and rng.random() < 3 / 7:
            a['E11'] = 'Δεν είχα δικαίωμα ψήφου'
        else:
            a['E11'] = draw(rng, rec)
        # --- Ε6 πιθανότητα ψήφου (κατανομή CIS) με σύζευξη μέσω u
        if 'E6' in ev:
            a['E6'] = inv_cdf(ev['E6']['dist'], u)
        # --- Ε7 πρόθεση ψήφου
        nonvalid = vp['nonvalid']  # μερίδια επί του συνόλου: Δεν θα ψηφίσω, Δεν έχω αποφασίσει, Δεν επιθυμώ να απαντήσω, Λευκό, Άκυρο
        p_abst = nonvalid.get('Δεν θα ψηφίσω', 0)
        if u < p_abst:
            a['E7'] = 'Δεν θα ψηφίσω'
        else:
            rest = {k: v for k, v in nonvalid.items() if k != 'Δεν θα ψηφίσω'}
            p_party_mass = 1 - sum(nonvalid.values())
            cond = {k: v / (1 - p_abst) for k, v in rest.items()}
            trans = vp['intent_given_recall'].get(reg, {}).get(a['E11']) or vp['intent_by_region'][reg]
            for k, v in trans.items():
                cond[k] = cond.get(k, 0) + v * p_party_mass / (1 - p_abst)
            a['E7'] = draw(rng, norm(cond))
        voted_party = a['E7'] in PARTIES or a['E7'] == 'Άλλο κόμμα'
        # --- υπόλοιπες ερωτήσεις από κατανομές τεκμηρίωσης (ανεξάρτητες κληρώσεις, όπως ο EGPS)
        for q in Q:
            qid = q['id']
            if qid in a or qid not in ev or ev[qid].get('cls') == 'NA':
                continue
            if qid in ('E8', 'E10') and not voted_party:
                a[qid] = 'SKIPPED'
                continue
            if qid == 'E9' and not (voted_party or a['E7'] == 'Δεν έχω αποφασίσει'):
                a[qid] = 'SKIPPED'
                continue
            e = ev[qid]
            t = q['type']
            if t in ('single', 'open', 'scale'):
                if e.get('conditional_on') == 'E7':
                    d = dict(e['cond'].get(a['E7']) or e['cond']['Δεν έχω αποφασίσει'])
                else:
                    d = dict(e['dist'])
                if qid == 'E9' and a['E7'] in d:
                    d.pop(a['E7'])  # δεύτερη επιλογή ≠ πρώτη
                a[qid] = draw(rng, norm(d))
            elif t in ('grid', 'grid_scale'):
                for item, d in e['items'].items():
                    a[f'{qid}|{item}'] = draw(rng, norm(d))
            elif t == 'multi':
                picks = [opt for opt, p in e['dist'].items() if rng.random() < float(p)]
                picks = sorted(picks, key=lambda o: -float(e['dist'][o]))[: q.get('max', 99)]
                a[qid] = '; '.join(picks) if picks else e.get('empty', 'Καμία επιλογή')
        out.append({**r, **{k: v for k, v in a.items()}, 'label': LABEL})
    cols = list(pop[0].keys())
    extra = []
    for row in out:
        for k in row:
            if k not in cols and k not in extra and k != 'label':
                extra.append(k)
    for q in Q:
        if ev.get(q['id'], {}).get('cls') == 'NA' and q['id'] not in extra:
            extra.append(q['id'])
    order = cols + sorted(extra, key=lambda k: (int(k.split('|')[0][1:]), k)) + ['label']
    p = os.path.join(ROOT, 'run', 'respondents_1000.csv')
    with open(p, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=order, restval='NOT_ESTIMATED')
        w.writeheader()
        w.writerows(out)
    sha = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    print('ok', len(out), sha[:16])
    return sha


if __name__ == '__main__':
    main()
