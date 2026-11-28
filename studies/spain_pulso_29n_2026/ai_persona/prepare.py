"""Ετοιμάζει 10 αρχεία με 100 πρόσωπα το καθένα για τις 17 ερωτήσεις AI persona + προδιαγραφή ερωτήσεων."""
import csv, json, os, sys
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(D, 'questionnaire'))
from questions import Q
AIQ = ['E3', 'E4', 'E5', 'E8', 'E14', 'E15', 'E18', 'E19', 'E20', 'E21', 'E23', 'E24', 'E25', 'E27', 'E28', 'E29', 'E30']
spec = []
for q in Q:
    if q['id'] in AIQ:
        s = {k: q[k] for k in ('id', 'text', 'type') if k in q}
        for k in ('options', 'items', 'max', 'lo', 'hi', 'when'):
            if k in q: s[k] = q[k]
        spec.append(s)
json.dump(spec, open(os.path.join(D, 'ai_persona', 'questions_spec.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
R = list(csv.DictReader(open(os.path.join(D, 'run', 'respondents_v2_1000.csv'), encoding='utf-8')))
PARTIES = {'PSOE', 'Partido Popular (PP)', 'Vox', 'Sumar', 'Podemos', 'ERC', 'Junts', 'EH Bildu', 'PNV', 'BNG', 'SALF', 'Άλλο κόμμα'}
AGE = {'18-24': '18–24', '25-34': '25–34', '35-44': '35–44', '45-54': '45–54', '55-64': '55–64', '65+': '65+'}
people = []
for r in R:
    people.append({'respondent_id': r['respondent_id'],
                   'profile': {'φύλο': 'άνδρας' if r['gender'] == 'male' else 'γυναίκα', 'ηλικία': AGE[r['age_band']], 'αυτόνομη κοινότητα': r['ccaa'],
                               'εκπαίδευση': {'tertiary': 'ανώτατη', 'upper_secondary': 'δευτεροβάθμια (ανώτερη)', 'lower_secondary': 'δευτεροβάθμια (κατώτερη)', 'primary': 'πρωτοβάθμια', 'less_than_primary': 'λιγότερο από πρωτοβάθμια'}.get(r['education'], r['education']),
                               'τόπος': 'αγροτική περιοχή' if r['settlement'] == 'rural' else 'αστική περιοχή', 'τύπος νοικοκυριού': r['household_type'],
                               'εισοδηματικό πεμπτημόριο (1 φτωχότερο–5 πλουσιότερο)': r['income_quintile'] or 'άγνωστο'},
                   'already_answered (από πραγματικούς ερωτώμενους του CIS με το ίδιο προφίλ)': {
                       'Ε7 πρόθεση ψήφου': r['E7'], 'Ε11 ψήφος 2023': r['E11'], 'Ε6 πιθανότητα ψήφου 0–10': r['E6'], 'Ε22 Αριστερά(0)–Δεξιά(10)': r['E22'],
                       'Ε13 προτιμώμενος πρωθυπουργός': r['E13'], 'Ε2 οικονομία Ισπανίας': r['E2'], 'Ε16 πρόβλημα χώρας': r['E16'], 'Ε17 προσωπικό πρόβλημα': r['E17'],
                       'Ε26 πηγές ενημέρωσης': r['E26'], 'Ε12 Sánchez': r['E12|Pedro Sánchez'], 'Ε12 Feijóo': r['E12|Alberto Núñez Feijóo'], 'Ε12 Abascal': r['E12|Santiago Abascal']},
                   'E8_applicable': r['E7'] in PARTIES})
for i in range(10):
    json.dump(people[i * 100:(i + 1) * 100], open(os.path.join(D, 'ai_persona', 'in', f'batch_{i + 1:02d}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(people), len(spec))
