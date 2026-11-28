"""Μοντέλο ψήφου για την PULSO ELECTORAL 29N (συνθετική μελέτη).

Αρχή: τα εθνικά μερίδια ΔΕΝ ορίζονται από εμάς· προέρχονται από τον μέσο όρο των δημοσιευμένων δημοσκοπήσεων
πριν από την απαγόρευση (24/11). Η συνεισφορά του μοντέλου είναι η περιφερειακή δομή (ανά ΑΚ/επαρχία), ώστε:
  - τα περιφερειακά κόμματα να ψηφίζονται μόνο εκεί όπου κατεβαίνουν·
  - να γίνεται προβολή εδρών με D'Hondt ανά εκλογική περιφέρεια (όριο 3%).
Μέθοδος: αφετηρία = αποτελέσματα 2023 ανά περιοχή· για Podemos/SALF (νέες ή διασπασμένες λίστες) η περιφερειακή
κατανομή από τις Ευρωεκλογές 2024· raking (IPF) ώστε το σταθμισμένο εθνικό άθροισμα να ισούται με τον μέσο όρο
δημοσκοπήσεων, με σταθερό το σύνολο κάθε περιοχής.
"""
import numpy as np


def ipf(seed, row_tot, col_tot, iters=500, tol=1e-10):
    """seed: R×P (μη αρνητικό), row_tot: R, col_tot: P (ίδιο άθροισμα)."""
    m = seed.astype(float).copy()
    for _ in range(iters):
        rs = m.sum(1, keepdims=True)
        m *= np.divide(row_tot[:, None], rs, out=np.zeros_like(rs), where=rs > 0)
        cs = m.sum(0, keepdims=True)
        m *= np.divide(col_tot[None, :], cs, out=np.zeros_like(cs), where=cs > 0)
        if np.abs(m.sum(1) - row_tot).max() < tol:
            break
    return m


def dhondt(votes, seats, threshold=0.03, valid_total=None):
    """votes: dict party->votes· όριο 3% επί των έγκυρων (περιλαμβάνει λευκά) της περιφέρειας."""
    vt = valid_total if valid_total is not None else sum(votes.values())
    elig = {p: v for p, v in votes.items() if v >= threshold * vt and v > 0}
    out = {p: 0 for p in votes}
    for _ in range(seats):
        p = max(elig, key=lambda k: elig[k] / (out[k] + 1))
        out[p] += 1
    return out
