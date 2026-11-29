"""Δύο όροφοι για την επιλογή κόμματος — ΠΡΟΕΠΙΛΕΓΜΕΝΟΣ ΤΡΟΠΟΣ ΤΟΥ LAB για κάθε νέα έρευνα με πρόθεση ψήφου.

ΒΑΣΗ (όπως το τελικό PDF της PULSO 29N — «Πρόβλεψη 2»): κάθε συνθετικό πρόσωπο απαντά όπως πραγματικοί ερωτώμενοι με το ίδιο
προφίλ (δότες ατομικών δεδομένων)· το αποτέλεσμα είναι το ΑΘΡΟΙΣΜΑ των προσώπων. ΟΧΙ μέσος όρος δημοσκοπήσεων.

Όροφος 1 — μπλοκ: P(μπλοκ | πρόσωπο) από τους δότες (το κομμάτι που στην Ισπανία βγήκε σωστό: PP+Vox 48,1 έναντι 48,8).
Όροφος 2 — μοίρασμα μέσα στο μπλοκ, ως γινόμενο τριών ανεξάρτητων πηγών (log-linear pooling, βάρη α):
   (α) δότες: P(κόμμα | μπλοκ, προφίλ) από τις δηλώσεις των ερωτώμενων·
   (β) μετακινήσεις: P(κόμμα | ψήφος στις προηγούμενες εκλογές, περιοχή) από πίνακες οικολογικής συμπερασματολογίας
       πάνω σε ΠΡΑΓΜΑΤΙΚΑ αποτελέσματα ανά εκλογικό τμήμα (ecological.py)· αναπροσαρμοσμένο στο μπλοκ·
   (γ) πιθανότητα ψήφου ανά κόμμα (PTV 0–10): softmax των PTV δοτών με ίδιο προφίλ και ίδια προηγούμενη ψήφο (ptv.py).
Κανόνες από προηγούμενες εκλογές (rules): όριο εισόδου και «χρήσιμη ψήφος», με συντελεστές από ιστορικά δεδομένα.
Στάθμιση: όλα τα βάρη με όριο ×2 (weights.py).
Προαιρετικό, ΚΛΕΙΣΤΟ από προεπιλογή: ρύθμιση του μοιράσματος μέσα στο μπλοκ σε μέσο όρο δημοσκοπήσεων (poll_benchmark).
Ανοίγει ΜΟΝΟ με ρητή εντολή του χρήστη.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .weights import WEIGHT_CAP, capped_adjust


@dataclass
class Floor2Config:
    blocs: dict                                    # {bloc: [party, ...]} — π.χ. {'right_of_ND': ['EL','NIKI','FONI'], 'left': [...], ...}
    alpha_donor: float = 1.0                       # βάρος πηγής (α)
    alpha_transition: float = 1.0                  # βάρος πηγής (β)
    alpha_ptv: float = 1.0                         # βάρος πηγής (γ)
    ptv_temperature: float = 1.5                   # μονάδες PTV ανά log-odds (εκτιμάται από τα δεδομένα: ptv.fit_temperature)
    threshold: float = 3.0                         # όριο εισόδου (%) — Ελλάδα 3%
    near_threshold_factor: float | dict = 1.0      # πολλαπλασιαστής στη ζώνη [threshold−1, threshold+1]· dict {party: f} ανά δεξαμενή (rules.estimate_by_pool)
    big_party_bonus: dict = field(default_factory=dict)  # «χρήσιμη ψήφος» προς το μεγάλο κόμμα του μπλοκ (από rules.estimate)
    poll_benchmark: dict | None = None             # ΚΛΕΙΣΤΟ: {party: share} μόνο με ρητή εντολή χρήστη
    weight_cap: float = WEIGHT_CAP


def _norm(v):
    v = np.clip(np.asarray(v, float), 1e-12, None)
    return v / v.sum()


def pool(parts, alphas):
    """Log-linear pooling: Π p_k^{α_k}, κανονικοποιημένο. Πηγές που λείπουν (None) αγνοούνται."""
    acc = None
    for p, a in zip(parts, alphas):
        if p is None or a == 0:
            continue
        lp = a * np.log(_norm(p))
        acc = lp if acc is None else acc + lp
    if acc is None:
        return None
    e = np.exp(acc - acc.max())
    return e / e.sum()


def person_party_probs(cfg: Floor2Config, bloc_probs: dict, donor_within: dict, transition_within: dict | None, ptv_within: dict | None):
    """Πιθανότητες κόμματος για ΕΝΑ πρόσωπο.
    bloc_probs: {bloc: p} (όροφος 1, από δότες)
    donor_within / transition_within / ptv_within: {bloc: {party: p}} — κάθε πηγή ανά μπλοκ (μπορεί να λείπει)."""
    out = {}
    for b, pb in bloc_probs.items():
        parties = cfg.blocs.get(b)
        if not parties:
            out[b] = out.get(b, 0) + pb          # μπλοκ χωρίς υποδιαίρεση (π.χ. αποχή, λευκό)
            continue
        vec = lambda src: None if not src or b not in src else np.array([src[b].get(p, 0.0) for p in parties])
        q = pool([vec(donor_within), vec(transition_within), vec(ptv_within)], [cfg.alpha_donor, cfg.alpha_transition, cfg.alpha_ptv])
        if q is None:
            q = np.full(len(parties), 1 / len(parties))
        for p, x in zip(parties, q):
            out[p] = out.get(p, 0) + pb * x
    return out


def apply_rules(cfg: Floor2Config, totals: dict):
    """Κανόνες όριου/χρήσιμης ψήφου στα ΣΥΝΟΛΙΚΑ μερίδια, μέσα σε κάθε μπλοκ (το μέγεθος του μπλοκ δεν αλλάζει)."""
    t = dict(totals)
    T = sum(t.values())
    for b, parties in cfg.blocs.items():
        bloc_total = sum(t.get(p, 0) for p in parties)
        if bloc_total <= 0:
            continue
        adj = {}
        for p in parties:
            f = 1.0
            sh = 100 * t.get(p, 0) / T
            if cfg.threshold - 1 <= sh <= cfg.threshold + 1:
                f *= cfg.near_threshold_factor.get(p, 1.0) if isinstance(cfg.near_threshold_factor, dict) else cfg.near_threshold_factor
            f *= cfg.big_party_bonus.get(p, 1.0)
            adj[p] = t.get(p, 0) * min(max(f, 1 / cfg.weight_cap), cfg.weight_cap)
        s = sum(adj.values())
        for p in parties:
            t[p] = adj[p] / s * bloc_total
    return t


def benchmark_within_blocs(cfg: Floor2Config, totals: dict):
    """ΚΛΕΙΣΤΟ από προεπιλογή. Αν ο χρήστης το ζητήσει: ρύθμιση του μοιράσματος μέσα σε κάθε μπλοκ σε εξωτερικά μερίδια,
    με συντελεστές περιορισμένους στο [1/2, 2] (κανόνας στάθμισης)."""
    if not cfg.poll_benchmark:
        return totals, None
    t = dict(totals)
    report = {}
    for b, parties in cfg.blocs.items():
        tgt = {p: cfg.poll_benchmark[p] for p in parties if p in cfg.poll_benchmark}
        if len(tgt) < 2:
            continue
        cur = {p: t.get(p, 0) for p in tgt}
        f, ach, rep = capped_adjust(cur, tgt, cap=cfg.weight_cap, floor=1 / cfg.weight_cap)
        tot = sum(cur.values())
        for p in tgt:
            t[p] = ach[p] * tot
        report[b] = rep
    return t, report


def aggregate(cfg: Floor2Config, person_probs: list, weights) -> dict:
    """Άθροισμα προσώπων → εθνικά μερίδια (%), μετά κανόνες και (μόνο αν ζητηθεί) benchmark."""
    tot = {}
    for pp, w in zip(person_probs, weights):
        for k, v in pp.items():
            tot[k] = tot.get(k, 0) + w * v
    tot = apply_rules(cfg, tot)
    tot, bench = benchmark_within_blocs(cfg, tot)
    T = sum(tot.values())
    return {k: 100 * v / T for k, v in tot.items()}, bench
