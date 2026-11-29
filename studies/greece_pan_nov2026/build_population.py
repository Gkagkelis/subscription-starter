"""1.000 συνθετικά πρόσωπα 17+ (Π1) και πιθανότητες «πραγματικής» ψήφου 2023 ανά πρόσωπο (Π2, πριν από τον κανόνα ×2).
Πηγές: sources/population/ (Eurostat/ΕΛΣΤΑΤ, Υπ. Εσωτερικών, κοινό exit poll 2023). Κάθε πρόσωπο βάρος 1.
  python3 -I studies/greece_pan_nov2026/build_population.py
"""
import csv, json, os
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda *a: os.path.join(HERE, 'sources', 'population', *a)
OUT = os.path.join(HERE, 'run')
SEED = 20261129
N = 1000
AGES = ['17-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75+']
AGE_LAB = dict(zip(AGES, ['17–24 ετών', '25–34 ετών', '35–44 ετών', '45–54 ετών', '55–64 ετών', '65–74 ετών', '75 ετών και άνω']))
REG = {'EL30': 'Αττική', 'EL52': 'Κεντρική Μακεδονία', 'EL53': 'Δυτική Μακεδονία', 'EL51': 'Ανατολική Μακεδονία και Θράκη', 'EL54': 'Ήπειρος',
       'EL61': 'Θεσσαλία', 'EL64': 'Στερεά Ελλάδα', 'EL63': 'Δυτική Ελλάδα', 'EL65': 'Πελοπόννησος', 'EL62': 'Ιόνια Νησιά',
       'EL41': 'Βόρειο Αιγαίο', 'EL42': 'Νότιο Αιγαίο', 'EL43': 'Κρήτη'}
SEX = {'M': 'Άνδρας', 'F': 'Γυναίκα'}
EDU = {'ED0-2': 'Έως Γυμνάσιο (Δημοτικό ή Γυμνάσιο)', 'ED3-4': 'Λύκειο / ΕΠΑΛ ή ΙΕΚ / ΣΑΕΚ', 'ED5-8': 'ΑΕΙ / ΤΕΙ ή μεταπτυχιακό'}
URB = {'DEG1': 'Μεγάλο αστικό κέντρο', 'DEG2': 'Μικρή ή μεσαία πόλη (μαζί με κωμοπόλεις)', 'DEG3': 'Χωριό / Αγροτική περιοχή'}
RECALL_PARTIES = {'ND': 'Νέα Δημοκρατία', 'SYRIZA': 'ΣΥΡΙΖΑ', 'PASOK_KINAL': 'ΠΑΣΟΚ – ΚΙΝΑΛ', 'KKE': 'ΚΚΕ', 'SPARTIATES': 'Σπαρτιάτες',
                  'EL': 'Ελληνική Λύση', 'NIKI': 'ΝΙΚΗ', 'PLEFSI': 'Πλεύση Ελευθερίας', 'MERA25': 'ΜέΡΑ25'}
RES_ADULTS_2023 = 8798605  # register_vs_population.csv (Eurostat, κάτοικοι 17+ 2023)
NO_RIGHT_SHARE_17_24 = (3 + 5 / 12) / 8   # 17,18,19 και 5/12 των 20 ετών δεν είχαν 17 στις 25/6/2023 (ομοιόμορφες ηλικίες — S)


def rd(f):
    return list(csv.DictReader(open(P(f), encoding='utf-8')))


def lr_alloc(weights, n):
    """Κατανομή μεγαλύτερου υπολοίπου."""
    keys = list(weights); w = np.array([weights[k] for k in keys], float); q = w / w.sum() * n
    base = np.floor(q).astype(int); rem = n - base.sum()
    for i in np.argsort(-(q - base))[:rem]:
        base[i] += 1
    return dict(zip(keys, base))


def main():
    rng = np.random.default_rng(SEED)
    pop = {(r['geo'], r['sex'], r['age_group']): float(r['population_2025_01_01']) for r in rd('pop_region_sex_age_2025.csv') if r['age_group'] in AGES and r['sex'] in SEX and r['geo'] in REG}
    alloc = lr_alloc(pop, N)
    edu = defaultdict(dict)
    for r in rd('edu_sex_age_region.csv'):
        if r['isced'] in EDU and r['persons']:
            edu[(r['geo'], r['sex'], r['age_group'])][r['isced']] = float(r['persons'])
    act = defaultdict(dict)
    for r in rd('activity_census2021_region_sex_age.csv'):
        act[(r['geo'], r['sex'], r['age_group'])][r['status_code']] = float(r['persons'])
    emp = defaultdict(lambda: defaultdict(float))   # (geo,sex,age) -> κατηγορία απασχολούμενου
    for r in rd('emp_status_sector_census2021.csv'):
        k = (r['geo'], r['sex'], r['age_group']); v = float(r['persons'] or 0)
        if r['nace_group'] == 'TOTAL':
            emp[k]['TOT_' + r['emp_status']] += v
        elif r['nace_group'] == 'A_agriculture':
            emp[k]['AGR'] += v
        elif r['nace_group'].startswith('O-Q') and r['emp_status'] == 'SAL':
            emp[k]['PUBQ'] += v
    urb = defaultdict(dict)
    for r in rd('degurba_region.csv'):
        if r['deg_urb'] in URB and r['value']:
            urb[r['geo']][r['deg_urb']] = float(r['value'])
    # --- εκλογές 2023 ανά περιφέρεια ---
    reg23 = {r['geo']: r for r in rd('v2023b_region_results.csv') if r['geo'] in REG}
    adults_reg = defaultdict(float)
    for (g, s, a), v in pop.items():
        adults_reg[g] += v
    scale = RES_ADULTS_2023 / sum(adults_reg.values())
    # λόγοι ηλικίας/φύλου από το κοινό exit poll (capital.gr/Eteron, ίδιοι αριθμοί), όριο [0.5, 2]
    xp = defaultdict(dict)
    for r in csv.DictReader(open(P('recall2023_by_age_sex.csv'), encoding='utf-8')):
        if 'capital.gr' in r['source'] and r['party'] in RECALL_PARTIES:
            xp[(r['breakdown'], r['breakdown_value'])][r['party']] = float(r['pct'])
    nat = {k: sum(float(reg23[g][k]) for g in reg23) for k in RECALL_PARTIES}
    natv = sum(float(reg23[g]['valid']) for g in reg23)
    natp = {k: 100 * v / natv for k, v in nat.items()}
    age_xp = {'17-24': '17-24', '25-34': '25-34', '35-44': '35-54', '45-54': '35-54', '55-64': '55+', '65-74': '55+', '75+': '55+'}

    def recall_probs(g, s, a):
        r = reg23[g]; reg_ad = adults_reg[g] * scale
        voted = float(r['voted']); turnout = min(voted / reg_ad, 1.0)
        valid = float(r['valid']); bi = float(r['blank']) + float(r['invalid'])
        parties = {}
        for k, lab in RECALL_PARTIES.items():
            f = 1.0
            for key in (('age', age_xp[a]), ('sex', s)):
                m = xp.get(key, {}).get(k)
                if m:
                    f *= min(max(m / natp[k], 0.5), 2.0)
            parties[lab] = float(r[k]) / valid * f
        other = 1 - sum(float(r[k]) for k in RECALL_PARTIES) / valid
        parties['Άλλο κόμμα'] = other
        t = sum(parties.values())
        out = {k: v / t * (valid / voted) * turnout for k, v in parties.items()}
        out['Λευκό / Άκυρο'] = bi / voted * turnout
        out['Δεν ψήφισα'] = 1 - turnout
        return out

    persons = []
    for (g, s, a), n in alloc.items():
        for _ in range(n):
            pid = f'GR{len(persons) + 1:04d}'
            e = edu.get((g, s, a)) or {'ED3-4': 1}
            ek = list(e); ed = ek[rng.choice(len(ek), p=np.array([e[k] for k in ek]) / sum(e.values()))]
            ac = act[(g, s, a)]
            ak = [k for k in ac if ac[k] > 0]
            st = ak[rng.choice(len(ak), p=np.array([ac[k] for k in ak]) / sum(ac[k] for k in ak))]
            if st == 'EMP':
                m = emp[(g, s, a)]
                sal, sel_s, sel_ns = m['TOT_SAL'], m['TOT_SELF_S'], m['TOT_SELF_NS'] + m['TOT_CFAM_COOP']
                agr = min(m['AGR'], sel_ns)   # αγρότες: αυτοαπασχολούμενοι του τομέα Α (προσέγγιση — S)
                pubq = m['PUBQ']              # μισθωτοί δημόσιας διοίκησης/παιδείας/υγείας (προσέγγιση δημοσίου — S)
                opts = {'Δημόσιος υπάλληλος': pubq, 'Ιδιωτικός υπάλληλος': max(sal - pubq, 0), 'Επιχειρηματίας': sel_s,
                        'Αγρότης / Κτηνοτρόφος': agr, 'Ελεύθερος επαγγελματίας': max(sel_ns - agr, 0)}
            else:
                opts = {{'UNE': 'Άνεργος', 'EDUC': 'Φοιτητής / Μαθητής', 'INC': 'Συνταξιούχος', 'INAC_OTH': 'Οικιακά'}[st]: 1}
            ok = list(opts); w = np.array([opts[k] for k in ok], float)
            occ = ok[rng.choice(len(ok), p=w / w.sum())] if w.sum() > 0 else 'Ιδιωτικός υπάλληλος'
            u = urb[g]; uk = list(u); uw = np.array([u[k] for k in uk])
            dg = uk[rng.choice(len(uk), p=uw / uw.sum())]
            rp = recall_probs(g, s, a)
            no_right = NO_RIGHT_SHARE_17_24 if a == '17-24' else 0.0
            rp = {k: v * (1 - no_right) for k, v in rp.items()}; rp['Δεν είχα δικαίωμα ψήφου'] = no_right
            persons.append(dict(pid=pid, geo=g, region=REG[g], sex=s, sex_lab=SEX[s], age=a, age_lab=AGE_LAB[a], edu=ed, edu_lab=EDU[ed],
                                occ=occ, degurba=dg, urb_lab=URB[dg], recall_true=rp))
    os.makedirs(OUT, exist_ok=True)
    json.dump(persons, open(os.path.join(OUT, 'population_1000.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    # έλεγχος
    tot = defaultdict(float)
    for p in persons:
        for k, v in p['recall_true'].items():
            tot[k] += v / N
    print({k: round(100 * v, 1) for k, v in sorted(tot.items(), key=lambda x: -x[1])})
    for key in ('region', 'sex_lab', 'age_lab', 'edu_lab', 'occ', 'urb_lab'):
        c = defaultdict(int)
        for p in persons:
            c[p[key]] += 1
        print(key, dict(sorted(c.items(), key=lambda x: -x[1])))


if __name__ == '__main__':
    main()
