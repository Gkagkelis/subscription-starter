"""Στάδιο 2: ερωτήσεις κλίματος από πραγματικές μετρήσεις (E), πριν από την AI persona, ώστε η AI persona να βλέπει ήδη δοσμένες
πραγματικές απαντήσεις. Όπου η μέτρηση έχει χοντρή κλίμακα (θετικά/αρνητικά), εδώ μπαίνει η κατεύθυνση (E) και η AI persona
διαλέγει μόνο τη βαθμίδα μέσα σε αυτήν (A).
Δότες: Opinion Poll/Action24 Νοε. 2026 ανά ψήφο Ευρωεκλογών 2024 (υποκατάστατο ψήφου 2023)· σύνολα Metron Νοε. 2026· EU-SILC 2025.
  python3 -I studies/greece_pan_nov2026/run_stage2.py
"""
import csv, json, os, sys
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import engine as E  # noqa: E402

RUN = os.path.join(HERE, 'run')
rng = np.random.default_rng(20261201)
DK = 'Δεν γνωρίζω / Δεν απαντώ'
EU = {'Νέα Δημοκρατία': 'Ν.Δ.', 'ΣΥΡΙΖΑ': 'ΣΥΡΙΖΑ', 'ΠΑΣΟΚ – ΚΙΝΑΛ': 'ΠΑΣΟΚ', 'ΚΚΕ': 'ΚΚΕ', 'Ελληνική Λύση': 'ΕΛΛΗΝΙΚΗ ΛΥΣΗ',
      'Πλεύση Ελευθερίας': 'ΠΛΕΥΣΗ ΕΛΕΥΘΕΡΙΑΣ', 'ΝΙΚΗ': 'ΝΙΚΗ', 'ΜέΡΑ25': 'ΜΕΡΑ25'}
OP = 'OPINIONPOLL_ACTION24_2026_11'


def c10(a):
    s = E.strip_acc(a); return 'Σωστή' if 'ΣΩΣΤΗ' in s else 'Λάθος' if 'ΛΑΘΟΣ' in s else DK


def c11(a):
    s = E.strip_acc(a); return 'Θετική' if s.startswith('ΘΕΤΙΚ') else 'Αρνητική' if 'ΑΡΝΗΤΙΚ' in s else DK


def c16(a):
    s = E.strip_acc(a)
    return 'Αυτοδύναμη κυβέρνηση ενός κόμματος' if 'ΑΥΤΟΔΥΝΑΜ' in s else 'Κυβέρνηση συνεργασίας κομμάτων' if 'ΣΥΝΕΡΓΑΣ' in s else DK


def c18(a):
    s = E.strip_acc(a)
    return 'Βελτίωση' if 'ΒΕΛΤΙΩ' in s else 'Παραμένει ίδια' if 'ΙΔΙΑ' in s else 'Χειροτέρευση' if 'ΕΠΙΔΕΙΝ' in s else DK


NAMES = {'ΜΗΤΣΟΤΑΚ': 'Κυριάκος Μητσοτάκης', 'ΤΣΙΠΡΑ': 'Αλέξης Τσίπρας', 'ΑΝΔΡΟΥΛΑΚ': 'Νίκος Ανδρουλάκης', 'ΚΩΝΣΤΑΝΤΟΠΟΥΛ': 'Ζωή Κωνσταντοπούλου',
         'ΒΕΛΟΠΟΥΛ': 'Κυριάκος Βελόπουλος', 'ΚΟΥΤΣΟΥΜΠ': 'Δημήτρης Κουτσούμπας', 'ΚΑΡΥΣΤΙΑΝ': 'Μαρία Καρυστιανού', 'ΛΑΤΙΝΟΠΟΥΛ': 'Αφροδίτη Λατινοπούλου',
         'ΒΑΡΟΥΦΑΚ': 'Γιάνης Βαρουφάκης', 'ΚΑΣΣΕΛΑΚ': 'Στέφανος Κασσελάκης', 'ΣΑΚΕΛ': 'Γαβριήλ Σακελλαρίδης', 'ΝΑΤΣΙΟ': 'Δημήτρης Νατσιός',
         'ΣΑΜΑΡΑ': 'Αντώνης Σαμαράς', 'ΚΑΣΣΙΔΙΑΡ': 'Ηλίας Κασιδιάρης', 'ΚΑΣΙΔΙΑΡ': 'Ηλίας Κασιδιάρης'}


def c14(a):
    s = E.strip_acc(a)
    for k, v in NAMES.items():
        if k in s:
            return v
    return 'Κανέναν' if s.startswith('ΚΑΝΕΝ') else DK if 'ΔΓ' in s else 'Άλλο πρόσωπο'


def c15(a):
    s = E.strip_acc(a)
    if 'ΔΓ' in s:
        return DK
    p = E.norm_party(a)
    return p if p and p not in ('Άλλο κόμμα', 'Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω') else None


def tables(rows, qid, src, coarse):
    """{'TOTAL' ή ψήφος ΕΕ2024: {κατηγορία: p}}"""
    out = defaultdict(lambda: defaultdict(float))
    for r in rows:
        if r['question_id'] != qid or r['source_id'] != src:
            continue
        if r['breakdown'] == 'total':
            key = 'TOTAL'
        elif r['breakdown'] == 'other' and r['breakdown_value'].startswith('Ψήφος Ευρωεκλογών 2024: '):
            key = r['breakdown_value'].split(': ', 1)[1]
        else:
            continue
        k = coarse(r['answer'])
        if k is None:
            continue
        try:
            out[key][k] += float(r['pct'])
        except ValueError:
            pass
    return {k: E._norm(dict(v)) for k, v in out.items() if sum(v.values()) > 0}


def main():
    rows = list(csv.DictReader(open(os.path.join(HERE, 'sources', 'climate', 'climate_xt.csv'), encoding='utf-8')))
    T = {
        'Q10c': (tables(rows, 'Q10', 'METRON_FORUM_2026_11', c10), 'Metron Νοε. 2026 (σύνολο)'),
        'Q11c': (tables(rows, 'Q11', OP, c11), 'Opinion Poll Νοε. 2026, ανά ψήφο ΕΕ2024 (αξιολόγηση κυβέρνησης — υποκατάστατο ικανοποίησης)'),
        'Q14': (tables(rows, 'Q14', OP, c14), 'Opinion Poll Νοε. 2026, ανά ψήφο ΕΕ2024'),
        'Q15': (tables(rows, 'Q15', OP, c15), 'Opinion Poll Νοε. 2026 (σύνολο)'),
        'Q16': (tables(rows, 'Q16', OP, c16), 'Opinion Poll Νοε. 2026, ανά ψήφο ΕΕ2024'),
        'Q18c': (tables(rows, 'Q18', OP, c18), 'Opinion Poll Νοε. 2026, ανά ψήφο ΕΕ2024 (προσωπική οικονομική κατάσταση)'),
    }
    # EU-SILC 2025 HS120 (νοικοκυριά, Ελλάδα): μεγάλη δυσκολία → Πολύ δύσκολα· δυσκολία + κάποια δυσκολία → Αρκετά δύσκολα·
    # αρκετά εύκολα → Αρκετά εύκολα· εύκολα + πολύ εύκολα → Πολύ εύκολα (σύμπτυξη 6→4 βαθμίδων, δηλώνεται)
    silc = {r['answer']: float(r['pct']) for r in rows if r['source_id'] == 'EUROSTAT_SILC_ILC_MDES09_2025' and r['breakdown'] == 'total'}
    q26 = E._norm({'Πολύ δύσκολα': silc['Great'], 'Αρκετά δύσκολα': silc['Difficult'] + silc['Some'], 'Αρκετά εύκολα': silc['Fairly easy'],
                   'Πολύ εύκολα': silc['Easy'] + silc['Very easy']})
    st = json.load(open(os.path.join(RUN, 'stage1.json'), encoding='utf-8'))
    for r in st:
        key = EU.get(r['Q7'], 'TOTAL')
        for q, (tab, _) in T.items():
            d = tab.get(key) or tab['TOTAL']
            r[q] = E.draw(d, rng)
            r['cls'][q] = 'E'
        r['Q26'] = E.draw(q26, rng); r['cls']['Q26'] = 'E'
    json.dump(st, open(os.path.join(RUN, 'stage2.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    meta = {q: dict(source=s, tables=tab) for q, (tab, s) in T.items()}
    meta['Q26'] = dict(source='Eurostat EU-SILC 2025 ilc_mdes09 (HS120), σύμπτυξη 6→4', tables={'TOTAL': q26})
    json.dump(meta, open(os.path.join(RUN, 'stage2_donors.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for q in list(T) + ['Q26']:
        c = defaultdict(int)
        for r in st:
            c[r[q]] += 1
        print(q, dict(sorted(c.items(), key=lambda x: -x[1])))


if __name__ == '__main__':
    main()
