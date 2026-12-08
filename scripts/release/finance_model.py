# HYPERADAR 2027 — Μοντέλο οικονομικής βιωσιμότητας (8/12/2026). Χωρίς δίκτυο/AI. Εκτέλεση: python3 scripts/release/finance_model.py → /tmp/fin/result.json
import os; os.makedirs('/tmp/fin', exist_ok=True)
import json
# ---------- ΜΕΤΡΗΜΕΝΑ (tokens OpenAI × επίσημες τιμές) — πηγή: MODEL_EVALUATION_2026-12-08 + IMPLEMENTATION_STATUS Φάση 3
M = {
 'search_luna': 0.0114, 'design_sol_10q': 0.025, 'est_luna_x3_8q': 0.0033, 'qc_sol_7q': 0.0050,
 'insights_luna_39q': 0.0042, 'advisor_sol_39q': 0.0750, 'advisor_msg_luna': 0.0025, 'advisor_msg_sol': 0.049,
 'persona_msg_luna': 0.0001, 'photo_flare': 0.0437, 'strategic_intel_astra_2st': 0.3451,
 'legacy_strategic_100x5000': 0.560, 'legacy_advisor_10q': 0.04, 'legacy_advisor_100q': 0.13, 'legacy_comparison': 0.04,
}
SAFETY = 3.0      # εκτιμήσεις: production prompts έχουν anchors/πλαίσιο → ×3 πάνω από το μετρημένο της αξιολόγησης
FAIL = 0.15       # αποτυχίες/επαναλήψεις: ΔΕΝ υπάρχει μέτρηση σε πραγματική χρήση → +15% (εκτίμηση). Οι κλήσεις «repair» είναι ήδη μέσα στα μετρημένα.
# ---------- Κόστος έρευνας ανά τύπο (GPT-6 προεπιλογές, ΧΕΙΡΟΤΕΡΗ επιτρεπτή: max ερωτήσεις, όλες οι αναζητήσεις φρέσκες, σχεδιασμός από το AI)
T = {'quick': (5, 2), 'basic': (10, 2), 'plus': (20, 4), 'deep': (50, 8), 'strategic': (100, 12)}
CRED = {'quick': None, 'basic': 1, 'plus': 3, 'deep': 8, 'strategic': 20}
def research(t):
    q, s = T[t]
    c = {
      'Σχεδιασμός ερωτηματολογίου (sol)': M['design_sol_10q'] / 10 * q,
      'Εκτιμήσεις ×3 (luna)': M['est_luna_x3_8q'] / 8 * q * SAFETY,
      'Έλεγχος ποιότητας (sol)': M['qc_sol_7q'] / 7 * q * 1.4,
      'Πλαίσιο/βιβλιοθήκη/επίσημα (luna)': 0.004,
      'Αναζητήσεις ίντερνετ (luna)': M['search_luna'] * s,
      'Insights (luna)': 0.002 + M['insights_luna_39q'] / 39 * q,
    }
    return c
def advisor_report(q):   # sol ≈ 4.1 (μετρημένο 39 ερωτ. sol 0,075 vs 4.1 0,0755) → καμπύλη legacy 10q 0,04 / 39q 0,075 / 100q 0,13
    pts = [(10, .04), (39, .075), (100, .13)]
    for (a, x), (b, y) in zip(pts, pts[1:]):
        if q <= b: return x + (y - x) * (max(q, a) - a) / (b - a)
    return .13
F = {  # λειτουργίες AI (ανά χρήση)
 'Μήνυμα Advisor (luna)': M['advisor_msg_luna'] * 2,   # ×2: μεγαλύτερο πλαίσιο σε μεγάλες έρευνες
 'Μήνυμα σε Synthetic Persona (luna none)': 0.0005,
 'Νέο συνθετικό πρόσωπο + φωτογραφία': M['photo_flare'] + 0.002,
 'Συγκριτική ανάλυση (sol)': 0.05,
 'Strategic Intelligence έως 10 έρευνες (astra)': 1.00,   # μετρημένο 0,345$ για 2 έρευνες → συντηρητικά 1$ για 10
 'Executive report (astra)': 0.35,
}
rows_types = {}
for t in T:
    c = research(t); base = sum(c.values()); rows_types[t] = dict(parts=c, base=base, with_fail=base * (1 + FAIL), report=advisor_report(T[t][0]))
# ---------- Πακέτα: μέγιστη επιτρεπτή χρήση (μηνιαία για συνδρομές, ανά αγορά για προπληρωμένα)
def rc(t): return rows_types[t]['with_fail']
def rep(t): return rows_types[t]['report'] * (1 + FAIL)
msg = F['Μήνυμα Advisor (luna)'] * (1 + FAIL); pcost = F['Νέο συνθετικό πρόσωπο + φωτογραφία'] * (1 + FAIL)
P = {}
P['one'] = dict(price=9, fam='prepaid', max=rc('quick') + 0.002, items='1 Quick (5 ερωτ.) + εισαγωγικά Insights')
P['explore'] = dict(price=29, fam='prepaid', max=4 * rc('basic'), items='4 Basic')
P['launch'] = dict(price=39, fam='prepaid', max=3 * rc('basic') + rc('plus') + rep('plus') + 3 * msg, items='3 Basic + 1 Plus + έκθεση Advisor + 3 μηνύματα')
P['growth'] = dict(price=79, fam='prepaid', max=6 * rc('basic') + 3 * rc('plus') + 3 * rep('plus') + 15 * msg, items='6 Basic + 3 Plus + 3 εκθέσεις + 15 μηνύματα (Α/Β = χρήση δικαιωμάτων)')
def sub(credits, msgs, personas=0, comps=0, strat=0, execs=0):
    worst_credit = max(rc(t) / CRED[t] + rep(t) / CRED[t] for t in ['basic'])
    return credits * worst_credit + msgs * msg + personas * pcost + comps * F['Συγκριτική ανάλυση (sol)'] * (1 + FAIL) + strat * F['Strategic Intelligence έως 10 έρευνες (astra)'] * (1 + FAIL) + execs * F['Executive report (astra)'] * (1 + FAIL)
P['starter'] = dict(price={'month': 99, 'semester': 535, 'year': 950}, fam='sub', max=sub(30, 30), items='30 credits όλα σε Basic με έκθεση Advisor + 30 μηνύματα')
P['pro'] = dict(price={'month': 290, 'semester': 1566, 'year': 2784}, fam='sub', max=sub(100, 100, 20, 3), items='100 credits σε Basic + εκθέσεις + 100 μηνύματα + 20 νέα πρόσωπα + 3 συγκρίσεις')
P['business'] = dict(price={'month': 499, 'semester': 2695, 'year': 4790}, fam='sub', max=sub(200, 250, 60, 3, 10, 10), items='200 credits σε Basic + εκθέσεις + 250 μηνύματα + 60 πρόσωπα + 3 συγκρίσεις + 10 Strategic Intelligence + 10 executive')
P['extra'] = dict(price=45, fam='prepaid', max=10 * (rc('basic') + rep('basic')), items='10 credits σε Basic με έκθεση')
# Τυπική χρήση (ΥΠΟΘΕΣΗ, όχι μέτρηση): 50% των παροχών, μείγμα credits 50% Basic / 50% Plus
def typical(k):
    if k in ('starter', 'pro', 'business'):
        cr = {'starter': 30, 'pro': 100, 'business': 200}[k] * .5
        mix = .5 * (rc('basic') + rep('basic')) + .5 * (rc('plus') + rep('plus')) / 3
        extra = {'starter': 15 * msg, 'pro': 50 * msg + 10 * pcost + 1.5 * .05, 'business': 125 * msg + 30 * pcost + 1.5 * .05 + 5 * 1.15 + 5 * .4}[k]
        return cr * mix + extra
    return P[k]['max'] * .7
VAT = 1.24
FEES = {'early': dict(pct=.04 + .015, sub=.005, fix=.40, label='Polar Early Member: 4% + 0,40 + 1,5% κάρτα εκτός ΗΠΑ (+0,5% συνδρομές)'),
        'starter': dict(pct=.05 + .015, sub=0, fix=.50, label='Polar Starter (νέος οργανισμός): 5% + 0,50 + 1,5% κάρτα εκτός ΗΠΑ')}
MONTHS = {'month': 1, 'semester': 6, 'year': 12}
out = []
for k, p in P.items():
    if p['fam'] == 'prepaid':
        periods = [('once', p['price'], 1)]
    else:
        periods = [(per, p['price'][per], MONTHS[per]) for per in ('month', 'semester', 'year')]
    for per, price, months in periods:
        r = dict(plan=k, period=per, price=price, months=months)
        r['net_month'] = price / VAT / months
        for fk, f in FEES.items():
            fee = price * (f['pct'] + (f['sub'] if p['fam'] == 'sub' else 0)) + f['fix']
            r[f'fee_{fk}'] = fee / months
        r['ai_max'] = p['max']; r['ai_typ'] = typical(k)
        for fk in FEES:
            for u in ('max', 'typ'):
                contrib = r['net_month'] - r[f'fee_{fk}'] - r[f'ai_{u}']
                r[f'm_{u}_{fk}'] = contrib / r['net_month']
                r[f'c_{u}_{fk}'] = contrib
        out.append(r)
json.dump(dict(types=rows_types, F=F, plans={k: dict(items=v['items'], max=v['max']) for k, v in P.items()}, rows=out, M=M, SAFETY=SAFETY, FAIL=FAIL), open('/tmp/fin/result.json', 'w'), ensure_ascii=False, indent=1)
print('ΤΥΠΟΙ'); [print(f"{t:10s} βάση {v['base']:.3f}$ · με αποτυχίες {v['with_fail']:.3f}$ · ανά credit {v['with_fail']/CRED[t] if CRED[t] else 0:.3f} · έκθεση {v['report']:.3f}") for t, v in rows_types.items()]
print('ΠΑΚΕΤΑ'); [print(f"{r['plan']:9s} {r['period']:8s} {r['price']:5d}€ καθαρά/μ {r['net_month']:7.2f} fee(early) {r['fee_early']:5.2f} fee(st) {r['fee_starter']:5.2f} AI max {r['ai_max']:6.2f} typ {r['ai_typ']:5.2f} | περιθ. max {r['m_max_early']*100:4.1f}%/{r['m_max_starter']*100:4.1f}% typ {r['m_typ_early']*100:4.1f}%/{r['m_typ_starter']*100:4.1f}%") for r in out]
