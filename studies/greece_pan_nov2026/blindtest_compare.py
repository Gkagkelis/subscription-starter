"""Τυφλό τεστ AI persona: για ψηφοφόρους ΝΔ/ΣΥΡΙΖΑ/ΠΑΣΟΚ 2023, η AI persona μαντεύει την Ε3 χωρίς να τη βλέπει·
σύγκριση με τις ΠΡΑΓΜΑΤΙΚΕΣ μετακινήσεις Metron (Οκτ.+Νοε. 2026). Η «γκρίζα ζώνη» = αναποφάσιστοι+αποχή+λευκό/άκυρο+ΔΑ.
  python3 -I studies/greece_pan_nov2026/blindtest_compare.py
"""
import glob, json, os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
don = json.load(open(os.path.join(HERE, 'run', 'stage1_donors.json'), encoding='utf-8'))['flows']
st = {r['pid']: r for r in json.load(open(os.path.join(HERE, 'run', 'stage2.json'), encoding='utf-8'))}
ai = {}
for f in sorted(glob.glob(os.path.join(HERE, 'ai_persona_blindtest', 'out', 'batch_*.json'))):
    ai.update(json.load(open(f, encoding='utf-8')))
GRAYSET = {'Δεν έχω αποφασίσει', 'Αποχή', 'Λευκό', 'Άκυρο', 'Δεν επιθυμώ να απαντήσω'}


def coarse(a, listed):
    if a in GRAYSET:
        return 'GRAY'
    return a if a in listed else 'OTHERS'


out = {}
lines = ['# Τυφλό τεστ AI persona — σύγκριση με πραγματικές μετακινήσεις (Metron Οκτ.+Νοε. 2026)', '',
         'Η AI persona δεν είδε την πραγματική απάντηση. Μονάδες: % της ομάδας ψήφου 2023. Απόκλιση = ½ Σ|AI − πραγματικό| (0 = ίδιο, 100 = εντελώς διαφορετικό).', '']
tot_ai = defaultdict(float); tot_real = defaultdict(float); N = 0
for rec, real in don.items():
    ids = [p for p, r in st.items() if r['Q7'] == rec and p in ai]
    listed = {k for k in real if k not in ('GRAY', 'OTHERS')}
    c = defaultdict(float)
    for p in ids:
        c[coarse(ai[p]['Q3'], listed)] += 1
    n = len(ids)
    aid = {k: 100 * v / n for k, v in c.items()}
    rl = {k: 100 * v for k, v in real.items()}
    keys = sorted(set(aid) | set(rl), key=lambda k: -rl.get(k, 0))
    tvd = 0.5 * sum(abs(aid.get(k, 0) - rl.get(k, 0)) for k in keys)
    out[rec] = dict(n=n, ai=aid, real=rl, tvd=round(tvd, 1))
    lines += [f'## Ψηφοφόροι {rec} 2023 (n={n}) — απόκλιση {tvd:.1f}', '', '| Απάντηση | Πραγματικό | AI persona | Διαφορά |', '|---|---|---|---|']
    for k in keys:
        lab = {'GRAY': 'Γκρίζα ζώνη', 'OTHERS': 'Λοιπά'}.get(k, k)
        lines.append(f'| {lab} | {rl.get(k, 0):.1f} | {aid.get(k, 0):.1f} | {aid.get(k, 0) - rl.get(k, 0):+.1f} |')
    lines.append('')
    for k in keys:
        tot_ai[k] += aid.get(k, 0) * n / 100; tot_real[k] += rl.get(k, 0) * n / 100
    N += n
json.dump(out, open(os.path.join(HERE, 'run', 'blindtest_result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(os.path.join(HERE, 'internal_package', 'BLINDTEST.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
