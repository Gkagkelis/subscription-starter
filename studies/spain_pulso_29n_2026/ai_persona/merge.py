"""Συγχώνευση: Έκδοση 2 (δότες CIS) + απαντήσεις AI persona για τις 17 ερωτήσεις → run/respondents_v3_1000.csv, run/evidence_v3.json"""
import csv, glob, json, os, subprocess, sys

A = os.path.dirname(os.path.abspath(__file__)); D = os.path.dirname(A)
spec = {q['id']: q for q in json.load(open(os.path.join(A, 'questions_spec.json'), encoding='utf-8'))}
ai = {}
for f in sorted(glob.glob(os.path.join(A, 'out', 'batch_*.json'))):
    inp = os.path.join(A, 'in', os.path.basename(f))
    res = subprocess.run([sys.executable, '-I', os.path.join(A, 'validate.py'), inp, f], capture_output=True, text=True).stdout.strip()
    if res != 'OK':
        raise SystemExit(f'{os.path.basename(f)}: {res[:500]}')
    ai.update(json.load(open(f, encoding='utf-8')))
R = list(csv.DictReader(open(os.path.join(D, 'run', 'respondents_v2_1000.csv'), encoding='utf-8')))
missing = [r['respondent_id'] for r in R if r['respondent_id'] not in ai]
if missing:
    raise SystemExit(f'λείπουν {len(missing)} πρόσωπα, π.χ. {missing[:5]}')
rows = []
for r in R:
    a = ai[r['respondent_id']]
    new = dict(r)
    for qid, q in spec.items():
        v = a[qid]
        new.pop(qid, None)
        if q['type'] in ('grid', 'grid_scale'):
            for it in q['items']:
                new[f'{qid}|{it}'] = str(v[it])
        elif q['type'] == 'multi':
            new[qid] = '; '.join(v)
        else:
            new[qid] = str(v)
    new['label'] = 'ΣΥΝΘΕΤΙΚΟΣ ΕΡΩΤΩΜΕΝΟΣ — ΟΧΙ ΠΡΑΓΜΑΤΙΚΟ ΠΡΟΣΩΠΟ (δότες CIS + κρίση AI persona σε 17 ερωτήσεις)'
    rows.append(new)
base = [k for k in R[0] if not k.startswith('E') and k != 'label']
ans = sorted({k for r in rows for k in r if k.startswith('E')}, key=lambda k: (int(k.split('|')[0][1:]), k))
with open(os.path.join(D, 'run', 'respondents_v3_1000.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=base + ans + ['label'], restval='NOT_ESTIMATED'); w.writeheader(); w.writerows(rows)
ev = json.load(open(os.path.join(D, 'run', 'evidence_v2.json'), encoding='utf-8'))
for qid in spec:
    ev[qid] = dict(cls='A', source='Κρίση AI persona (Claude, μέσω της συνεδρίας της πλατφόρμας), 28/11/2026 — κάθε πρόσωπο απάντησε με βάση το προφίλ του και τις απαντήσεις του από δότες CIS',
                   note='ΟΧΙ μέτρηση: δεν υπάρχει ισπανική πηγή με ισοδύναμη ερώτηση. Οι απαντήσεις δείχνουν τι θεωρεί πιθανό το AI για κάθε προφίλ· χρήσιμες για υποθέσεις, όχι για ποσοστά.')
json.dump(ev, open(os.path.join(D, 'run', 'evidence_v3.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', len(rows), 'AI ερωτήσεις', len(spec))
