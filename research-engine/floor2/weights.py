"""Στάθμιση με ανώτατο όριο — ΜΟΝΙΜΟΣ ΚΑΝΟΝΑΣ ΤΟΥ LAB (απόφαση χρήστη, 29/11/2026).

Καμία μονάδα (πρόσωπο, δότης, κελί) δεν παίρνει βάρος μεγαλύτερο από WEIGHT_CAP = 2 φορές το αρχικό της βάρος,
ούτε μικρότερο από WEIGHT_FLOOR = 0,5. Αν μια ομάδα δεν έχει αρκετό δείγμα για να φτάσει τον στόχο, μένει
υποεκπροσωπημένη και αυτό αναφέρεται — δεν «φουσκώνουμε» λίγους ανθρώπους για να αντιπροσωπεύσουν πολλούς.

Αιτία: στην Ισπανία (PULSO 29N) οι λίγοι απέχοντες του 2023 στο CIS πολλαπλασιάστηκαν ×3 και έδωσαν ~6 μονάδες
επιπλέον στη Vox. Βλ. docs/synthetic-lab/FLOOR2.md.
"""
from __future__ import annotations

import numpy as np

WEIGHT_CAP = 2.0
WEIGHT_FLOOR = 0.5


def capped_rake(base, margins, cap=WEIGHT_CAP, floor=WEIGHT_FLOOR, iters=200, tol=1e-9):
    """Raking (IPF) σε επίπεδο μονάδας με όρια λόγου βάρους.

    base:    βάρη σχεδιασμού (n,)
    margins: λίστα από (labels (n,), {label: target_share}) — οι στόχοι είναι μερίδια που αθροίζουν σε 1
    Επιστρέφει (weights, report). Το report δίνει ανά περιθώριο: στόχος, επιτευχθέν, κενό (μονάδες %),
    και αν η ομάδα έμεινε υποεκπροσωπημένη λόγω ορίου.
    """
    base = np.asarray(base, float)
    w = base.copy()
    lo, hi = base * floor, base * cap
    for _ in range(iters):
        prev = w.copy()
        for labels, target in margins:
            labels = np.asarray(labels)
            tot = w.sum()
            for lab, t in target.items():
                m = labels == lab
                cur = w[m].sum() / tot if tot > 0 else 0
                if cur > 0:
                    w[m] *= t / cur
            w = np.clip(w, lo, hi)
        if np.abs(w - prev).max() < tol * max(1.0, w.max()):
            break
    w = w / w.mean() * base.mean()
    w = np.clip(w, lo, hi)
    report = []
    for labels, target in margins:
        labels = np.asarray(labels)
        for lab, t in target.items():
            got = w[labels == lab].sum() / w.sum()
            at_cap = bool(np.any(np.isclose(w[labels == lab], hi[labels == lab])))
            report.append(dict(group=str(lab), target=round(100 * t, 2), achieved=round(100 * got, 2), gap_pp=round(100 * (got - t), 2),
                               under_represented=bool(got < t - 0.005 and at_cap)))
    ratio = w / base
    return w, dict(margins=report, max_ratio=float(ratio.max()), min_ratio=float(ratio.min()), cap=cap, floor=floor)


def capped_adjust(sample_share, target_share, cap=WEIGHT_CAP, floor=WEIGHT_FLOOR):
    """Συντελεστές προσαρμογής ανά κατηγορία (π.χ. ομάδα ψήφου 2023) με όρια [floor, cap].

    Επιστρέφει (factors, achieved_shares, report). Η κατηγορία που χρειαζόταν μεγαλύτερο συντελεστή μένει υποεκπροσωπημένη.
    """
    keys = list(target_share)
    s = np.array([max(sample_share.get(k, 0.0), 0.0) for k in keys])
    t = np.array([target_share[k] for k in keys])
    s, t = s / s.sum(), t / t.sum()
    # επαναληπτικά: κόβουμε στα όρια και ξανακανονικοποιούμε τις υπόλοιπες
    f = np.divide(t, s, out=np.ones_like(t), where=s > 0)
    for _ in range(100):
        f = np.clip(f, floor, cap)
        ach = s * f / (s * f).sum()
        free = (f > floor + 1e-12) & (f < cap - 1e-12)
        if not free.any():
            break
        scale = (t[free].sum() - 0) / ach[free].sum() if ach[free].sum() > 0 else 1
        f_new = f.copy()
        f_new[free] = f[free] * scale
        if np.allclose(f_new, f, atol=1e-10):
            break
        f = f_new
    f = np.clip(f, floor, cap)
    ach = s * f / (s * f).sum()
    rep = [dict(group=k, sample=round(100 * s[i], 2), target=round(100 * t[i], 2), achieved=round(100 * ach[i], 2), factor=round(float(f[i]), 3),
                limited=bool(np.isclose(f[i], cap) or np.isclose(f[i], floor))) for i, k in enumerate(keys)]
    return dict(zip(keys, f.tolist())), dict(zip(keys, ach.tolist())), rep
