"""Προ-υπολογισμός των μοντέλων για το live TS engine.

Για κάθε μεταβλητή × παράθυρο ετών: εκπαιδεύει το ΙΔΙΟ logistic regression
με το engine_api.py και σώζει bias+βάρη+delta+εθνικό anchor σε JSON.
Το TypeScript κάνει μετά μόνο sigmoid(w·x + bias + delta) — ίδια νούμερα.
"""
import json
import os
import warnings

warnings.filterwarnings("ignore")
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

import engine_api as E

WINDOWS = [(2015, 2025), (2020, 2025)]
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "model_params.json")

df = pd.read_csv(os.path.join(E.DATA, "greeks_coded.csv"), low_memory=False)
out = {"windows": {}}

for (y0, y1) in WINDOWS:
    key = f"{y0}-{y1}"
    out["windows"][key] = {}
    for var, (thr, label) in E.VARS.items():
        nat = df[(df.year >= y0) & (df.year <= y1)][var].dropna()
        tr = df[df[var].notna() & ((df.year < y0) | (df.year > y1))]
        if len(tr) < 1000 or len(nat) < 100:
            continue
        anc = float((nat >= thr).mean())
        yv = (tr[var] >= thr).astype(int)
        X = pd.get_dummies(tr[E.DEMO].astype(str))
        clf = LogisticRegression(max_iter=2000).fit(X, yv)

        pop = df[(df.year >= y0) & (df.year <= y1)][E.DEMO]
        Xpop = pd.get_dummies(pop.astype(str)).reindex(columns=X.columns, fill_value=0)
        z = Xpop.values @ clf.coef_[0] + clf.intercept_[0]
        # find_delta πάνω στο z (logit(p)=z)
        lo, hi = -8.0, 8.0
        for _ in range(60):
            m = (lo + hi) / 2
            if (1 / (1 + np.exp(-(z + m)))).mean() < anc:
                lo = m
            else:
                hi = m
        delta = (lo + hi) / 2

        out["windows"][key][var] = {
            "anchor": round(anc * 100, 1),
            "bias": float(clf.intercept_[0]),
            "delta": float(delta),
            "weights": {c: float(w) for c, w in zip(X.columns, clf.coef_[0])},
        }
        print(f"{key} {var}: anchor={anc*100:.1f} feats={len(X.columns)}")

json.dump(out, open(OUT, "w"), ensure_ascii=False)
print("wrote", OUT, os.path.getsize(OUT), "bytes")
