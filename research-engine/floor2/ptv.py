"""«Πιθανότητα ψήφου ανά κόμμα» (PTV, 0–10) → σύνολα κομμάτων που σκέφτεται κάθε πρόσωπο και πιθανότητες μέσα στο μπλοκ.

Βιβλιογραφία: van der Eijk, van der Brug, Kroh & Franklin (2006), Electoral Studies — οι PTV μετρούν τη «χρησιμότητα»
κάθε κόμματος για τον ψηφοφόρο· κόμματα με υψηλή PTV στον ίδιο άνθρωπο μοιράζονται δεξαμενή.
Δότες PTV: ερωτώμενοι ELNES / EES (βλ. data/README_ptv.md), με ίδιο προφίλ και ίδια προηγούμενη ψήφο.
"""
from __future__ import annotations

import numpy as np


def softmax_ptv(ptv: dict, parties, temperature=1.5):
    """PTV (0–10) → πιθανότητες στα parties: exp(PTV/τ). Τιμές που λείπουν = 0 (δεν το σκέφτεται)."""
    v = np.array([ptv.get(p, np.nan) for p in parties], float)
    v = np.where(np.isnan(v), 0.0, v)
    e = np.exp((v - v.max()) / temperature)
    return e / e.sum()


def fit_temperature(rows, parties, choice_key='vote', grid=None):
    """Εκτίμηση τ με μέγιστη πιθανοφάνεια: πόσο καλά οι PTV προβλέπουν τη δηλωμένη ψήφο (στα δεδομένα PTV)."""
    grid = grid or [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0]
    best, best_ll = None, -np.inf
    for tau in grid:
        ll, n = 0.0, 0
        for r in rows:
            c = r.get(choice_key)
            if c not in parties:
                continue
            p = softmax_ptv(r['ptv'], parties, tau)[parties.index(c)]
            ll += np.log(max(p, 1e-12)); n += 1
        if n and ll > best_ll:
            best, best_ll = tau, ll
    return best, best_ll


def within_bloc_from_donors(donors, blocs, temperature=1.5, weight_key='w'):
    """Μέσος όρος των softmax-PTV πολλών δοτών (π.χ. όσοι ταιριάζουν στο προφίλ) → {bloc: {party: p}}."""
    out = {}
    for b, parties in blocs.items():
        acc, W = np.zeros(len(parties)), 0.0
        for d in donors:
            if not any(p in d['ptv'] for p in parties):
                continue
            w = d.get(weight_key, 1.0)
            acc += w * softmax_ptv(d['ptv'], parties, temperature); W += w
        if W > 0:
            out[b] = dict(zip(parties, (acc / W).tolist()))
    return out


def consideration_set(ptv: dict, threshold=6):
    """Κόμματα με PTV ≥ threshold: το «σύνολο που σκέφτεται» το πρόσωπο."""
    return sorted([p for p, v in ptv.items() if v is not None and v >= threshold], key=lambda p: -ptv[p])
