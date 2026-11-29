"""Πίνακες μετακινήσεων ψηφοφόρων από αποτελέσματα ανά εκλογικό τμήμα (οικολογική συμπερασματολογία R×C).

Μοντέλο: για κάθε τμήμα u, μερίδιο επιλογής j στη 2η εκλογή ≈ Σ_i (μερίδιο i στην 1η) × T[i, j],
με T ≥ 0 και κάθε γραμμή να αθροίζει σε 1 (όσοι ψήφισαν i πήγαν κάπου, και η «αποχή» είναι επιλογή).
Λύση: σταθμισμένα ελάχιστα τετράγωνα με περιορισμούς, με προβαλλόμενη κλίση στο simplex ανά γραμμή.
Είναι η λογική των μεθόδων γραμμικού/τετραγωνικού προγραμματισμού (π.χ. Pavía & Romero, lphom· βλ. FLOOR2.md).
Περιφερειακοί πίνακες: συρρίκνωση προς τον εθνικό (λ) ώστε οι μικρές περιφέρειες να μη δίνουν ακραίες τιμές.
Αβεβαιότητα: bootstrap τμημάτων.
Μόνο numpy.
"""
from __future__ import annotations

import numpy as np


def _project_rows_simplex(M):
    """Προβολή κάθε γραμμής στο simplex {x ≥ 0, Σx = 1} (Duchi et al. 2008)."""
    n, k = M.shape
    U = -np.sort(-M, axis=1)
    css = np.cumsum(U, axis=1) - 1
    idx = np.arange(1, k + 1)
    cond = U - css / idx > 0
    rho = cond.sum(axis=1)
    theta = css[np.arange(n), rho - 1] / rho
    return np.maximum(M - theta[:, None], 0)


def shares(counts):
    c = np.asarray(counts, float)
    s = c.sum(axis=1, keepdims=True)
    return np.divide(c, s, out=np.zeros_like(c), where=s > 0)


def estimate(X, Y, w=None, prior=None, lam=0.0, iters=3000, lr=None, tol=1e-10, init=None):
    """X: (units × origin) μερίδια, Y: (units × destination) μερίδια, w: βάρη τμημάτων (π.χ. εγγεγραμμένοι).
    prior/lam: όρος συρρίκνωσης lam·||T − prior||² (για περιφερειακούς πίνακες).
    Επιστρέφει T (origin × destination), κάθε γραμμή άθροισμα 1."""
    X, Y = np.asarray(X, float), np.asarray(Y, float)
    n, I = X.shape
    J = Y.shape[1]
    w = np.ones(n) if w is None else np.asarray(w, float)
    w = w / w.sum()
    Xw = X * w[:, None]
    A = X.T @ Xw            # I×I
    B = Xw.T @ Y            # I×J
    if lr is None:
        lr = 1.0 / (np.linalg.eigvalsh(A).max() + lam + 1e-12)
    T = np.full((I, J), 1.0 / J) if init is None else init.copy()
    P = prior if prior is not None else np.zeros((I, J))
    for _ in range(iters):
        G = A @ T - B + lam * (T - P)
        Tn = _project_rows_simplex(T - lr * G)
        if np.abs(Tn - T).max() < tol:
            T = Tn
            break
        T = Tn
    return T


def fit(Xc, Yc, origin, dest, w=None, groups=None, lam=0.02, n_boot=0, seed=1):
    """Πλήρης εκτίμηση από ΑΠΟΛΥΤΟΥΣ αριθμούς ανά τμήμα (π.χ. ψήφοι + αποχή ως στήλη).

    Xc, Yc: (units × categories) — ίδια τμήματα και στις δύο εκλογές.
    groups: προαιρετικά (units,) ετικέτα περιφέρειας → περιφερειακοί πίνακες με συρρίκνωση στον εθνικό.
    Επιστρέφει dict με national (origin→dest), regional, bootstrap (p5, p95), fit diagnostics.
    """
    X, Y = shares(Xc), shares(Yc)
    w = np.asarray(Xc, float).sum(axis=1) if w is None else np.asarray(w, float)
    T = estimate(X, Y, w)
    pred = X @ T
    resid = Y - pred
    out = dict(origin=list(origin), dest=list(dest), national=T,
               fit=dict(rmse=float(np.sqrt(np.average((resid ** 2).sum(axis=1), weights=w))), units=int(len(w))))
    if groups is not None:
        groups = np.asarray(groups)
        reg = {}
        for g in np.unique(groups):
            m = groups == g
            if m.sum() < 20:
                reg[str(g)] = T.copy()
                continue
            reg[str(g)] = estimate(X[m], Y[m], w[m], prior=T, lam=lam, init=T)
        out['regional'] = reg
    if n_boot:
        rng = np.random.default_rng(seed)
        draws = []
        for _ in range(n_boot):
            idx = rng.integers(0, len(w), len(w))
            draws.append(estimate(X[idx], Y[idx], w[idx], init=T, iters=800))
        D = np.stack(draws)
        out['p5'], out['p95'] = np.percentile(D, 5, axis=0), np.percentile(D, 95, axis=0)
    return out


def table(res, which='national', digits=3):
    T = res[which] if which == 'national' else res['regional'][which]
    return {o: {d: round(float(T[i, j]), digits) for j, d in enumerate(res['dest'])} for i, o in enumerate(res['origin'])}
