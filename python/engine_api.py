"""GSRL engine wrapper: ίδια λογική με το engine.py, αλλά επιστρέφει JSON.

Χρήση: python3 engine_api.py '{"var":"eu_image","age":[2,3],"years":[2020,2025]}'
Έξοδος: {"status","type":"measured"|"modeled","value","n","national",...}
Κανόνες brief: ποτέ modeled ως measured· n<200 → small_sample· άγνωστη μεταβλητή → unknown_var.
"""
import json
import os
import sys
import warnings

warnings.filterwarnings("ignore")
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

DATA = os.environ.get("HYPERADAR_DATA", os.path.join(os.path.dirname(__file__), "..", "data"))
DEMO = ["age", "sex", "education", "urban", "occupation", "household"]
VARS = {
    "eu_image": (4, "θετική εικόνα ΕΕ"), "trust_eu": (2, "εμπιστοσύνη ΕΕ"),
    "trust_gov": (2, "εμπιστοσύνη κυβέρνησης"), "left_right": (3, "δεξιά"),
    "bills": (3, "δυσκολία πληρωμών"), "dem_sat_gr": (3, "ικανοποίηση δημοκρατίας"),
    "voice_gr": (3, "η φωνή μου μετράει"), "eu_future": (3, "αισιοδοξία ΕΕ"),
    "economy": (3, "καλή οικονομία"), "currency": (1, "υπέρ ευρώ"),
    "eu_climate": (1, "κλίμα σημαντικό"), "me_immig": (1, "μετανάστευση"),
}

_df = None


def _load():
    global _df
    if _df is None:
        _df = pd.read_csv(os.path.join(DATA, "greeks_coded.csv"), low_memory=False)
    return _df


def _logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def _sig(z):
    return 1 / (1 + np.exp(-z))


def _find_delta(p, t):
    lg = _logit(p)
    lo, hi = -8.0, 8.0
    for _ in range(60):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if _sig(lg + m).mean() < t else (lo, m)
    return (lo + hi) / 2


def ask(q: dict) -> dict:
    var = q.get("var")
    if var not in VARS:
        return {"status": "unknown_var", "var": var, "known_vars": list(VARS)}
    thr, label = VARS[var]
    df = _load()

    y0, y1 = q.get("years", [2000, 2025])
    m = (df.year >= y0) & (df.year <= y1)
    for key, col in (("age", "age"), ("edu", "education"), ("urban", "urban"), ("sex", "sex")):
        vals = q.get(key)
        if vals:
            m &= df[col].isin([float(v) for v in vals])
    sub = df[m]

    obs = sub[var].dropna()
    nat = df[(df.year >= y0) & (df.year <= y1)][var].dropna()
    base = {
        "status": "ok", "var": var, "label": label,
        "audience_n": int(len(sub)), "years": [y0, y1],
        "disclaimer": "Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών",
    }

    if len(obs) >= 100:
        out = {**base, "type": "measured", "value": round(float((obs >= thr).mean() * 100), 1),
               "n": int(len(obs)), "national": round(float((nat >= thr).mean() * 100), 1) if len(nat) else None}
        if len(obs) < 200:
            out["warning"] = "small_sample"
        return out

    tr = df[df[var].notna() & ((df.year < y0) | (df.year > y1))]
    if len(tr) >= 1000 and len(nat) >= 100:
        anc = (nat >= thr).mean()
        yv = (tr[var] >= thr).astype(int)
        X = pd.get_dummies(tr[DEMO].astype(str))
        clf = LogisticRegression(max_iter=2000).fit(X, yv)
        pop = df[(df.year >= y0) & (df.year <= y1)][DEMO]
        Xpop = pd.get_dummies(pop.astype(str)).reindex(columns=X.columns, fill_value=0)
        d = _find_delta(clf.predict_proba(Xpop)[:, 1], anc)
        Xa = pd.get_dummies(sub[DEMO].astype(str)).reindex(columns=X.columns, fill_value=0)
        p = _sig(_logit(clf.predict_proba(Xa)[:, 1]) + d)
        return {**base, "type": "modeled", "value": round(float(p.mean() * 100), 1),
                "error_margin": 2.5,
                "range": [round(float(np.percentile(p, 10) * 100)), round(float(np.percentile(p, 90) * 100))],
                "national": round(float(anc * 100), 1),
                "delta_national": round(float((p.mean() - anc) * 100), 1)}

    return {**base, "status": "insufficient_data"}


if __name__ == "__main__":
    q = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
    print(json.dumps(ask(q), ensure_ascii=False))
