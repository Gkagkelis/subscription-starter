# Hyperadar engine (python)

- `ask.py`    — ελεύθερη ερώτηση → αντιστοίχιση σε μεταβλητή (exact/close/none) → μέτρηση. ΠΟΤΕ δεν τρέχει μεταβλητή που δεν υπάρχει.
- `engine_api.py` — η μηχανή σε JSON (measured/modeled, national, εύρος). Κανόνας: ο κώδικας μετράει, το AI μόνο μιλάει.
- `market.py` — στατιστικά κατηγοριών αγοράς + θέση τιμής σε εκατοστημόριο.

Δεδομένα στο `../data/` (greeks_coded.csv, products_list.csv.gz).

Απαιτήσεις: python3 + `pip install pandas scikit-learn`.

ΠΡΟΣΟΧΗ deploy: το Vercel ΔΕΝ τρέχει python. Οι routes `/api/hyperadar/*`
καλούν python3 με subprocess, άρα θέλουν host με Node+Python μαζί
(Railway, Render, Fly, VPS) ή μεταφορά του engine σε ξεχωριστό service.

Τεστ αναφοράς (πρέπει να βγάζουν αυτά):
  python3 engine_api.py '{"var":"eu_image","age":[2,3],"years":[2020,2025]}'   → value 34.4 measured
  python3 engine_api.py '{"var":"currency","age":[1],"edu":[1],"years":[2020,2025]}' → value 70.5 modeled, national 79.6

ΕΝΗΜΕΡΩΣΗ (live): η μηχανή τρέχει πλέον ΚΑΙ σε TypeScript (lib/hyperadar/engine.ts)
ώστε να δουλεύει στο Vercel χωρίς Python. Το ΜΟΝΤΕΛΟ χρησιμοποιεί προ-εκπαιδευμένα
βάρη από το precompute_model.py (data/model_params.json) — επαληθευμένο ότι βγάζει
πανομοιότυπα νούμερα με το Python (34.4 measured / 70.5 modeled). Μετά από αλλαγή
στα δεδομένα, ξανατρέξε: python3 python/precompute_model.py
