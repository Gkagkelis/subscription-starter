"""Ετοιμάζει παρτίδες για την AI persona (κατηγορία A) από το run/stage2.json. Μηδενικές κλήσεις API: τις απαντήσεις τις γράφουν
βοηθοί της συνεδρίας, ένας ανά παρτίδα.
  python3 -I studies/greece_pan_nov2026/ai_persona/prepare.py
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'questionnaire'))
import questions as Q  # noqa: E402

PARTY_Q3 = set(Q.PARTIES)
spec = {}
for q in ['Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q9', 'Q10', 'Q11', 'Q12', 'Q13', 'Q17', 'Q18', 'Q19']:
    spec[q] = dict(text=Q.Q[q]['text'], options=Q.Q[q]['opts'], **({'max_choices': 3} if q == 'Q13' else {}))
json.dump(spec, open(os.path.join(HERE, 'questions_spec.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

st = json.load(open(os.path.join(ROOT, 'run', 'stage2.json'), encoding='utf-8'))
for b in range(10):
    batch = {}
    for r in st[b * 100:(b + 1) * 100]:
        prof = dict(φύλο=r['Q20'], ηλικία=r['Q21'], περιφέρεια=r['Q22'], περιοχή=r['Q23'], εκπαίδευση=r['Q24'], επάγγελμα=r['Q25'])
        done = {'Q7 ψήφος Ιουν. 2023': r['Q7'], 'Q8 πιθανότητα να ψηφίσει κόμμα Σαμαρά': r['Q8'],
                'Q10 κατεύθυνση χώρας (χοντρά)': r['Q10c'], 'Q11 κυβέρνηση (χοντρά)': r['Q11c'], 'Q14 καταλληλότερος πρωθυπουργός': r['Q14'],
                'Q15 ποιο κόμμα θα βγει πρώτο': r['Q15'], 'Q16 τύπος κυβέρνησης': r['Q16'], 'Q18 οικονομική κατάσταση νοικοκυριού (χοντρά)': r['Q18c'],
                'Q26 ανταπόκριση σε μηνιαίες υποχρεώσεις': r['Q26']}
        if r.get('Q3'):
            done['Q3 πρόθεση ψήφου'] = r['Q3']
        item = dict(profile=prof, already_answered=done, Q3_needed=r.get('Q3') is None)
        if r.get('Q3_exclude'):
            item['Q3_exclude'] = r['Q3_exclude']
        batch[r['pid']] = item
    json.dump(batch, open(os.path.join(HERE, 'in', f'batch_{b:02d}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', len(st))
