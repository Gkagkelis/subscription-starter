"""Hyperadar ask: ελεύθερη ερώτηση → αντιστοίχιση σε μεταβλητή → μέτρηση.

Χρήση: python3 ask.py '{"question":"...","age":[2,3],"sex":[1],"years":[2020,2025]}'
Έξοδος JSON: { match: exact|close|none, var, relevance, candidates, result: <engine JSON> }

Κανόνες: το LLM ΔΕΝ διαλέγει ποτέ μεταβλητή που δεν υπάρχει — η αντιστοίχιση
γίνεται εδώ, ντετερμινιστικά, πάνω στις 12 διαθέσιμες μεταβλητές.
match == "none" → ΔΕΝ τρέχει τίποτα· επιστρέφονται οι κοντινότερες εναλλακτικές.
"""
import json
import sys
import unicodedata

import engine_api

# Λέξεις-κλειδιά ανά μεταβλητή (πεζά, χωρίς τόνους)
KEYWORDS = {
    "eu_image": ["ευρωπαικη ενωση", "εε", "εικονα της εε", "ευρωπη", "φιλοευρωπα"],
    "trust_eu": ["εμπιστοσυνη στην εε", "εμπιστευονται την ευρωπαικη"],
    "trust_gov": ["κυβερνηση", "εμπιστοσυνη στην κυβερνηση", "κρατος"],
    "left_right": ["δεξια", "αριστερα", "ιδεολογια", "πολιτικη θεση"],
    "bills": ["λογαριασμους", "δυσκολια πληρωμης", "τα βγαζουν περα", "οικονομικη δυσκολια", "ακριβεια στο νοικοκυριο"],
    "dem_sat_gr": ["δημοκρατια", "ικανοποιηση απο τη δημοκρατια"],
    "voice_gr": ["η φωνη μου μετραει", "επιρροη στα κοινα"],
    "eu_future": ["μελλον της εε", "αισιοδοξια για την ευρωπη"],
    "economy": ["οικονομια", "κατασταση της οικονομιας", "οικονομικη κατασταση"],
    "currency": ["ευρω", "νομισμα", "δραχμη"],
    "eu_climate": ["κλιμα", "κλιματικη αλλαγη", "περιβαλλον"],
    "me_immig": ["μεταναστευση", "μεταναστες", "προσφυγικο"],
}

LABELS = {k: v[1] for k, v in engine_api.VARS.items()}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def match_question(question: str):
    qn = _norm(question or "")
    scores = {}
    for var, kws in KEYWORDS.items():
        best = 0.0
        for kw in kws:
            if kw in qn:
                best = max(best, 1.0 if len(kw) > 6 else 0.8)
            else:
                words = [w for w in kw.split() if len(w) > 3]
                if words and all(w[:6] in qn for w in words):
                    best = max(best, 0.6)
        if best:
            scores[var] = best
    ranked = sorted(scores.items(), key=lambda x: -x[1])
    if not ranked:
        return {"match": "none", "var": None, "relevance": 0, "candidates": [
            {"var": v, "label": LABELS[v]} for v in list(KEYWORDS)[:3]]}
    var, sc = ranked[0]
    kind = "exact" if sc >= 0.8 else "close"
    return {"match": kind, "var": var, "relevance": round(sc * 100),
            "candidates": [{"var": v, "label": LABELS[v]} for v, _ in ranked[:3]]}


def main():
    q = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
    m = match_question(q.get("question", "")) if "var" not in q else {
        "match": "exact", "var": q["var"], "relevance": 100, "candidates": []}
    out = dict(m)
    if m["match"] == "none":
        out["result"] = None
        out["message"] = "Αυτό δεν υπάρχει στα δεδομένα μας. Κοντινές μεταβλητές που ΥΠΑΡΧΟΥΝ προτείνονται στο candidates."
    else:
        query = {k: v for k, v in q.items() if k in ("age", "sex", "edu", "urban", "years")}
        query["var"] = m["var"]
        out["result"] = engine_api.ask(query)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
