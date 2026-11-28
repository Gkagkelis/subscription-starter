"""Έλεγχος εγκυρότητας απαντήσεων AI persona.  python3 -I validate.py <in/batch_XX.json> <out/batch_XX.json>
Έξοδος: OK ή λίστα σφαλμάτων (πρώτα 40)."""
import json, os, sys

D = os.path.dirname(os.path.abspath(__file__))
spec = {q['id']: q for q in json.load(open(os.path.join(D, 'questions_spec.json'), encoding='utf-8'))}
inp = {p['respondent_id']: p for p in json.load(open(sys.argv[1], encoding='utf-8'))}
out = json.load(open(sys.argv[2], encoding='utf-8'))
err = []
if set(out) != set(inp):
    err.append(f'λάθος σύνολο προσώπων: λείπουν {sorted(set(inp) - set(out))[:5]} περισσεύουν {sorted(set(out) - set(inp))[:5]}')
for rid, a in out.items():
    if rid not in inp:
        continue
    for qid, q in spec.items():
        if qid not in a:
            err.append(f'{rid}: λείπει {qid}'); continue
        v = a[qid]
        if qid == 'E8' and not inp[rid]['E8_applicable']:
            if v != 'SKIPPED': err.append(f'{rid}: E8 πρέπει "SKIPPED"')
            continue
        t = q['type']
        if t == 'single':
            if v not in q['options']: err.append(f'{rid}: {qid} μη έγκυρη επιλογή {v!r}')
        elif t == 'scale':
            if not (isinstance(v, int) and q['lo'] <= v <= q['hi']) and v != 'ΔΓ/ΔΑ': err.append(f'{rid}: {qid} πρέπει ακέραιος {q["lo"]}–{q["hi"]} ή "ΔΓ/ΔΑ"')
        elif t == 'multi':
            if not isinstance(v, list) or not v or len(v) > q.get('max', 99) or any(x not in q['options'] for x in v) or len(set(v)) != len(v):
                err.append(f'{rid}: {qid} πρέπει λίστα 1–{q.get("max")} έγκυρων επιλογών')
        elif t in ('grid', 'grid_scale'):
            if not isinstance(v, dict) or set(v) != set(q['items']):
                err.append(f'{rid}: {qid} πρέπει λεξικό με ακριβώς τα στοιχεία {q["items"][:2]}…'); continue
            for it, x in v.items():
                if t == 'grid' and x not in q['options']: err.append(f'{rid}: {qid}|{it} μη έγκυρη {x!r}')
                if t == 'grid_scale' and not ((isinstance(x, int) and q['lo'] <= x <= q['hi']) or x == 'ΔΓ/ΔΑ'): err.append(f'{rid}: {qid}|{it} πρέπει 0–10 ή "ΔΓ/ΔΑ"')
print('OK' if not err else '\n'.join(err[:40]) + f'\n… σύνολο σφαλμάτων: {len(err)}')
