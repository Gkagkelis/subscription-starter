"""Τεκμηρίωση ανά ερώτηση (εκτός από την πρόθεση ψήφου) → run/evidence.json.

Κάθε κατανομή προέρχεται από αρχείο των βοηθών με URL ανά τιμή (sources/*). Κατηγορίες:
  E  ισπανική πηγή, ίδιος πληθυσμός, ισοδύναμη ερώτηση, πεδίο < 3 ετών
  S  αντιστοίχιση κλίμακας/διατύπωσης ή γνωστή μεροληψία δείγματος που δεν διορθώνεται
  NA καμία βάση → η ερώτηση δεν εκτιμάται
Σημείωση: το CIS δεν σταθμίζει με ανάκληση ψήφου· στο 3587 οι ψηφοφόροι δηλώνουν PSOE 39,8% / PP 20,4% έναντι
πραγματικού 31,7% / 33,1% (2023). Γι' αυτό οι κομματικά φορτισμένες ερωτήσεις από απλά περιθώρια του CIS μπαίνουν S.
"""
import csv, json, math, os
from collections import defaultdict

ROOT = os.path.dirname(os.path.abspath(__file__))
S = os.path.join(ROOT, 'sources')
CIS = list(csv.DictReader(open(os.path.join(S, 'cis', 'cis_marginals.csv'), encoding='utf-8')))
OTH = list(csv.DictReader(open(os.path.join(S, 'other', 'marginals.csv'), encoding='utf-8')))
U3584 = 'https://www.cis.es/documents/d/guest/es3584mar_A-pdf'
U3587 = 'https://www.cis.es/documents/d/guest/es3587mar_A-pdf'


def num(v):
    import re
    m = re.match(r'\s*(-?[0-9]+(?:[.,][0-9]+)?)', str(v))
    return float(m.group(1).replace(',', '.')) if m else 0.0


def cis(key, est):
    return [r for r in CIS if r['key'] == key and r['estudio'].startswith(est)]


def pct(rows, startswith):
    for r in rows:
        if r['category'].startswith(startswith):
            return float(r['pct'])
    raise KeyError(startswith)


def betabin(mean, sd, n=10):
    """Κατανομή 1..n με μέση τιμή/τυπική απόκλιση (beta-binomial, μέθοδος ροπών). Παραδοχή S."""
    m = (mean - 1) / (n - 1)
    v = (sd / (n - 1)) ** 2
    v = min(v, m * (1 - m) * 0.98)
    k = m * (1 - m) / v - 1
    a, b = m * k, (1 - m) * k
    N = n - 1
    lg = math.lgamma
    p = [math.exp(lg(N + 1) - lg(x + 1) - lg(N - x + 1) + lg(x + a) + lg(N - x + b) - lg(N + a + b) + lg(a + b) - lg(a) - lg(b)) for x in range(n)]
    s = sum(p)
    return [x / s for x in p]


ev = {}

# Ε1 κατεύθυνση χώρας — Eurobarometer 105 (άνοιξη 2026), Ισπανία
d1 = {r['category']: float(r['value']) for r in OTH if 'Eurobarometer' in r['source'] and r['item_code'] == 'D73.1'}
if d1:
    m = {}
    for k, v in d1.items():
        kl = k.lower()
        if 'right' in kl: m['Προς τη σωστή κατεύθυνση'] = v
        elif 'wrong' in kl: m['Προς τη λάθος κατεύθυνση'] = v
        elif 'neither' in kl: m['Ούτε προς τη μία ούτε προς την άλλη'] = v
        elif 'know' in kl or 'dk' in kl: m['Δεν γνωρίζω / Δεν απαντώ'] = v
    ev['E1'] = dict(cls='E', dist=m, source='Standard Eurobarometer 105 (άνοιξη 2026), Ισπανία — δεδομένα από αντίγραφο του παραρτήματος (cibum.gr), όχι από την επίσημη σελίδα',
                    note='Ίδια ερώτηση και κατηγορίες· πεδίο Μάρτιος–Απρίλιος 2026.')

# Ε2 οικονομία Ισπανίας — CIS 3587 P5 (το «regular» δεν διαβάζεται στο CIS· εδώ η μεσαία επιλογή προσφέρεται → S)
r = cis('econ_spain', '3587')
ev['E2'] = dict(cls='S', source=f'CIS 3587 Barómetro noviembre 2026 (10–17/11, n=8.034), P5 — {U3587}',
                note='Το CIS δεν διαβάζει μεσαία επιλογή («regular» αυθόρμητα 5,4%)· το ερωτηματολόγιο την προσφέρει → αντιστοίχιση κλίμακας.',
                dist={'Πολύ καλή': pct(r, 'Muy buena'), 'Αρκετά καλή': pct(r, 'Buena'), 'Ούτε καλή ούτε κακή': pct(r, '(NO LEER) Regular'),
                      'Αρκετά κακή': pct(r, 'Mala'), 'Πολύ κακή': pct(r, 'Muy mala'), 'ΔΓ/ΔΑ': pct(r, 'N.S.') + pct(r, 'N.C.')})

# Ε6 πιθανότητα ψήφου 0–10 — CIS 3584 P2 (ίδια κλίμακα)
r = cis('vote_probability', '3584')
d6 = {}
for x in r:
    c = x['category'].split(' ')[0]
    if c.isdigit():
        d6[c] = float(x['pct'])
ev['E6'] = dict(cls='E', dist=d6, source=f'CIS 3584 Preelectoral (7–30/10/2026, n=45.074), P2 — {U3584}',
                note='Ίδια κλίμακα 0–10. Οι προεκλογικές έρευνες υπερεκτιμούν συστηματικά τη συμμετοχή.')

# Ε9 δεύτερη επιλογή — CIS 3587 P11R (βάση: δηλώνουν κόμμα)
r = cis('second_option', '3587')
mp = {'PSOE': 'PSOE', 'PP': 'Partido Popular (PP)', 'VOX': 'Vox', 'Frente Amplio': 'Sumar', 'Podemos': 'Podemos', 'ERC': 'ERC', 'Junts': 'Junts',
      'EH Bildu': 'EH Bildu', 'EAJ-PNV': 'PNV', 'BNG': 'BNG', 'Se Acabó la Fiesta': 'SALF'}
d9 = defaultdict(float)
for x in r:
    c, v = x['category'], float(x['pct'])
    k = next((mp[p] for p in mp if c.startswith(p)), None)
    if k: d9[k] += v
    elif c.startswith('(NO LEER) No votaría a ningún') or c.startswith('No votaría') or c.startswith('En blanco') or c.startswith('Voto nulo'): d9['Κανένα άλλο'] += v
    elif c.startswith('N.S.') or c.startswith('N.C.'): d9['ΔΓ/ΔΑ'] += v
    else: d9['Άλλο κόμμα'] += v
ev['E9'] = dict(cls='S', dist=dict(d9), source=f'CIS 3587 P11R — {U3587}',
                note='Αυθόρμητη απάντηση στο CIS· μη σταθμισμένο δείγμα με απόκλιση ανάκλησης υπέρ PSOE. Η δεύτερη επιλογή κληρώνεται ανεξάρτητα από την πρώτη (αφαιρείται μόνο η ίδια).')

# Ε10 βασικός λόγος — CIS 3584 P8 (πρώτη θέση)· διαφορετικές κατηγορίες → S
r = cis('vote_reason', '3584')
def first(prefix):
    return sum(float(x['pct']) for x in r if x['category'].startswith(prefix) and 'Primer' in x['category'])
d10 = {'Ο αρχηγός του': first('El/la candidato'), 'Η ιδεολογική μου ταύτιση': first('El partido que mejor representa'),
       'Οι προγραμματικές του θέσεις': first('Por el programa') + first('El partido que está más capacitado'),
       'Η αποτροπή της επικράτησης άλλου κόμματος': first('Intentar evitar'), 'Η ανάγκη αλλαγής κυβέρνησης': first('Se necesita un cambio'),
       'Άλλος λόγος': first('Su capacidad de acuerdo') + first('Siempre ha votado') + first('La campaña') + first('La situación económica') + first('Por ejercer') + first('Intentar que pueda') + first('Votará por el menos') + first('Otra respuesta'),
       'ΔΓ/ΔΑ': first('Ninguna') + first('N.S.') + first('N.C.')}
ev['E10'] = dict(cls='S', dist=d10, source=f'CIS 3584 P8 (πρώτη θέση) — {U3584}',
                 note='Οι κατηγορίες του CIS αντιστοιχίστηκαν στις κατηγορίες του ερωτηματολογίου («το πιο ικανό κόμμα» → προγραμματικές θέσεις)· οι «διατήρηση κυβέρνησης» και «εκπροσώπηση περιφέρειας» δεν υπάρχουν στο CIS.')

# Ε12 γνώμη για πρόσωπα — CIS 3584 P10 (1–10 μέσος, τ.α., % γνωρίζει) → 5 κατηγορίες (beta-binomial) = S
bins = [('Πολύ αρνητική', (1, 2)), ('Αρκετά αρνητική', (3, 4)), ('Ουδέτερη', (5, 6)), ('Αρκετά θετική', (7, 8)), ('Πολύ θετική', (9, 10))]
items = {}
for est, url in (('3584', U3584), ('3582', 'https://www.cis.es/documents/d/guest/es3582mar_A-pdf')):
    r = cis('leader_ratings', est)
    names = sorted({x['category'].split(' | ')[0] for x in r if ' | ' in x['category'] and 'Media' in x['category']})
    for nm in names:
        if nm in items:
            continue
        know = pct(r, nm + ' | Conoce'); mean = pct(r, nm + ' | Media'); sd = pct(r, nm + ' | Desviación')
        p = betabin(mean, sd)
        d = {lab: know * sum(p[v - 1] for v in range(lo, hi + 1)) for lab, (lo, hi) in bins}
        d['Δεν γνωρίζω το πρόσωπο'] = 100 - know
        items[nm] = dict(dist=d, est=est)
LEAD = {'Pedro Sánchez': 'Pedro Sánchez', 'Alberto Núñez Feijóo': 'Alberto Núñez Feijóo', 'Santiago Abascal': 'Santiago Abascal',
        'Yolanda Díaz': 'Yolanda Díaz', 'Irene Montero': 'Irene Montero', 'Gabriel Rufián': 'Gabriel Rufián'}
ev['E12'] = dict(cls='S', items={k: items[v]['dist'] for k, v in LEAD.items() if v in items},
                 source=f'CIS 3584 P10 (Sánchez, Feijóo, Abascal, Montero, Rufián) και CIS 3582 P20 (Yolanda Díaz, Οκτ. 2026) — {U3584}',
                 note='Το CIS μετρά 1–10 (μέσος, τ.α.)· μετατροπή σε 5 κατηγορίες με κατανομή beta-binomial (παραδοχή). Montero/Rufián: βάση ≈13.168 (προστέθηκαν 21/10). Belarra, Ayuso, Alvise Pérez: δεν βαθμολογούνται → μη εκτιμήσιμα.',
                 not_estimated_items=['Ione Belarra', 'Isabel Díaz Ayuso', 'Alvise Pérez'])

# Ε13 προτίμηση πρωθυπουργού — CIS 3587 P8R
r = [x for x in cis('preferred_president', '3587') if not x['category'].startswith('Sobre')]
d13 = {'Pedro Sánchez': pct(r, 'Pedro'), 'Alberto Núñez Feijóo': pct(r, 'Alberto'), 'Santiago Abascal': pct(r, 'Santiago'), 'Yolanda Díaz': pct(r, 'Yolanda'),
       'Άλλο πρόσωπο': sum(pct(r, k) for k in ('Ada', 'Gabriel', 'Alvise', 'Irene', 'Isabel', 'Otro')), 'Κανέναν': pct(r, 'Ninguno'), 'ΔΓ/ΔΑ': pct(r, 'N.S.') + pct(r, 'N.C.')}
ev['E13'] = dict(cls='S', dist=d13, source=f'CIS 3587 P8R — {U3587}',
                 note='Ίδια ερώτηση (αυθόρμητη), αλλά μη σταθμισμένο δείγμα με απόκλιση ανάκλησης υπέρ PSOE → πιθανή υπερεκτίμηση Sánchez.')

# Ε16/Ε17 προβλήματα — CIS 3587 P6R/P7R, πρώτη αναφορά (ανοιχτή ερώτηση, κωδικοποιημένη) = E
TR = {'La vivienda': 'Στέγαση', 'La crisis económica': 'Οικονομική κρίση / οικονομικά προβλήματα', 'Los problemas relacionados con la calidad del empleo': 'Ποιότητα της απασχόλησης',
      'La inmigración': 'Μετανάστευση', 'Los problemas políticos en general': 'Πολιτικά προβλήματα γενικά', 'La sanidad': 'Υγεία', 'El Gobierno y partidos': 'Η κυβέρνηση, κόμματα ή συγκεκριμένοι πολιτικοί',
      'El paro': 'Ανεργία', 'El mal comportamiento de los/as políticos/as': 'Κακή συμπεριφορά των πολιτικών', 'Los extremismos': 'Εξτρεμισμοί', 'La corrupción y el fraude': 'Διαφθορά και απάτη',
      'Los problemas relacionados con la juventud': 'Προβλήματα των νέων', 'La educación': 'Παιδεία', 'La inseguridad ciudadana': 'Ανασφάλεια / εγκληματικότητα', 'La crisis de valores': 'Κρίση αξιών',
      'Las desigualdades': 'Ανισότητες', 'Preocupación sobre la salud': 'Ανησυχία για την υγεία (δική μου/οικογένειας)', 'El cambio climático': 'Κλιματική αλλαγή', 'Las pensiones': 'Συντάξεις',
      'La subida de los impuestos': 'Αύξηση φόρων', 'Los problemas de índole social': 'Κοινωνικά προβλήματα', 'Las infraestructuras': 'Υποδομές'}
for qid, key in (('E16', 'problems_spain'), ('E17', 'problems_personal')):
    r = cis(key, '3587')
    d = defaultdict(float)
    for x in r:
        if 'Primer' not in x['category'] and '| =' not in x['category'] and not x['category'].endswith(('=',)):
            pass
        name, _, part = x['category'].partition(' | ')
        if not part.startswith('Primer'):
            continue
        lab = next((v for k, v in TR.items() if name.startswith(k)), None)
        if name.startswith(('N.S.', 'N.C.')):
            lab = 'ΔΓ/ΔΑ'
        elif name.startswith(('Ninguno', 'No tiene')):
            lab = 'Κανένα'
        d[lab or 'Άλλο'] += float(x['pct'])
    ev[qid] = dict(cls='E', dist=dict(d), source=f'CIS 3587 {"P6R" if qid == "E16" else "P7R"} (πρώτη αναφορά, αυθόρμητη) — {U3587}',
                   note='Ανοιχτή ερώτηση· το CIS κωδικοποιεί τις αυθόρμητες απαντήσεις· εδώ αποδίδονται οι κατηγορίες του CIS.')

# Ε20 κόμμα εμπιστοσύνης ανά ζήτημα: το CIS ρωτά μόνο γενικά «ποιο κόμμα είναι πιο ικανό» (P9R) → όχι ανά ζήτημα → NA
ev['E20'] = dict(cls='NA', note='Το CIS 3584 P9R ρωτά μόνο γενικά «ποιο κόμμα είναι πιο ικανό για τα προβλήματα της Ισπανίας» (PSOE 32,5 · PP 20,8 · Vox 12,0 · Κανένα 17,9)· όχι ανά ζήτημα. Παρουσιάζεται ως πλαίσιο.')

# Ε22 Αριστερά–Δεξιά: CIS 3584, κατανομή ιδεολογίας ΔΕΔΟΜΕΝΗΣ της πρόθεσης ψήφου (Bayes από τον πίνακα P3R × ιδεολογία)· 1–10 → 0–10 = S
X = list(csv.DictReader(open(os.path.join(S, 'cis', 'ideology_crosstab.csv'), encoding='utf-8')))
T2 = [x for x in X if x['table'].startswith('P3R')]
Ncol = {x['column']: num(x['value']) for x in T2 if x['row'] == '(N)'}
cols = [str(i) if i not in (1, 10) else ('1 Izquierda' if i == 1 else '10 Derecha') for i in range(1, 11)]
def ideo_given(rowname):
    w = []
    for c in cols:
        v = next((num(x['value']) for x in T2 if x['row'] == rowname and x['column'] == c), 0.0)
        w.append(v * Ncol.get(c, 0) / 100)
    s = sum(w)
    return [x / s for x in w] if s else None
def to_0_10(p10):
    out = [0.0] * 11
    for i, p in enumerate(p10):  # τιμή CIS i+1 → θέση (i)*10/9
        x = i * 10 / 9
        lo = int(math.floor(x)); hi = min(10, lo + 1); f = x - lo
        out[lo] += p * (1 - f); out[hi] += p * f
    return {str(k): v for k, v in enumerate(out)}
ROWS = {'PSOE': 'PSOE', 'Partido Popular (PP)': 'PP', 'Vox': 'VOX', 'Sumar': 'Frente Amplio (CHA-FA en Aragón y Comuns-FA en Cataluña)', 'Podemos': 'Podemos',
        'ERC': 'ERC', 'Junts': 'Junts', 'EH Bildu': 'EH Bildu', 'PNV': 'EAJ-PNV', 'BNG': 'BNG', 'SALF': 'Se Acabó la Fiesta', 'Άλλο κόμμα': 'Otro partido',
        'Λευκό': 'En blanco', 'Άκυρο': 'Voto nulo', 'Δεν θα ψηφίσω': 'No votaría', 'Δεν έχω αποφασίσει': 'No sabe todavía', 'Δεν επιθυμώ να απαντήσω': 'N.C.'}
cond = {}
for k, rn in ROWS.items():
    p = ideo_given(rn)
    if p:
        cond[k] = to_0_10(p)
tot = ideo_given('TOTAL') if any(x['row'] == 'TOTAL' for x in T2) else None
ev['E22'] = dict(cls='S', conditional_on='E7', cond=cond, source='CIS 3584, πίνακας «intención directa de voto por autoubicación ideológica» — https://www.cis.es/documents/d/guest/es3584vp_A-pdf',
                 note='Κατανομή ιδεολογίας δεδομένης της πρόθεσης ψήφου (Bayes από τον πίνακα του CIS). Η κλίμακα 1–10 του CIS μετατρέπεται γραμμικά σε 0–10 (παραδοχή). Όσοι δεν τοποθετούνται (ΔΓ/ΔΑ) εξαιρούνται από τον πίνακα.')

# Ε26 πηγές ενημέρωσης — CIS 3584 P1/P1a (δύο πρώτες αναφορές + πιο ακολουθούμενο δίκτυο) → S
r = cis('news_sources', '3584')
tv = pct(r, 'Televisión | TOTAL'); radio = pct(r, 'Radio | TOTAL'); press = pct(r, 'Prensa, en formato impreso o digital | TOTAL'); sm = pct(r, 'Redes sociales | TOTAL')
pers = next(float(x['pct']) for x in r if x['category'].startswith('Contactos personales') and 'TOTAL' in x['category']); none_ = next(float(x['pct']) for x in r if x['category'].startswith('(NO LEER) No se informa') and 'TOTAL' in x['category'])
net = {x['category'].split(' | ')[1][:5]: float(x['pct']) for x in r if x['category'].startswith('Red social más seguida')}
d26 = {'Τηλεόραση': tv, 'Ραδιόφωνο': radio, 'Εφημερίδες': press * 0.5, 'Ενημερωτικές ιστοσελίδες': press * 0.5,
       'Instagram': sm * net.get('Insta', 0) / 100, 'Facebook': sm * net.get('Faceb', 0) / 100, 'X': sm * net.get('Twitt', 0) / 100,
       'TikTok': sm * net.get('TikTo', 0) / 100, 'YouTube': sm * net.get('YouTu', 0) / 100, 'WhatsApp / Telegram': sm * (net.get('Whats', 0) + net.get('Teleg', 0)) / 100,
       'Φίλοι και οικογένεια': pers, 'Δεν ενημερώνομαι': none_}
ev['E26'] = dict(cls='S', type='multi', dist={k: v / 100 for k, v in d26.items()}, source=f'CIS 3584 P1/P1a — {U3584}',
                 note='Το CIS ζητά έως 2 μέσα και το «πιο ακολουθούμενο» δίκτυο· εδώ: ποσοστό αναφοράς ανά μέσο (έως 2) και κατανομή των κοινωνικών δικτύων με βάση το κύριο δίκτυο. Τύπος/ψηφιακός τύπος μοιράστηκε 50/50 σε εφημερίδες/ιστοσελίδες (παραδοχή). Podcasts, creators: δεν μετρώνται.')

# Μη εκτιμήσιμες (χωρίς ισπανική βάση με ισοδύναμη ερώτηση)
NA = {
    'E3': 'Το CIS δεν ρωτά σύγκριση με πέρσι (μόνο τρέχουσα προσωπική κατάσταση: καλή 66,0 / κακή 24,1)· ο Eurobarometer έχει προσδοκίες 12 μηνών, όχι αναδρομική σύγκριση.',
    'E4': 'Το CIS 3582/3584/3587 δεν περιέχει ερώτηση συναισθήματος για την πολιτική.',
    'E5': 'Το ενδιαφέρον για την πολιτική δεν περιλαμβάνεται στα CIS του Οκτ.–Νοε. 2026· τα στοιχεία του ESS δεν ήταν προσβάσιμα.',
    'E8': 'Το CIS δεν ρωτά βεβαιότητα επιλογής (μόνο «πότε αποφασίζει» και «θα ψήφιζε το ίδιο με το 2023»).',
    'E14': 'Η αξιολόγηση της κυβέρνησης δεν περιλαμβάνεται στα CIS του Οκτ.–Νοε. 2026.',
    'E15': 'Δεν υπάρχει ερώτηση προτίμησης τύπου κυβέρνησης στις διαθέσιμες έρευνες.',
    'E18': 'Δεν υπάρχει ερώτηση σημασίας ζητημάτων για την ψήφο με αυτή τη λίστα.',
    'E19': 'Δεν υπάρχει ερώτηση «ποια 3 ζητήματα επηρεάζουν την ψήφο».',
    'E21': 'Χωρίς ισπανικά στοιχεία ισοδύναμων προτάσεων (ESS 2023/24 μη προσβάσιμο χωρίς λογαριασμό).',
    'E23': 'Η ερώτηση ταυτότητας (Linz-Moreno) δεν περιλαμβάνεται στα CIS του Οκτ.–Νοε. 2026.',
    'E24': 'Η More in Common 2025 μετρά συγκρούσεις/αποφυγή, όχι άνεση με κοντινό πρόσωπο άλλου κόμματος.',
    'E25': 'Ο Eurobarometer μετρά «τείνω να εμπιστεύομαι/όχι» (δυαδικό), όχι 0–10· η μετατροπή θα ήταν αυθαίρετη. Τα ποσοστά του EB παρουσιάζονται ως πλαίσιο.',
    'E27': 'Δεν υπάρχουν ισπανικά στοιχεία συχνότητας πολιτικών ενεργειών στα δίκτυα με αυτή τη μορφή.',
    'E28': 'Χωρίς ισπανική πηγή.', 'E29': 'Χωρίς ισπανική πηγή.', 'E30': 'Χωρίς ισπανική πηγή.'}
for k, v in NA.items():
    ev.setdefault(k, dict(cls='NA', note=v))

json.dump(ev, open(os.path.join(ROOT, 'run', 'evidence.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print({k: v['cls'] for k, v in sorted(ev.items(), key=lambda kv: int(kv[0][1:]))})
