"""Κανόνες από προηγούμενες εκλογές: όριο εισόδου και «χρήσιμη ψήφος».

Οι συντελεστές ΔΕΝ ορίζονται με το χέρι: εκτιμώνται από ζεύγη (τελευταίες δημοσκοπήσεις πριν από τις εκλογές, αποτέλεσμα)
προηγούμενων εκλογών (Ελλάδα 2019, Μάιος 2023, Ιούνιος 2023, Ευρωεκλογές 2024), με όριο [1/2, 2] (κανόνας στάθμισης).
Βιβλιογραφία για συστηματικά λάθη δημοσκοπήσεων ανά τύπο κόμματος: Jennings & Wlezien (2018), Nature Human Behaviour.
"""
from __future__ import annotations

import numpy as np

from .weights import WEIGHT_CAP


def estimate(history, threshold=3.0, band=1.0, big_parties=None):
    """history: λίστα από {'party': str, 'pre': float (μ.ό. τελευταίων δημοσκοπήσεων %), 'result': float (%), 'bloc_leader': bool}.
    Επιστρέφει near_threshold_factor (γεωμετρικός μέσος result/pre για κόμματα κοντά στο όριο) και big_party_bonus.
    Αν δεν υπάρχουν αρκετά ζεύγη (< 3), επιστρέφει 1.0 (καμία διόρθωση) — δεν μαντεύουμε."""
    near = [h['result'] / h['pre'] for h in history if h['pre'] > 0 and threshold - band <= h['pre'] <= threshold + band]
    leaders = [h['result'] / h['pre'] for h in history if h['pre'] > 0 and h.get('bloc_leader')]
    clamp = lambda x: float(min(max(x, 1 / WEIGHT_CAP), WEIGHT_CAP))
    nt = clamp(np.exp(np.mean(np.log(near)))) if len(near) >= 3 else 1.0
    bl = clamp(np.exp(np.mean(np.log(leaders)))) if len(leaders) >= 3 else 1.0
    return dict(near_threshold_factor=nt, bloc_leader_factor=bl, n_near=len(near), n_leaders=len(leaders))
