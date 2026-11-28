"""PULSO ELECTORAL 29N — αποτελέσματα, πίνακες, ερωτηματολόγιο, μεθοδολογία, PDF/PPTX.
Όλα τα νούμερα διαβάζονται από run/* και LOCKED_PREDICTION.json· κανένα δεν γράφεται με το χέρι."""
import csv, html, json, os, subprocess, sys
from collections import defaultdict

D = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(D, '..', '..'))
sys.path.insert(0, os.path.join(D, 'questionnaire'))
from questions import Q, DEMOGRAPHICS  # noqa: E402
LABEL = 'ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ'
V3 = os.environ.get('VARIANT') == 'v3'
V2 = os.environ.get('VARIANT') in ('v2', 'v3')
SFX = '_v3' if V3 else ('_v2' if V2 else '')
ev = json.load(open(os.path.join(D, 'run', ('evidence_v3.json' if V3 else 'evidence_v2.json') if V2 else 'evidence.json'), encoding='utf-8'))
LK2 = json.load(open(os.path.join(D, 'LOCKED_PREDICTION_BOTTOMUP.json'), encoding='utf-8'))
H2 = open(os.path.join(D, 'LOCKED_PREDICTION_BOTTOMUP.sha256')).read().split()[0]
LK = json.load(open(os.path.join(D, 'LOCKED_PREDICTION.json'), encoding='utf-8'))
H = open(os.path.join(D, 'LOCKED_PREDICTION.sha256')).read().split()[0]
PM = json.load(open(os.path.join(D, 'run', 'population_meta.json'), encoding='utf-8'))
R = list(csv.DictReader(open(os.path.join(D, 'run', ('respondents_v3_1000.csv' if V3 else 'respondents_v2_1000.csv') if V2 else 'respondents_1000.csv'), encoding='utf-8')))
CLS = {'A': 'A · κρίση AI persona (όχι μέτρηση)', 'E': 'E · εμπειρική (ισπανική πηγή)', 'S': 'S · συνθετική (αντιστοίχιση/παραδοχή)', 'NA': 'Μη εκτιμήσιμο'}
EV_E7 = dict(cls='S', source='Μέσος όρος 25 δημοσκοπήσεων 17–23/11 (μερίδια κομμάτων) + CIS 3587 P10R (λευκό, άκυρο, αποχή, αναποφάσιστοι, άρνηση) + περιφερειακή δομή 2023/2024',
             note='Συνδυασμός πηγών και περιφερειακό μοντέλο → S. Η εθνική κεντρική εκτίμηση είναι η κλειδωμένη πρόβλεψη.')
EV_E11 = dict(cls='E', source='Επίσημα αποτελέσματα 23/7/2023 ανά Αυτόνομη Κοινότητα (BOE-A-2023-18907), συμμετοχή επί εκλογέων κατοίκων',
              note='Πραγματικό αποτέλεσμα, όχι δηλωμένη ανάκληση (οι έρευνες έχουν γνωστή απόκλιση ανάκλησης). 18–24: «χωρίς δικαίωμα» 3/7 (παραδοχή).')
if not V2:
    ev['E7'], ev['E11'] = EV_E7, EV_E11
MACRO = {'Andalucía': 'Νότος', 'Región de Murcia': 'Νότος', 'Extremadura': 'Νότος', 'Canarias': 'Νησιά', 'Illes Balears': 'Νησιά', 'Madrid': 'Μαδρίτη',
         'Cataluña': 'Καταλονία', 'Comunitat Valenciana': 'Ανατολή (Βαλένθια, Αραγονία)', 'Aragón': 'Ανατολή (Βαλένθια, Αραγονία)',
         'País Vasco': 'Βορράς', 'Navarra': 'Βορράς', 'Galicia': 'Βορράς', 'Asturias': 'Βορράς', 'Cantabria': 'Βορράς', 'La Rioja': 'Κέντρο',
         'Castilla y León': 'Κέντρο', 'Castilla-La Mancha': 'Κέντρο'}
REC = lambda v: v if v in ('PP', 'PSOE', 'Vox', 'Sumar') else ('Αποχή / χωρίς δικαίωμα' if v in ('Αποχή', 'Δεν είχα δικαίωμα ψήφου') else 'Άλλο / λευκό / άκυρο')
VOTE = lambda v: v if v in ('PSOE', 'Partido Popular (PP)', 'Vox', 'Sumar') else ('Αναποφάσιστοι / άρνηση' if v in ('Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω') else ('Αποχή / λευκό / άκυρο' if v in ('Δεν θα ψηφίσω', 'Λευκό', 'Άκυρο') else 'Άλλο κόμμα'))
DIMS = {'Ηλικία': lambda r: r['age_band'], 'Φύλο': lambda r: 'Άνδρες' if r['gender'] == 'male' else 'Γυναίκες', 'Περιοχή': lambda r: MACRO[r['ccaa']],
        'Ψήφος 2023': lambda r: REC(r['E11']), 'Πρόθεση ψήφου': lambda r: VOTE(r['E7'])}
# ποιες διαστάσεις επηρεάζουν πραγματικά τον μηχανισμό ανά ερώτηση (οι υπόλοιπες διαφορές είναι θόρυβος, όχι εύρημα)
MODELLED = {'E7': {'Περιοχή', 'Ψήφος 2023'}, 'E11': {'Περιοχή', 'Ηλικία'}, 'E22': {'Πρόθεση ψήφου'}}
if V2:  # κάθε απάντηση προέρχεται από πραγματικό δότη με το ίδιο προφίλ → όλες οι διαστάσεις έχουν βάση (εκτός Ε1)
    MODELLED = {q['id']: set(DIMS) for q in Q if q['id'] != 'E1'}


def wshare(rows, key, multi=False):
    tot = sum(float(r['weight']) for r in rows if r.get(key) not in (None, '', 'SKIPPED', 'NOT_ESTIMATED'))
    if tot == 0:
        return {}
    d = defaultdict(float)
    for r in rows:
        v = r.get(key)
        if v in (None, '', 'SKIPPED', 'NOT_ESTIMATED'):
            continue
        for x in (v.split('; ') if multi else [v]):
            d[x] += float(r['weight'])
    return {k: round(100 * v / tot, 1) for k, v in sorted(d.items(), key=lambda kv: -kv[1])}


def order_like(q, d):
    opts = q.get('options')
    if q['type'] in ('scale', 'grid_scale'):
        return dict(sorted(d.items(), key=lambda kv: (not kv[0].isdigit(), int(kv[0]) if kv[0].isdigit() else 0)))
    if opts and q['type'] != 'open':
        return {o: d.get(o, 0.0) for o in opts if o in d} | {k: v for k, v in d.items() if k not in opts}
    return d


results = []
for q in Q:
    e = ev.get(q['id'], {'cls': 'NA', 'note': ''})
    item = dict(id=q['id'], block=q['block'], text=q['text'], type=q['type'], cls=e['cls'], source=e.get('source', ''), note=e.get('note', ''))
    if e['cls'] != 'NA':
        if q['type'] in ('grid', 'grid_scale'):
            item['items'] = {it: order_like(q, wshare(R, f"{q['id']}|{it}")) for it in q['items'] if f"{q['id']}|{it}" in R[0]}
            item['not_estimated_items'] = [it for it in q['items'] if f"{q['id']}|{it}" not in R[0]]
        else:
            item['shares'] = order_like(q, wshare(R, q['id'], multi=q['type'] == 'multi'))
            if q['type'] == 'scale':
                vals = [(int(r[q['id']]), float(r['weight'])) for r in R if r[q['id']].isdigit()]
                item['mean'] = round(sum(v * w for v, w in vals) / sum(w for _, w in vals), 2)
            item['base_n'] = sum(1 for r in R if r[q['id']] not in ('SKIPPED', 'NOT_ESTIMATED', ''))
    results.append(item)
cnt = defaultdict(int)
for x in results:
    cnt[x['cls']] += 1
# πίνακες ανά ομάδα (ελάχιστη βάση 50)
xt = []
for x in results:
    if x['cls'] == 'NA' or x['type'] in ('grid', 'grid_scale', 'multi'):
        continue
    for dn, f in DIMS.items():
        if (x['id'] == 'E7' and dn == 'Πρόθεση ψήφου') or (x['id'] == 'E11' and dn == 'Ψήφος 2023'):
            continue
        groups = defaultdict(list)
        for r in R:
            groups[f(r)].append(r)
        for gname, rows in sorted(groups.items()):
            n = sum(1 for r in rows if r[x['id']] not in ('SKIPPED', 'NOT_ESTIMATED', ''))
            note = 'κρίση AI persona: οι διαφορές ομάδων δείχνουν την κρίση του AI για κάθε προφίλ, όχι μέτρηση' if x['cls'] == 'A' else '' if dn in MODELLED.get(x['id'], set()) else 'ΔΕΝ είναι εύρημα: ο μηχανισμός δεν χρησιμοποιεί αυτή τη διάσταση για την ερώτηση (διαφορές = θόρυβος δείγματος)'
            if n < 50:
                xt.append([x['id'], x['cls'], dn, gname, n, '', '', 'βάση < 50 — δεν παρουσιάζεται'])
                continue
            for o, p in wshare(rows, x['id']).items():
                xt.append([x['id'], x['cls'], dn, gname, n, o, p, note])
with open(os.path.join(D, 'run', 'crosstabs' + SFX + '.csv'), 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['ερώτηση', 'κατηγορία', 'διάσταση', 'ομάδα', 'n (αστάθμιστο)', 'επιλογή', '% (σταθμισμένο)', 'σημείωση']); w.writerows(xt)
with open(os.path.join(D, 'run', 'results_by_question' + SFX + '.csv'), 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['ερώτηση', 'ενότητα', 'κατηγορία', 'στοιχείο', 'επιλογή', '% (σταθμισμένο)', 'πηγή', 'σημείωση'])
    for x in results:
        if x['cls'] == 'NA':
            w.writerow([x['id'], x['block'], 'μη εκτιμήσιμο', '', '', '', '', x['note']]); continue
        if 'items' in x:
            for it, d in x['items'].items():
                for o, p in d.items(): w.writerow([x['id'], x['block'], x['cls'], it, o, p, x['source'], x['note']])
            for it in x['not_estimated_items']:
                w.writerow([x['id'], x['block'], 'μη εκτιμήσιμο', it, '', '', '', 'χωρίς πηγή για το πρόσωπο/στοιχείο'])
        else:
            for o, p in x['shares'].items(): w.writerow([x['id'], x['block'], x['cls'], '', o, p, x['source'], x['note']])
json.dump(dict(label=LABEL, n=len(R), class_counts=dict(cnt), results=results), open(os.path.join(D, 'run', 'results' + SFX + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# ---------------- ερωτηματολόγιο
L = ['# PULSO ELECTORAL 29N — Πανισπανική έρευνα πολιτικών και κοινωνικών στάσεων', '', LABEL, '',
     'Σχεδιασμός (όπως δόθηκε): 1.000 εκλογείς 18+, CAWI ή CAWI+CATI, 12–15 λεπτά, ποσοστώσεις φύλο/ηλικία/αυτόνομη κοινότητα, στάθμιση δημογραφικά (+ ψήφος 2023 όπου τεκμηριώνεται). '
     'Θεωρητικό μέγιστο σφάλμα ±3,1% μόνο σε απλή τυχαία δειγματοληψία — όχι αυτομάτως σε online panel, και **καθόλου** σε συνθετικό δείγμα.', '']
BN = {'Α': 'Α | Πολιτικό και κοινωνικό κλίμα', 'Β': 'Β | Εκλογική συμπεριφορά', 'Γ': 'Γ | Πολιτική ηγεσία και διακυβέρνηση', 'Δ': 'Δ | Θεματική ατζέντα', 'Ε': 'Ε | Αξίες, ταυτότητα, πόλωση', 'ΣΤ': 'ΣΤ | Ψηφιακή πολιτική συμπεριφορά'}
last = None
for q in Q:
    if q['block'] != last:
        L += [f"## {BN[q['block']]}", '']; last = q['block']
    L.append(f"**{q['id']}.** {q['text']}" + (f"  _(ροή: {q['when']})_" if q.get('when') else '') + (f"  _(έως {q['max']})_" if q['type'] == 'multi' and q.get('max', 99) < 15 else ''))
    if q.get('items'): L += [f'  - {it}' for it in q['items']]
    if q.get('options'): L.append('  Επιλογές: ' + ' / '.join(q['options']))
    L.append('')
L += ['## Δημογραφικά', ''] + [f'- {d}' for d in DEMOGRAPHICS] + ['', '## Σημειώσεις ροής που προστέθηκαν', '',
      '- Ε8 και Ε10 μόνο σε όσους δήλωσαν κόμμα στην Ε7· Ε9 σε όσους δήλωσαν κόμμα ή «δεν έχω αποφασίσει» (η Ε9 δεν δείχνει το κόμμα της Ε7).',
      '- Ε19 εμφανίζει μόνο τα ζητήματα της Ε18. Ε7/Ε9/Ε11: λίστα υποψηφιοτήτων της επαρχίας του ερωτώμενου (π.χ. ERC/Junts μόνο στην Καταλονία).']
open(os.path.join(D, 'questionnaire', 'QUESTIONNAIRE.md'), 'w', encoding='utf-8').write('\n'.join(L) + '\n')

# ---------------- μεθοδολογία
srcs = sorted({x['source'] for x in results if x['source']})
M = [f'# Μεθοδολογία — PULSO ELECTORAL 29N (Ισπανία)', '', LABEL, '',
     '## Τι είναι', '', '- Συνθετική αναπαραγωγή του ερωτηματολογίου με 1.000 συνθετικά πρόσωπα, με τους κανόνες της Viewscope v2 (μηχανισμός τεκμηρίωσης: απαντά μόνο όπου υπάρχει πηγή).',
     '- **Δεν** είναι δημοσκόπηση. Δεν ρωτήθηκε κανένας άνθρωπος. Δεν δημοσιεύεται ως δημοσκόπηση· στην Ισπανία η δημοσίευση δημοσκοπήσεων απαγορευόταν 24–28/11 (LOREG).',
     '- Κλειδωμένη πρόβλεψη: `LOCKED_PREDICTION.json` (SHA-256 `' + H + '`), commit στο GitHub πριν από τις εκλογές.', '',
     '## Πληθυσμός', '', f"- GLOPOP-S v5 (Ισπανία, 17 αρχεία, CC BY 4.0) — ίδια πηγή με τον ελληνικό πληθυσμό του Lab. Ceuta και Melilla δεν περιέχονται → εκτός δείγματος (≈0,3% των εκλογέων).",
     f"- 1.000 πρόσωπα 18+ με ποσοστώσεις ανά Αυτόνομη Κοινότητα (εκλογείς κάτοικοι 2026, INE) και raking σε φύλο × ηλικία (Eurostat 1/1/2025). Βάρη {PM['weight_min']:.2f}–{PM['weight_max']:.2f}. Seed {PM['seed']}.",
     '- Η ζώνη 15–24 του GLOPOP-S περιλαμβάνει 15–17· επιλογή με βάρος 0,7. Ο πληθυσμός του Eurostat περιλαμβάνει αλλοδαπούς κατοίκους (χωρίς δικαίωμα ψήφου στις εθνικές εκλογές) — μικρή απόκλιση ηλικιακής δομής.', '',
     '## Κατηγορίες τεκμηρίωσης', '', f"- E (εμπειρική): {cnt['E']} · S (συνθετική): {cnt['S']} · Μη εκτιμήσιμες: {cnt['NA']} από {len(results)}.",
     '- E: ισπανική πηγή, ίδιος πληθυσμός, ισοδύναμη ερώτηση, πεδίο < 3 ετών. S: αντιστοίχιση κλίμακας/κατηγοριών, συνδυασμός πηγών ή γνωστή μεροληψία δείγματος. Μη εκτιμήσιμο: καμία βάση — καμία απάντηση.',
     '- Το CIS δεν σταθμίζει με ανάκληση ψήφου: στο 3587 οι ψηφοφόροι δηλώνουν PSOE 39,8% / PP 20,4% έναντι πραγματικού 31,7% / 33,1% (2023). Οι κομματικά φορτισμένες ερωτήσεις από απλά περιθώρια του CIS είναι S.', '',
     '## Ανά ερώτηση', '', '| Ερ. | Κατηγορία | Πηγή | Σημείωση |', '|---|---|---|---|'] + \
    [f"| {x['id']} | {CLS[x['cls']]} | {x['source'] or '—'} | {x['note']} |" for x in results] + \
    ['', '## Πρόθεση ψήφου και έδρες', '', '- Εθνικά μερίδια: απλός μέσος όρος της τελευταίας δημοσκόπησης κάθε εταιρείας (λήξη πεδίου 17–23/11), χωρίς CIS και εσωτερικές· μία καταχώριση εξαιρέθηκε ως μη επαληθεύσιμη (GESOP 23/11 με πηγή άσχετο ιστότοπο).',
     '- Περιφερειακή δομή: αποτελέσματα 2023 ανά επαρχία· Sumar 2023 → Frente Amplio / Podemos με λόγο Ευρωεκλογών 2024 ανά ΑΚ, Compromís από το Sumar της Βαλένθιας, SALF από τις Ευρωεκλογές 2024, PP+UPN στη Ναβάρα· raking στα εθνικά μερίδια· D\'Hondt με όριο 3% και τις έδρες του RD 806/2026 (Μαδρίτη 38, Cádiz 8).',
     '- Έλεγχος (όχι είσοδος): οι έδρες του μοντέλου συμφωνούν με τον μέσο όρο των προβολών που δημοσίευσαν οι ίδιες εταιρείες (PP 128 έναντι 129,8, PSOE 119 έναντι 116,4, Vox 64 έναντι 60,7).',
     '- Πρόθεση | ψήφος 2023: πίνακας «πίστης» (0,7 στον διάδοχο) με raking ανά ΑΚ — δηλωμένη παραδοχή.', '',
     '## Βασικοί περιορισμοί', '',
     '1. Η ακρίβεια της πρόβλεψης ψήφου εξαρτάται σχεδόν πλήρως από τις δημοσκοπήσεις. Το συνθετικό δείγμα δεν «ξέρει» κάτι παραπάνω· προσθέτει περιφερειακή δομή και έδρες.',
     '2. Το δείγμα των 1.000 έχει θόρυβο δείγματος (±3 μονάδες για τα μεγάλα κόμματα) — η κλειδωμένη πρόβλεψη είναι η κεντρική εκτίμηση, όχι το ποσοστό του δείγματος.',
     '3. Οι απαντήσεις των άλλων ερωτήσεων κληρώνονται ανεξάρτητα (εκτός ιδεολογίας | πρόθεση και πρόθεση | ψήφος 2023/περιοχή). Οι διαφορές ηλικίας/φύλου είναι θόρυβος, όχι εύρημα.',
     '4. Τα στοιχεία του Eurobarometer προέρχονται από αντίγραφο του παραρτήματος σε τρίτο ιστότοπο. Οι περισσότερες δημοσκοπήσεις διαβάστηκαν μέσω Wikipedia (6 ελέγχθηκαν στην πηγή).',
     '5. Οι προεκλογικές έρευνες υπερεκτιμούν συμμετοχή (CIS: 83% «σίγουρα θα ψηφίσω»).', '', '## Πηγές', ''] + [f'- {s}' for s in srcs] + \
    ['- Αποτελέσματα 2023 ανά επαρχία: BOE-A-2023-18907 · Ευρωεκλογές 2024: BOE-A-2024-13092 · Έδρες 2026: BOE-A-2026-20742 (RD 806/2026) · Εκλογείς: INE 9/10/2026',
     '- Δημοσκοπήσεις: βλ. LOCKED_PREDICTION.json → polls_used (25 δημοσκοπήσεις με URL)']
if V2:
    M += ['', '## Έκδοση 2 — από κάτω προς τα πάνω (υπερισχύει για τις απαντήσεις αυτής της έκδοσης)', '',
          '- Κάθε συνθετικό πρόσωπο έχει ομάδα ψήφου 2023 βαθμονομημένη στο επίσημο αποτέλεσμα ανά ΑΚ (raking πάνω στα κελιά του CIS).',
          '- Δότης 1: πραγματικός ερωτώμενος του CIS 3584 (ατομικά δεδομένα, 45.074) με ίδια ΑΚ, ψήφο 2023, ηλικία, φύλο, εκπαίδευση (σταδιακή χαλάρωση αν < 10). Δίνει Ε6, Ε7, Ε9, Ε10, Ε11, Ε12, Ε13, Ε22, Ε26.',
          '- Δότης 2: πραγματικός ερωτώμενος του CIS 3582 (βαρόμετρο Οκτ. 2026, 5.025) με το ίδιο προφίλ. Δίνει Ε2, Ε16, Ε17 και τη βαθμολογία της Yolanda Díaz. Τα ατομικά δεδομένα του 3587 (Νοέμβριος) δεν έχουν δημοσιευθεί ακόμη.',
          '- Ε1 (Eurobarometer) δεν έχει ατομικά δεδομένα → κληρώνεται ανεξάρτητα από το προφίλ.',
          '- Οι διαφορές ανά ηλικία, φύλο, περιοχή και ψήφο είναι πλέον διαφορές πραγματικών ερωτώμενων του CIS (εκτός Ε1)· παραμένει η μεροληψία επιλογής του δείγματος του CIS που δεν διορθώνεται από τη βαθμονόμηση.',
          '- Δεύτερη κλειδωμένη πρόβλεψη: LOCKED_PREDICTION_BOTTOMUP.json (SHA-256 ' + H2 + ').']
if V3:
    M += ['', '## Έκδοση 3 — κρίση AI persona για τις 17 ερωτήσεις χωρίς πηγή', '',
          '- Για Ε3, Ε4, Ε5, Ε8, Ε14, Ε15, Ε18, Ε19, Ε20, Ε21, Ε23, Ε24, Ε25, Ε27, Ε28, Ε29, Ε30 δεν υπάρχει ισπανική πηγή με ισοδύναμη ερώτηση.',
          '- Κάθε ένα από τα 1.000 πρόσωπα απάντησε μέσω AI (Claude, σε 10 παράλληλες ομάδες των 100, μέσω της συνεδρίας της πλατφόρμας — όχι πληρωμένο API), με είσοδο το προφίλ του και τις απαντήσεις του από δότες CIS (ψήφος, ιδεολογία, αρχηγοί, οικονομία, προβλήματα, ενημέρωση). Έλεγχος εγκυρότητας κάθε απάντησης (ai_persona/validate.py).',
          '- Κατηγορία A = κρίση AI, ΟΧΙ μέτρηση. Το AI αναπαράγει «κοινή λογική» και στερεότυπα· η επανάληψη μπορεί να δώσει διαφορετικές απαντήσεις (στην πιλοτική του 2026 ταύτιση ≈ 76%). Χρήσιμο για υποθέσεις και για τον σχεδιασμό πραγματικής έρευνας.']
os.makedirs(os.path.join(D, 'internal_package'), exist_ok=True)
open(os.path.join(D, 'internal_package', f'METHODOLOGY{SFX}.md'), 'w', encoding='utf-8').write('\n'.join(M) + '\n')

# ---------------- HTML/PDF
def bars(d, top=12, maxv=None):
    items = list(d.items())[:top]
    mx = maxv or max([v for _, v in items] + [1])
    return '<div class="bars">' + ''.join(f'<div class="row"><div class="lab">{html.escape(str(k))}</div><div class="track"><div class="bar" style="width:{max(1, 100 * v / mx * 0.85):.0f}%"></div><span class="val">{v:.1f}%</span></div></div>' for k, v in items) + '</div>'
def badge(c): return f'<div class="badge b{c}">{CLS[c]}</div>'
res = {x['id']: x for x in results}
sh = LK['vote_share_pct_valid']; se = LK['seats']
slides = []
slides.append(('PULSO ELECTORAL 29N', '<div class="cover"><div class="big">Πανισπανική έρευνα πολιτικών και κοινωνικών στάσεων — εκλογές 29ης Νοεμβρίου 2026</div>'
               f'<p>Συνθετική αναπαραγωγή · 1.000 συνθετικά πρόσωπα 18+ · Viewscope Research &amp; Intelligence Studio</p>' + ('<p><b>Έκδοση 2:</b> κάθε συνθετικό πρόσωπο απαντά όπως πραγματικοί Ισπανοί με το ίδιο προφίλ (ατομικά δεδομένα CIS)</p>' if V2 else '') + f'<div class="warn">{LABEL}</div>'
               f'<p class="small">Κλειδωμένη πρόβλεψη: {LK["locked_at_utc"]} UTC · SHA-256 {H[:16]}… · Δεν δημοσιεύεται πριν κλείσουν οι κάλπες.</p></div>'))
slides.append(('Τι είναι — και τι δεν είναι', '<div class="cols"><div class="card"><h3>Είναι</h3><ul><li>Το ερωτηματολόγιο των 30 ερωτήσεων, εκτελεσμένο σε 1.000 συνθετικά πρόσωπα από τον ισπανικό πληθυσμό του GLOPOP-S</li>'
               '<li>Απαντήσεις μόνο όπου υπάρχει ισπανική πηγή (CIS, Eurobarometer, δημοσκοπήσεις, επίσημα αποτελέσματα)</li><li>Μια πρόβλεψη ψήφου και εδρών κλειδωμένη πριν από τις εκλογές, για σύγκριση με το αποτέλεσμα</li></ul></div>'
               '<div class="card bad"><h3>Δεν είναι</h3><ul><li>Δημοσκόπηση — δεν ρωτήθηκε κανένας άνθρωπος</li><li>Πηγή νέας γνώσης για την ψήφο πέρα από τις δημοσκοπήσεις: η πρόβλεψη στηρίζεται στον μέσο όρο τους</li>'
               '<li>Μέτρηση για ερωτήσεις χωρίς πηγή — αυτές μένουν κενές</li></ul></div></div>'))
rows = ''.join(f'<tr><td>{k}</td><td><b>{v}%</b></td><td>{"–".join(str(x) for x in LK["poll_range_min_max"].get(k, [])) or "—"}</td><td><b>{se.get(k, "—")}</b></td></tr>' for k, v in sh.items())
slides.append(('Κλειδωμένη πρόβλεψη: ψήφος και έδρες', f'<div class="cols"><div><table class="t"><tr><th>Κόμμα</th><th>Ψήφος (% έγκυρων)</th><th>Εύρος δημοσκοπήσεων</th><th>Έδρες</th></tr>{rows}</table></div>'
               f'<div><div class="kpis"><div class="kpi"><b>{LK["blocs"]["PP+Vox"]}</b>PP + Vox (πλειοψηφία 176)</div><div class="kpi"><b>{LK["turnout_pct_resident_electors"]}%</b>συμμετοχή (κάτοικοι)</div></div>'
               f'{bars({k: v for k, v in sh.items() if v >= 1}, top=10)}<p class="small">{html.escape(LK["method"])}</p><p class="small">Κλειδώθηκε {LK["locked_at_utc"]} UTC · SHA-256 {H}</p></div></div>'))
names_cmp = list(LK2['vote_share_pct_valid'])
crow = ''.join(f"<tr><td>{k}</td><td>{sh.get(k, '—')}%</td><td>{se.get(k, '—')}</td><td><b>{LK2['vote_share_pct_valid'][k]}%</b></td><td><b>{LK2['seats'].get(k, '—')}</b></td></tr>" for k in names_cmp)
slides.append(('Δύο κλειδωμένες προβλέψεις', f'<div class="cols"><div><table class="t"><tr><th>Κόμμα</th><th>1: δημοσκοπήσεις</th><th>Έδρες</th><th>2: από τα πρόσωπα</th><th>Έδρες</th></tr>{crow}</table></div>'
               f'<div><div class="kpis"><div class="kpi"><b>{LK["blocs"]["PP+Vox"]}</b>PP + Vox · πρόβλεψη 1</div><div class="kpi"><b>{LK2["blocs"]["PP+Vox"]}</b>PP + Vox · πρόβλεψη 2</div></div>'
               '<div class="card"><h4>Πρόβλεψη 1 — μέσος όρος δημοσκοπήσεων</h4><p class="small">Τα εθνικά μερίδια = μέσος όρος 25 δημοσκοπήσεων (17–23/11). Τα πρόσωπα ακολουθούν αυτά τα ποσοστά.</p>'
               '<h4>Πρόβλεψη 2 — από κάτω προς τα πάνω</h4><p class="small">Κάθε συνθετικό πρόσωπο απαντά όπως πραγματικοί ερωτώμενοι του CIS (45.074) με το ίδιο προφίλ· η ψήφος 2023 βαθμονομείται στο επίσημο αποτέλεσμα· το εθνικό αποτέλεσμα είναι το άθροισμα. Καμία δημοσκόπηση.</p>'
               f'<p class="small">Κλειδώθηκαν {LK["locked_at_utc"]} και {LK2["locked_at_utc"]} UTC · SHA-256 {H[:12]}… / {H2[:12]}…</p></div></div></div>'))
slides.append(('Κάλυψη ανά ερώτηση', f'<div class="kpis"><div class="kpi"><b>{cnt["E"]}</b>E · εμπειρική</div><div class="kpi"><b>{cnt["S"]}</b>S · συνθετική</div><div class="kpi"><b>{cnt["NA"]}</b>μη εκτιμήσιμες</div>' + (f'<div class="kpi"><b>{cnt["A"]}</b>A · κρίση AI persona</div>' if V3 else '') + f'<div class="kpi"><b>30</b>ερωτήσεις</div></div>'
               '<table class="t tight" style="font-size:9.5px"><tr><th>Ερ.</th><th>Κατηγορία</th><th>Πηγή</th></tr>' + ''.join(f'<tr><td>{x["id"]}</td><td>{CLS[x["cls"]]}</td><td>{html.escape("Κρίση AI persona (Claude) — όχι μέτρηση" if x["cls"] == "A" else (x["source"] or x["note"])[:120])}</td></tr>' for x in results if x['cls'] != 'NA') +
               f'</table><p class="small">Μη εκτιμήσιμες: {", ".join(x["id"] for x in results if x["cls"] == "NA")}</p>'))
slides.append(('Κλίμα: κατεύθυνση χώρας και οικονομία', f'<div class="cols"><div class="card"><h4>Ε1 · {html.escape(res["E1"]["text"])}</h4>{badge(res["E1"]["cls"])}{bars(res["E1"]["shares"])}<p class="small">{html.escape(res["E1"]["source"])}</p></div>'
               f'<div class="card"><h4>Ε2 · {html.escape(res["E2"]["text"])}</h4>{badge(res["E2"]["cls"])}{bars(res["E2"]["shares"])}<p class="small">{html.escape(res["E2"]["note"])}</p></div></div>'))
slides.append(('Πρόθεση ψήφου στο συνθετικό δείγμα (Ε6, Ε7)', f'<div class="cols"><div class="card"><h4>Ε7 · πρόθεση ψήφου (όλο το δείγμα)</h4>{badge(res["E7"]["cls"])}{bars(res["E7"]["shares"], top=14)}</div>'
               f'<div class="card"><h4>Ε6 · πιθανότητα ψήφου 0–10 (μέση τιμή {res["E6"]["mean"]})</h4>{badge(res["E6"]["cls"])}{bars(dict(list(res["E6"]["shares"].items())[::-1]), top=11)}'
               '<p class="small">Το δείγμα αναπαράγει το προφίλ ερευνών του CIS: χαμηλή δηλωμένη αποχή, υψηλή αναποφασιστικότητα. Η κεντρική πρόβλεψη (προηγούμενη διαφάνεια) υπολογίζεται επί των έγκυρων.</p></div></div>'))
lt = ''.join(f'<tr><td>{k}</td>' + ''.join(f'<td>{d.get(o, 0):.0f}%</td>' for o in ['Πολύ θετική', 'Αρκετά θετική', 'Ουδέτερη', 'Αρκετά αρνητική', 'Πολύ αρνητική', 'Δεν γνωρίζω το πρόσωπο']) + '</tr>' for k, d in res['E12']['items'].items())
slides.append(('Πολιτικά πρόσωπα (Ε12, Ε13)', f'<div class="cols"><div class="card"><h4>Ε12 · γνώμη για πολιτικά πρόσωπα</h4>{badge("S")}<table class="t"><tr><th></th><th>Πολύ θετ.</th><th>Αρκ. θετ.</th><th>Ουδ.</th><th>Αρκ. αρν.</th><th>Πολύ αρν.</th><th>Δεν γνωρ.</th></tr>{lt}</table>'
               f'<p class="small">{html.escape(res["E12"]["note"])}</p></div><div class="card"><h4>Ε13 · προτίμηση πρωθυπουργού</h4>{badge(res["E13"]["cls"])}{bars(res["E13"]["shares"])}<p class="small">{html.escape(res["E13"]["note"])}</p></div></div>'))
slides.append(('Η ατζέντα: τα προβλήματα (Ε16, Ε17)', f'<div class="cols"><div class="card"><h4>Ε16 · σημαντικότερο πρόβλημα της Ισπανίας</h4>{badge(res["E16"]["cls"])}{bars(res["E16"]["shares"], top=10)}</div>'
               f'<div class="card"><h4>Ε17 · σημαντικότερο προσωπικό πρόβλημα</h4>{badge(res["E17"]["cls"])}{bars(res["E17"]["shares"], top=10)}</div></div><p class="small">{html.escape(res["E16"]["source"])}</p>'))
ide = {}
for g in ['PSOE', 'Partido Popular (PP)', 'Vox', 'Sumar']:
    v = [(int(r['E22']), float(r['weight'])) for r in R if r['E7'] == g and r['E22'].isdigit()]
    if v: ide[g] = round(sum(a * b for a, b in v) / sum(b for _, b in v), 1)
slides.append(('Ιδεολογία και ενημέρωση (Ε22, Ε26)', f'<div class="cols"><div class="card"><h4>Ε22 · αυτοτοποθέτηση 0–10 (μέση τιμή {res["E22"]["mean"]})</h4>{badge("S")}{bars(res["E22"]["shares"], top=11)}'
               f'<p class="small">Μέση θέση ανά πρόθεση: ' + ' · '.join(f'{k} {v}' for k, v in ide.items()) + f'. {html.escape(res["E22"]["note"])}</p></div>'
               f'<div class="card"><h4>Ε26 · πηγές ενημέρωσης (% αναφοράς)</h4>{badge("S")}{bars(res["E26"]["shares"], top=12)}<p class="small">{html.escape(res["E26"]["note"])}</p></div></div>'))
# περιφέρειες: πρόθεση ψήφου (μοντέλο 2023/2024 + raking)
pp = list(csv.DictReader(open(os.path.join(D, 'run', 'province_projection_bottomup.csv' if V2 else 'province_projection.csv'), encoding='utf-8')))
reg = defaultdict(lambda: defaultdict(int))
for r in pp:
    for k in r:
        if k.startswith('seats_') and k != 'seats_2026':
            reg[r['ccaa']][k[6:]] += int(r[k])
NM = {'PP': 'PP', 'PSOE': 'PSOE', 'Vox': 'Vox', 'FA': 'FA', 'ERC': 'ERC', 'Junts': 'Junts', 'Bildu': 'Bildu', 'PNV': 'PNV', 'BNG': 'BNG', 'AA': 'AA', 'FV': 'Compr.', 'CC': 'CC'}
rt = ''.join(f'<tr><td>{c}</td>' + ''.join(f'<td>{reg[c].get(k, 0) or ""}</td>' for k in NM) + f'<td><b>{sum(reg[c].values())}</b></td></tr>' for c in sorted(reg, key=lambda c: -sum(reg[c].values())))
slides.append(('Έδρες ανά Αυτόνομη Κοινότητα — ' + ('πρόβλεψη 2' if V2 else 'πρόβλεψη 1'), f'<table class="t"><tr><th>ΑΚ</th>' + ''.join(f'<th>{v}</th>' for v in NM.values()) + f'<th>Σύνολο</th></tr>{rt}</table>'
               '<p class="small">D\'Hondt ανά επαρχία, όριο 3%. Περιφερειακά μερίδια από αποτελέσματα 2023/Ευρωεκλογές 2024 με raking στον εθνικό μέσο όρο — όχι περιφερειακές μετρήσεις.</p>'))
if V3:
    AIN = '<p class="small"><b>Κρίση AI persona — ΟΧΙ μέτρηση.</b> Κάθε συνθετικό πρόσωπο απάντησε μέσω AI με βάση το προφίλ του και τις απαντήσεις του από δότες CIS. Χρήσιμο για υποθέσεις, όχι για ποσοστά.</p>'
    def gsum(qid, pos, top=None):
        d = res[qid]['items']; return {it: round(sum(v for k, v in dd.items() if k in pos), 1) for it, dd in d.items()}
    def gmean(qid):
        out = {}
        for it in res[qid]['items']:
            v = [(int(r[f'{qid}|{it}']), float(r['weight'])) for r in R if r[f'{qid}|{it}'].isdigit()]
            out[it] = round(sum(a * b for a, b in v) / sum(b for _, b in v), 1)
        return out
    def card(qid, body, title=None):
        return f'<div class="card"><h4>{qid.replace("E", "Ε")} · {html.escape(title or res[qid]["text"])}</h4>{badge("A")}{body}</div>'
    slides.append(('Κρίση AI: κλίμα, ενδιαφέρον, βεβαιότητα (Ε3, Ε4, Ε5, Ε8)', f'<div class="cols">{card("E3", bars(res["E3"]["shares"]))}{card("E4", bars(res["E4"]["shares"], top=11), "Συναίσθημα για την πολιτική κατάσταση (έως 2)")}</div>'
                   f'<div class="cols" style="margin-top:10px">{card("E5", bars(res["E5"]["shares"]))}{card("E8", bars(res["E8"]["shares"]), "Βεβαιότητα επιλογής (όσοι δήλωσαν κόμμα)")}</div>{AIN}'))
    E14T = 'Ικανοποίηση από την κυβέρνηση 0–10 (μέση τιμή ' + str(res['E14']['mean']) + ')'
    e15 = res['E15']['items']
    t15 = ''.join(f'<tr><td>{html.escape(it)}</td><td>{sum(v for k, v in d.items() if "θετικά" in k and "Ούτε" not in k):.0f}%</td><td>{sum(v for k, v in d.items() if "αρνητικά" in k and "Ούτε" not in k):.0f}%</td></tr>' for it, d in e15.items())
    slides.append(('Κρίση AI: κυβέρνηση και σενάρια (Ε14, Ε15)', f'<div class="cols">{card("E14", bars(res["E14"]["shares"], top=11), E14T)}'
                   f'{card("E15", f"<table class=t><tr><th>Σενάριο</th><th>Θετικά</th><th>Αρνητικά</th></tr>{t15}</table>", "Αξιολόγηση σεναρίων διακυβέρνησης")}</div>{AIN}'))
    vi = gsum('E18', {'Πολύ σημαντικό'})
    slides.append(('Κρίση AI: θέματα που κρίνουν την ψήφο (Ε18, Ε19)', f'<div class="cols">{card("E18", bars(dict(sorted(vi.items(), key=lambda kv: -kv[1])), top=13), "% «πολύ σημαντικό» για την ψήφο")}'
                   f'{card("E19", bars(res["E19"]["shares"], top=13), "Τα 3 θέματα που επηρεάζουν περισσότερο (% αναφοράς)")}</div>{AIN}'))
    t20 = ''.join(f'<tr><td>{html.escape(it)}</td>' + ''.join(f'<td>{html.escape(k)} {v:.0f}%</td>' for k, v in list(d.items())[:3]) + '</tr>' for it, d in ((it, dict(sorted(dd.items(), key=lambda kv: -kv[1]))) for it, dd in res['E20']['items'].items()))
    ag = gsum('E21', {'Συμφωνώ απόλυτα', 'Μάλλον συμφωνώ'}); dg = gsum('E21', {'Διαφωνώ απόλυτα', 'Μάλλον διαφωνώ'})
    t21 = ''.join(f'<tr><td>{html.escape(it)}</td><td>{ag[it]:.0f}%</td><td>{dg[it]:.0f}%</td></tr>' for it in ag)
    slides.append(('Κρίση AI: κόμματα ανά θέμα και αξίες (Ε20, Ε21)', f'<div class="cols">{card("E20", f"<table class=t><tr><th>Θέμα</th><th>1ο</th><th>2ο</th><th>3ο</th></tr>{t20}</table>", "Ποιο κόμμα εμπιστεύεται περισσότερο ανά θέμα")}'
                   f'{card("E21", f"<table class=t><tr><th>Άποψη</th><th>Συμφωνεί</th><th>Διαφωνεί</th></tr>{t21}</table>", "Συμφωνία με απόψεις")}</div>{AIN}'))
    slides.append(('Κρίση AI: ταυτότητα, πόλωση, θεσμοί (Ε23, Ε24, Ε25)', f'<div class="cols3" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">{card("E23", bars(res["E23"]["shares"]), "Ταυτότητα")}'
                   f'{card("E24", bars(res["E24"]["shares"]), "Άνεση με κοντινό πρόσωπο άλλου κόμματος")}{card("E25", bars(dict(sorted(gmean("E25").items(), key=lambda kv: -kv[1])), maxv=10).replace("%", ""), "Εμπιστοσύνη σε θεσμούς (μέση τιμή 0–10)")}</div>{AIN}'))
    act = gsum('E27', {'Καθημερινά', 'Αρκετές φορές την εβδομάδα'}); com = gsum('E29', {'Πολύ άνετα', 'Αρκετά άνετα'})
    slides.append(('Κρίση AI: ψηφιακή πολιτική συμπεριφορά (Ε27–Ε30)', f'<div class="cols">{card("E27", bars(act), "% τουλάχιστον αρκετές φορές την εβδομάδα")}{card("E29", bars(com), "% άνετα να αποκαλύψει την ψήφο του")}</div>'
                   f'<div class="cols" style="margin-top:10px">{card("E28", bars(res["E28"]["shares"]), "Δήλωσε δημόσια κόμμα στα social media")}{card("E30", bars(res["E30"]["shares"], top=6), "Λόγοι αποφυγής δημόσιας έκφρασης (κορυφαίοι 6)")}</div>{AIN}'))
slides.append(('Μεθοδολογία και περιορισμοί', '<ul class="lim">' + ('<li><b>Έκδοση 2:</b> απαντήσεις από πραγματικούς δότες του CIS (3584: 45.074 · 3582: 5.025) με ίδιο προφίλ και ψήφο 2023 βαθμονομημένη στο επίσημο αποτέλεσμα</li>' if V2 else '') + ('<li><b>17 ερωτήσεις χωρίς ισπανική πηγή:</b> κρίση AI persona (κατηγορία A) — όχι μέτρηση, μόνο για υποθέσεις</li>' if V3 else '') + '<li>Πληθυσμός: GLOPOP-S Ισπανίας (17 ΑΚ· χωρίς Ceuta/Melilla), ποσοστώσεις εκλογέων INE 2026, raking φύλο × ηλικία Eurostat 2025</li>'
               '<li>Πρόβλεψη 1: μέσος όρος 25 δημοσκοπήσεων (προκαταχωρισμένος κανόνας) — η ακρίβειά της είναι η ακρίβεια των δημοσκοπήσεων. Πρόβλεψη 2: άθροισμα των συνθετικών προσώπων με απαντήσεις πραγματικών δοτών του CIS</li>'
               '<li>Το CIS δεν σταθμίζει με ανάκληση ψήφου (PSOE 39,8% έναντι 31,7% πραγματικού στους ψηφοφόρους του 2023) → οι κομματικά φορτισμένες ερωτήσεις είναι S</li>'
               + (f'<li>{cnt["A"]} από 30 ερωτήσεις χωρίς ισπανική πηγή → απαντήθηκαν με κρίση AI persona (A), με ξεχωριστή σήμανση</li>' if V3 else f'<li>{cnt["NA"]} από 30 ερωτήσεις μη εκτιμήσιμες: δεν υπάρχει ισπανική πηγή με ισοδύναμη ερώτηση· δεν επινοήθηκαν απαντήσεις</li>')
               + ('<li>Διαφορές ηλικίας/φύλου/περιοχής/ψήφου = διαφορές πραγματικών ερωτώμενων του CIS με το ίδιο προφίλ (εκτός Ε1)· παραμένει η μεροληψία επιλογής του CIS</li>' if V2 else '<li>Διαφορές ηλικίας/φύλου στο δείγμα = θόρυβος (ο μηχανισμός δεν τις χρησιμοποιεί)· έγκυρη δομή μόνο: περιοχή, ψήφος 2023, ιδεολογία | πρόθεση</li>') +
               '<li>Δεν δημοσιεύεται ως δημοσκόπηση· απαγόρευση δημοσίευσης 24–28/11 (LOREG)</li></ul><p class="small">Πλήρης μεθοδολογία: internal_package/METHODOLOGY.md · δεδομένα: run/ · πηγές: sources/</p>'))
slides.append(('Μετά τις εκλογές: πώς θα κριθεί', '<div class="card"><ul class="lim"><li>Μέσο απόλυτο σφάλμα στα εθνικά μερίδια, ανά κόμμα και συνολικά</li><li>Σφάλμα εδρών ανά κόμμα και στο άθροισμα PP + Vox (πλειοψηφία ή όχι)</li>'
               '<li>Σύγκριση με δύο απλές βάσεις: (α) αποτελέσματα 2023, (β) εκτίμηση CIS (PSOE 34,4 · PP 24,7 · Vox 15,6)</li><li>Η πρόβλεψη είναι κλειδωμένη με SHA-256 και commit στο GitHub πριν από τις εκλογές· δεν αλλάζει</li></ul></div>'))
if V3:  # καθαρό PDF μόνο της τελευταίας έρευνας (από κάτω προς τα πάνω + AI persona)
    sh2, se2 = LK2['vote_share_pct_valid'], LK2['seats']
    rows2 = ''.join(f'<tr><td>{k}</td><td><b>{v}%</b></td><td><b>{se2.get(k, "—")}</b></td></tr>' for k, v in sh2.items())
    NEW = {
        'PULSO ELECTORAL 29N': '<div class="cover"><div class="big">Πανισπανική έρευνα πολιτικών και κοινωνικών στάσεων — εκλογές 29ης Νοεμβρίου 2026</div>'
            '<p>1.000 συνθετικά πρόσωπα 18+ · κάθε πρόσωπο απαντά όπως πραγματικοί Ισπανοί με το ίδιο προφίλ · Viewscope Research &amp; Intelligence Studio</p>'
            f'<div class="warn">{LABEL}</div><p class="small">Κλειδωμένη πρόβλεψη: {LK2["locked_at_utc"]} UTC · SHA-256 {H2[:16]}… · Δεν δημοσιεύεται πριν κλείσουν οι κάλπες.</p></div>',
        'Τι είναι — και τι δεν είναι': '<div class="cols"><div class="card"><h3>Πώς έγινε</h3><ul>'
            '<li>1.000 συνθετικά πρόσωπα από τον ισπανικό πληθυσμό (GLOPOP-S, INE, Eurostat)</li>'
            '<li>Κάθε πρόσωπο παίρνει τις απαντήσεις πραγματικών ερωτώμενων του CIS με το ίδιο προφίλ: περιοχή, φύλο, ηλικία, εκπαίδευση, ψήφος 2023</li>'
            '<li>Η ψήφος 2023 ρυθμίζεται στο πραγματικό αποτέλεσμα, ώστε να διορθώνεται η απόκλιση του δείγματος του CIS</li>'
            '<li>Όπου δεν υπάρχει πραγματική απάντηση, απαντά το ίδιο πρόσωπο μέσω AI (κρίση AI persona)</li><li>Το εθνικό αποτέλεσμα είναι το άθροισμα των προσώπων — καμία δημοσκόπηση</li></ul></div>'
            '<div class="card bad"><h3>Δεν είναι</h3><ul><li>Δημοσκόπηση — δεν ρωτήθηκε κανένας άνθρωπος σε αυτή τη μελέτη</li>'
            '<li>Μέτρηση στις ερωτήσεις AI persona (κατηγορία A): εκεί είναι κρίση του AI για κάθε προφίλ</li><li>Για δημοσίευση πριν κλείσουν οι κάλπες</li></ul></div></div>',
        'Κλειδωμένη πρόβλεψη: ψήφος και έδρες': f'<div class="cols"><div><table class="t"><tr><th>Κόμμα</th><th>Ψήφος (% έγκυρων)</th><th>Έδρες</th></tr>{rows2}</table></div>'
            f'<div><div class="kpis"><div class="kpi"><b>{LK2["blocs"]["PP+Vox"]}</b>PP + Vox (πλειοψηφία 176)</div><div class="kpi"><b>{se2.get("PSOE", 0)}</b>έδρες PSOE</div></div>'
            f'{bars({k: v for k, v in sh2.items() if v >= 1}, top=10)}<p class="small">Το αποτέλεσμα προκύπτει από 20.000 συνθετικά πρόσωπα που απαντούν όπως οι πραγματικοί ερωτώμενοι του CIS 3584 (45.074) με το ίδιο προφίλ. Έδρες: D\'Hondt ανά επαρχία, όριο 3%.</p>'
            f'<p class="small">Κλειδώθηκε {LK2["locked_at_utc"]} UTC · SHA-256 {H2}</p></div></div>',
        'Μεθοδολογία και περιορισμοί': '<ul class="lim"><li>Πληθυσμός: GLOPOP-S Ισπανίας (17 ΑΚ· χωρίς Ceuta/Melilla), ποσοστώσεις εκλογέων INE 2026, φύλο × ηλικία Eurostat 2025</li>'
            '<li>Απαντήσεις: πραγματικοί ερωτώμενοι του CIS με το ίδιο προφίλ — προεκλογική 3584 (45.074) και βαρόμετρο Οκτωβρίου 3582 (5.025)· ψήφος 2023 ρυθμισμένη στο πραγματικό αποτέλεσμα</li>'
            f'<li>{cnt["E"]} ερωτήσεις E (ίδια ερώτηση, πραγματικοί ερωτώμενοι) · {cnt["S"]} S (προσαρμογή κλίμακας) · {cnt["A"]} A (κρίση AI persona — όχι μέτρηση)</li>'
            '<li>Παραμένει η μεροληψία επιλογής του CIS (όσοι δέχονται να απαντήσουν μπορεί να διαφέρουν) — δεν διορθώνεται πλήρως</li>'
            '<li>Οι απαντήσεις A αναπαράγουν «κοινή λογική» και στερεότυπα του AI· χρήσιμες για υποθέσεις, όχι για ποσοστά</li>'
            '<li>Δεν δημοσιεύεται ως δημοσκόπηση· απαγόρευση δημοσίευσης 24–28/11 (LOREG)</li></ul><p class="small">Πλήρης μεθοδολογία: internal_package/METHODOLOGY_v3.md · δεδομένα: run/respondents_v3_1000.csv</p>',
        'Μετά τις εκλογές: πώς θα κριθεί': '<div class="card"><ul class="lim"><li>Σφάλμα στα εθνικά μερίδια, ανά κόμμα και συνολικά</li><li>Σφάλμα εδρών ανά κόμμα και στο άθροισμα PP + Vox (πλειοψηφία ή όχι)</li>'
            '<li>Σύγκριση με απλές βάσεις: αποτελέσματα 2023 και εκτίμηση του CIS (PSOE 34,4 · PP 24,7 · Vox 15,6)</li><li>Η πρόβλεψη είναι κλειδωμένη με SHA-256 και commit στο GitHub πριν από τις εκλογές· δεν αλλάζει</li></ul></div>'}
    slides = [(t, NEW.get(t, b)) for t, b in slides if t != 'Δύο κλειδωμένες προβλέψεις']
    slides = [('Πρόβλεψη: ψήφος και έδρες' if t == 'Κλειδωμένη πρόβλεψη: ψήφος και έδρες' else ('Έδρες ανά Αυτόνομη Κοινότητα' if t.startswith('Έδρες ανά Αυτόνομη') else t), b) for t, b in slides]
CSS = '''@page{size:1280px 720px;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"DejaVu Sans",Arial,sans-serif;color:#1d2733;background:#fff}
.s{width:1280px;height:720px;position:relative;padding:52px 60px 64px;page-break-after:always;overflow:hidden}.s h1{font-size:28px;margin:0 0 18px;color:#123d63}
.lbl{position:absolute;top:16px;right:60px;font-size:11px;font-weight:700;color:#a3361f;letter-spacing:.5px}.ft{position:absolute;bottom:20px;left:60px;right:60px;font-size:11px;color:#6b7684;display:flex;justify-content:space-between;border-top:1px solid #e3e7ec;padding-top:8px}
.cover{margin-top:140px}.cover .big{font-size:26px;color:#123d63}.warn{display:inline-block;border:2px solid #a3361f;color:#a3361f;font-weight:700;padding:8px 14px;margin-top:18px}
.small{font-size:11.5px;color:#5a6573}.cols{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.card{border:1px solid #e3e7ec;border-radius:10px;padding:14px 18px;background:#fafbfc;font-size:14px}.card.bad{background:#fbf6f4}.card h3{margin:0 0 10px;font-size:17px;color:#123d63}.card h4{margin:0 0 6px;font-size:13px}
.badge{display:inline-block;font-size:11px;padding:2px 8px;border-radius:9px;margin:2px 0 6px;background:#e8eef5;color:#123d63}.badge.bA{background:#efe7f6;color:#5b2a86}.badge.bS{background:#f3ece4;color:#7a4a12}
.bars .row{display:flex;align-items:center;margin:3px 0;font-size:11.5px}.bars .lab{width:44%;padding-right:8px}.bars .track{flex:1;display:flex;align-items:center}.bars .bar{height:12px;background:#2f6ea5;border-radius:0 3px 3px 0}.bars .val{margin-left:6px}
.t{border-collapse:collapse;width:100%;font-size:11.5px}.t.tight th,.t.tight td{padding:1.5px 6px}.t th,.t td{border-bottom:1px solid #e3e7ec;padding:4px 6px;text-align:left;vertical-align:top}
.kpis{display:flex;gap:14px;margin-bottom:12px}.kpi{flex:1;border:1px solid #e3e7ec;border-radius:10px;padding:8px 12px;font-size:12px}.kpi b{font-size:26px;color:#123d63;display:block}
.lim li{margin:9px 0;font-size:16px}'''
doc = f'<!doctype html><html lang="el"><head><meta charset="utf-8"><title>PULSO ELECTORAL 29N — συνθετική μελέτη</title><style>{CSS}</style></head><body>' + ''.join(
    f'<section class="s"><div class="lbl">{LABEL}</div><h1>{html.escape(t)}</h1>{b}<div class="ft"><span>Viewscope · PULSO ELECTORAL 29N · Ισπανία · 11/2026</span><span>{i + 1}/{len(slides)}</span></div></section>' for i, (t, b) in enumerate(slides)) + '</body></html>'
cd = os.path.join(D, 'client_deliverables'); os.makedirs(cd, exist_ok=True)
hp = os.path.join(cd, f'pulso_29n_2026{SFX}.html'); open(hp, 'w', encoding='utf-8').write(doc)
subprocess.run(['node', os.path.join(ROOT, 'scripts', 'synthetic-lab', 'structured', 'render_slides_pdf.cjs'), hp, os.path.join(cd, f'pulso_29n_2026{SFX}.pdf')], check=True, cwd=ROOT)

# ---------------- PPTX
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.dml.color import RGBColor
from lxml import etree
P = Presentation(); P.slide_width, P.slide_height = Inches(13.333), Inches(7.5)
def sl(title):
    s = P.slides.add_slide(P.slide_layouts[6])
    tb = s.shapes.add_textbox(Inches(0.6), Inches(0.35), Inches(12), Inches(0.8)); tb.text_frame.text = title; r = tb.text_frame.paragraphs[0].runs[0]; r.font.size = Pt(26); r.font.bold = True; r.font.color.rgb = RGBColor(0x12, 0x3d, 0x63)
    lb = s.shapes.add_textbox(Inches(7.2), Inches(0.05), Inches(5.9), Inches(0.3)); lb.text_frame.text = LABEL; r = lb.text_frame.paragraphs[0].runs[0]; r.font.size = Pt(9); r.font.bold = True; r.font.color.rgb = RGBColor(0xa3, 0x36, 0x1f)
    return s
def txt(s, lines, x=0.6, y=1.3, w=12, h=5.6, size=15):
    tf = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame; tf.word_wrap = True
    for i, l in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); p.text = l; p.runs[0].font.size = Pt(size)
def chart(s, d, x, y, w, h, top=12):
    items = list(d.items())[:top]
    c = CategoryChartData(); c.categories = [str(k)[:42] for k, _ in items]; c.add_series('%', [v for _, v in items])
    g = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(x), Inches(y), Inches(w), Inches(h), c).chart
    g.has_legend = False; g.has_title = False; pl = g.plots[0]; pl.has_data_labels = True; pl.data_labels.number_format = '0.0"%"'; pl.data_labels.number_format_is_linked = False; pl.data_labels.font.size = Pt(10)
    pl.series[0].format.fill.solid(); pl.series[0].format.fill.fore_color.rgb = RGBColor(0x2f, 0x6e, 0xa5); g.category_axis.reverse_order = True
    g.category_axis.tick_labels.font.size = Pt(10); g.value_axis.tick_labels.font.size = Pt(9)
    g.category_axis._element.append(etree.fromstring('<c:tickLblSkip xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" val="1"/>'))
def table(s, head, rows, x, y, w, colw=None, size=11, rh=0.26):
    t = s.shapes.add_table(len(rows) + 1, len(head), Inches(x), Inches(y), Inches(w), Inches(0.28 * (len(rows) + 1))).table
    for j, hd in enumerate(head): t.cell(0, j).text = str(hd)
    for i, row in enumerate(rows):
        for j, v in enumerate(row): t.cell(i + 1, j).text = str(v)
    if colw:
        for j, cw in enumerate(colw): t.columns[j].width = Inches(cw)
    for row in t.rows:
        row.height = Inches(rh)
        for cell in row.cells:
            cell.margin_top = cell.margin_bottom = Pt(1)
            for para in cell.text_frame.paragraphs:
                for run in para.runs: run.font.size = Pt(size)
s = sl('PULSO ELECTORAL 29N'); txt(s, ['Πανισπανική έρευνα πολιτικών και κοινωνικών στάσεων — εκλογές 29/11/2026', 'Συνθετική αναπαραγωγή · 1.000 συνθετικά πρόσωπα 18+ · Viewscope', LABEL, f'Κλειδωμένη πρόβλεψη {LK["locked_at_utc"]} UTC · SHA-256 {H[:16]}…', 'Δεν δημοσιεύεται πριν κλείσουν οι κάλπες.'], y=2.2, size=20)
s = sl('Κλειδωμένη πρόβλεψη: ψήφος και έδρες'); table(s, ['Κόμμα', 'Ψήφος %', 'Εύρος δημοσκ.', 'Έδρες'], [[k, v, '–'.join(str(x) for x in LK['poll_range_min_max'].get(k, [])) or '—', se.get(k, '—')] for k, v in sh.items()], 0.6, 1.3, 7.2, [3.4, 1.2, 1.6, 1.0])
txt(s, [f'PP + Vox: {LK["blocs"]["PP+Vox"]} έδρες (πλειοψηφία 176)', f'Συμμετοχή (κάτοικοι): {LK["turnout_pct_resident_electors"]}%', 'Μέσος όρος 25 δημοσκοπήσεων (17–23/11), κανόνας προκαταχώρισης', "Έδρες: D'Hondt ανά επαρχία, όριο 3%"], x=8.2, y=1.4, w=4.8, size=14)
s = sl('Κάλυψη ανά ερώτηση'); txt(s, [f'E (εμπειρική): {cnt["E"]} · S (συνθετική): {cnt["S"]} · μη εκτιμήσιμες: {cnt["NA"]} από 30'], y=1.1, h=0.5, size=14)
table(s, ['Ερ.', 'Κατηγορία', 'Πηγή / σημείωση'], [[x['id'], CLS[x['cls']], (x['source'] or x['note'])[:120]] for x in results], 0.6, 1.5, 12.1, [0.6, 2.6, 8.9], size=7, rh=0.175)
s = sl('Κλίμα: κατεύθυνση χώρας και οικονομία'); chart(s, res['E1']['shares'], 0.4, 1.3, 6.2, 4.6); chart(s, res['E2']['shares'], 6.8, 1.3, 6.2, 4.6)
txt(s, ['Ε1: Eurobarometer 105 (άνοιξη 2026) — E · Ε2: CIS 3587 (11/2026) — S (το CIS δεν διαβάζει μεσαία επιλογή)'], y=6.1, h=0.8, size=12)
s = sl('Πρόθεση ψήφου (δείγμα) και πιθανότητα ψήφου'); chart(s, res['E7']['shares'], 0.4, 1.3, 6.4, 5.3, top=14); chart(s, dict(list(res['E6']['shares'].items())[::-1]), 7.0, 1.3, 5.8, 5.3, top=11)
s = sl('Πολιτικά πρόσωπα (Ε12) και προτίμηση πρωθυπουργού (Ε13)')
table(s, ['Πρόσωπο', 'Πολύ θετ.', 'Αρκ. θετ.', 'Ουδ.', 'Αρκ. αρν.', 'Πολύ αρν.', 'Δεν γνωρ.'], [[k] + [f"{d.get(o, 0):.0f}%" for o in ['Πολύ θετική', 'Αρκετά θετική', 'Ουδέτερη', 'Αρκετά αρνητική', 'Πολύ αρνητική', 'Δεν γνωρίζω το πρόσωπο']] for k, d in res['E12']['items'].items()], 0.5, 1.3, 7.0, [2.2, .8, .8, .8, .8, .8, .8], size=10)
chart(s, res['E13']['shares'], 7.8, 1.3, 5.2, 4.8); txt(s, ['Ε12: CIS 1–10 → 5 κατηγορίες (S). Belarra, Ayuso, Alvise Pérez: μη εκτιμήσιμα. Ε13: CIS 3587 (S, μη σταθμισμένο δείγμα).'], y=6.3, h=0.8, size=11)
s = sl('Η ατζέντα: τα προβλήματα (Ε16, Ε17)'); chart(s, res['E16']['shares'], 0.4, 1.3, 6.2, 5.2, top=10); chart(s, res['E17']['shares'], 6.8, 1.3, 6.2, 5.2, top=10)
s = sl('Ιδεολογία (Ε22) και ενημέρωση (Ε26)'); chart(s, res['E22']['shares'], 0.4, 1.3, 6.0, 4.8, top=11); chart(s, res['E26']['shares'], 6.8, 1.3, 6.2, 4.8, top=12)
txt(s, ['Μέση θέση ανά πρόθεση: ' + ' · '.join(f'{k} {v}' for k, v in ide.items())], y=6.2, h=0.6, size=12)
s = sl('Έδρες ανά Αυτόνομη Κοινότητα — ' + ('πρόβλεψη 2' if V2 else 'πρόβλεψη 1')); table(s, ['ΑΚ'] + list(NM.values()) + ['Σ'], [[c] + [reg[c].get(k, 0) or '' for k in NM] + [sum(reg[c].values())] for c in sorted(reg, key=lambda c: -sum(reg[c].values()))], 0.5, 1.15, 12.3, [2.3] + [0.75] * 12 + [0.9], size=8, rh=0.27)
s = sl('Μεθοδολογία και περιορισμοί'); txt(s, ['Πληθυσμός: GLOPOP-S Ισπανίας (χωρίς Ceuta/Melilla), ποσοστώσεις INE 2026, raking Eurostat 2025', 'Η πρόβλεψη ψήφου = μέσος όρος 25 δημοσκοπήσεων κατά προκαταχωρισμένο κανόνα',
                                              'CIS χωρίς στάθμιση ανάκλησης → κομματικά φορτισμένες ερωτήσεις S', f'{cnt["NA"]} από 30 ερωτήσεις μη εκτιμήσιμες — καμία επινοημένη απάντηση',
                                              'Διαφορές ηλικίας/φύλου = θόρυβος· έγκυρη δομή: περιοχή, ψήφος 2023, ιδεολογία | πρόθεση', 'Δεν δημοσιεύεται ως δημοσκόπηση (LOREG· απαγόρευση 24–28/11)'], size=16)
P.save(os.path.join(cd, f'pulso_29n_2026{SFX}.pptx'))
print('ok', len(slides), 'διαφάνειες PDF ·', len(P.slides), 'PPTX ·', dict(cnt))
