"""Μηχανή δοτών από δημοσιευμένους πίνακες (Π3 της προκαταχώρισης).

Δότες = πραγματικές απαντήσεις ανά προφίλ (crosstabs). Για κάθε ερώτηση:
  pooled(q, breakdown) -> {τιμή_προφίλ: {απάντηση: p}}  (σταθμισμένος μέσος δημοσκοπήσεων, βάρος base_n ή 1)
  person_dist(q, person) -> {απάντηση: p} = P(a|κύριο) × Π clip(P(a|χ)/P(a), 0.5, 2), κανονικοποιημένο
"""
from __future__ import annotations

import csv
import glob
import os
import re
import unicodedata
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CAP = 2.0


def strip_acc(s):
    s = unicodedata.normalize('NFD', str(s))
    return ''.join(c for c in s if unicodedata.category(c) != 'Mn').upper().strip()


# ---- κανονικοποίηση ονομάτων (ετικέτες ερωτηματολογίου) ----
PARTY_ALIASES = [
    (r'^(ΝΔ|Ν\.Δ\.?|ΝΕΑ ΔΗΜΟΚΡΑΤΙΑ)', 'Νέα Δημοκρατία'),
    (r'ΣΑΜΑΡΑ', 'Νέο κόμμα Αντώνη Σαμαρά'),
    (r'(ΕΛ\.?Α\.?Σ|ΤΣΙΠΡΑ)', 'ΕΛ.Α.Σ. – Αλέξης Τσίπρας'),
    (r'^(ΠΑΣΟΚ|ΠΑ\.ΣΟ\.Κ)', 'ΠΑΣΟΚ – Κίνημα Αλλαγής'),
    (r'(ΕΛΛΗΝΙΚΗ ΛΥΣΗ|ΕΛ\. ?ΛΥΣΗ|^ΕΛΛ?\.? ?ΛΥΣΗ)', 'Ελληνική Λύση'),
    (r'^ΚΚΕ|^Κ\.Κ\.Ε', 'ΚΚΕ'),
    (r'ΠΛΕΥΣΗ', 'Πλεύση Ελευθερίας'),
    (r'(ΚΑΡΥΣΤΙΑΝΟΥ|ΕΛΠΙΔΑ ΓΙΑ ΤΗ ΔΗΜΟΚΡΑΤΙΑ)', 'Ελπίδα για τη Δημοκρατία – Μαρία Καρυστιανού'),
    (r'ΦΩΝΗ ΛΟΓΙΚΗΣ', 'Φωνή Λογικής'),
    (r'ΣΥΜΜΑΧΙΑ ΕΛΛΗΝΩΝ', 'Συμμαχία Ελλήνων'),
    (r'^(ΜΕΡΑ ?25|ΜΕΡΑ25)', 'ΜέΡΑ25'),
    (r'^ΣΥΡΙΖΑ', 'ΣΥΡΙΖΑ – Προοδευτική Συμμαχία'),
    (r'^ΔΗΜΟΚΡΑΤΕΣ', 'Δημοκράτες'),
    (r'^ΝΙΚΗ', 'ΝΙΚΗ'),
    (r'ΝΕΑ ΑΡΙΣΤΕΡΑ', 'Νέα Αριστερά'),
    (r'ΚΙΝΗΜΑ ΔΗΜΟΚΡΑΤΙΑΣ', 'Κίνημα Δημοκρατίας'),
    (r'ΣΠΑΡΤΙΑΤΕΣ', 'Σπαρτιάτες'),
    (r'^(ΑΛΛΟ|ΑΛΛΑ|ΑΛΛΟ ΚΟΜΜΑ)', 'Άλλο κόμμα'),
    (r'^ΛΕΥΚΟ ?/ ?ΑΚΥΡΟ|^ΑΚΥΡΟ ?/ ?ΛΕΥΚΟ', 'Λευκό/Άκυρο'),
    (r'^ΛΕΥΚΟ', 'Λευκό'), (r'^ΑΚΥΡΟ', 'Άκυρο'),
    (r'^(ΑΠΟΧΗ|ΔΕΝ ΘΑ ΨΗΦΙΣ)', 'Αποχή'),
    (r'(ΑΝΑΠΟΦΑΣΙΣΤ|ΔΕΝ ΕΧΩ ΑΠΟΦΑΣΙΣ|ΔΓ|ΔΕΝ ΓΝΩΡΙΖ|ΑΔΙΕΥΚΡΙΝ)', 'Δεν έχω αποφασίσει'),
    (r'(ΔΕΝ ΑΠΑΝΤ|ΔΑ$|ΑΡΝΗΣΗ)', 'Δεν επιθυμώ να απαντήσω'),
]


def norm_party(x):
    s = strip_acc(x)
    for pat, lab in PARTY_ALIASES:
        if re.search(pat, s):
            return lab
    return None


RECALL_ALIASES = [
    (r'^(ΝΔ|Ν\.Δ|ΝΕΑ ΔΗΜΟΚΡΑΤΙΑ)', 'Νέα Δημοκρατία'), (r'^ΣΥΡΙΖΑ', 'ΣΥΡΙΖΑ'), (r'^(ΠΑΣΟΚ|ΚΙΝΑΛ)', 'ΠΑΣΟΚ – ΚΙΝΑΛ'),
    (r'^ΚΚΕ', 'ΚΚΕ'), (r'ΣΠΑΡΤΙΑΤΕΣ', 'Σπαρτιάτες'), (r'ΛΥΣΗ', 'Ελληνική Λύση'), (r'^ΝΙΚΗ', 'ΝΙΚΗ'), (r'ΠΛΕΥΣΗ', 'Πλεύση Ελευθερίας'),
    (r'^ΜΕΡΑ', 'ΜέΡΑ25'), (r'^(ΑΛΛΟ|ΑΛΛΑ)', 'Άλλο κόμμα'), (r'(ΛΕΥΚΟ|ΑΚΥΡΟ)', 'Λευκό / Άκυρο'),
    (r'(ΑΠΟΧΗ|ΔΕΝ ΨΗΦΙΣ)', 'Δεν ψήφισα'), (r'(ΔΙΚΑΙΩΜΑ|ΝΕΟΙ ΨΗΦΟΦΟΡ|ΠΡΩΤΟΨΗΦ)', 'Δεν είχα δικαίωμα ψήφου'),
]


def norm_recall(x):
    s = strip_acc(x)
    for pat, lab in RECALL_ALIASES:
        if re.search(pat, s):
            return lab
    return None


# ---- φόρτωση πινάκων ----
def load_long(paths):
    rows = []
    for p in paths:
        for r in csv.DictReader(open(p, encoding='utf-8')):
            try:
                r['pct'] = float(str(r.get('pct', '')).replace(',', '.'))
            except ValueError:
                continue
            try:
                r['base_n'] = float(r.get('base_n') or 0)
            except ValueError:
                r['base_n'] = 0.0
            rows.append(r)
    return rows


def pooled(rows, qid, breakdown, ans_norm=lambda a: a, val_norm=lambda v: v, sources=None, measure=None):
    """{τιμή: {απάντηση: p}} — μέσος όρος δημοσκοπήσεων ανά κελί, βάρος base_n (αλλιώς 1). Κάθε δημοσκόπηση κανονικοποιείται πρώτα."""
    per = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))   # src -> val -> ans -> pct
    base = defaultdict(dict)
    for r in rows:
        if r.get('question_id') != qid or r.get('breakdown') != breakdown:
            continue
        if measure and r.get('measure') not in (measure, '', None):
            continue
        if sources and r['source_id'] not in sources:
            continue
        a, v = ans_norm(r['answer']), val_norm(r['breakdown_value'])
        if a is None or v is None:
            continue
        per[r['source_id']][v][a] += r['pct']
        base[r['source_id']][v] = max(base[r['source_id']].get(v, 0), r['base_n'])
    acc = defaultdict(lambda: defaultdict(float)); wsum = defaultdict(float)
    for s, vals in per.items():
        for v, d in vals.items():
            t = sum(d.values())
            if t <= 0:
                continue
            w = base[s].get(v) or 1.0
            for a, x in d.items():
                acc[v][a] += w * x / t
            wsum[v] += w
    return {v: {a: x / wsum[v] for a, x in d.items()} for v, d in acc.items()}


def _norm(d):
    t = sum(d.values())
    return {k: v / t for k, v in d.items()} if t > 0 else d


def person_dist(primary: dict, total: dict, modifiers: list):
    """primary: P(a | κύριο προφίλ). modifiers: λίστα από P(a | χ) για τα χαρακτηριστικά του προσώπου. total: P(a)."""
    out = {}
    for a, p in primary.items():
        f = 1.0
        for m in modifiers:
            if m and a in m and total.get(a, 0) > 0:
                f *= min(max(m[a] / total[a], 1 / CAP), CAP)
        out[a] = p * f
    return _norm(out)


def draw(dist, rng):
    keys = list(dist); ps = [dist[k] for k in keys]
    t = sum(ps)
    return keys[int(rng.choice(len(keys), p=[x / t for x in ps]))]


def all_xt(pattern='sources/polls/xt_*.csv'):
    return sorted(glob.glob(os.path.join(HERE, pattern)))
