"""PDF παραδοτέο (HTML → PDF με Playwright). python3 -I studies/greece_pan_nov2026/build_report.py"""
import csv, json, os, subprocess, sys
from html import escape

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'questionnaire'))
import questions as Q  # noqa: E402

V2 = os.environ.get('VARIANT') == 'v2'
if V2:
    ALL = json.load(open(os.path.join(HERE, 'LOCKED_RESULTS_v2.json'), encoding='utf-8'))
    R = ALL['v2_k070']; R_ALT = ALL['v2_k077']
    R1 = json.load(open(os.path.join(HERE, 'LOCKED_RESULTS.json'), encoding='utf-8'))
    SHA = open(os.path.join(HERE, 'LOCKED_RESULTS_v2.sha256')).read().split()[0]
    BT = json.load(open(os.path.join(HERE, 'run', 'blindtest_result.json'), encoding='utf-8'))
else:
    R = json.load(open(os.path.join(HERE, 'LOCKED_RESULTS.json'), encoding='utf-8'))
    SHA = open(os.path.join(HERE, 'LOCKED_RESULTS.sha256')).read().split()[0]
OUT = os.path.join(HERE, 'client_deliverables')
LABEL = 'ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ'
SHORT = {'ΕΛ.Α.Σ. – Αλέξης Τσίπρας': 'ΕΛ.Α.Σ.', 'ΠΑΣΟΚ – Κίνημα Αλλαγής': 'ΠΑΣΟΚ', 'Ελπίδα για τη Δημοκρατία – Μαρία Καρυστιανού': 'Ελπίδα (Καρυστιανού)',
         'ΣΥΡΙΖΑ – Προοδευτική Συμμαχία': 'ΣΥΡΙΖΑ', 'Νέο κόμμα Αντώνη Σαμαρά': 'Κόμμα Σαμαρά', 'Δεν έχω αποφασίσει': 'Αναποφάσιστοι',
         'Δεν επιθυμώ να απαντήσω': 'Δεν απαντώ', 'Δεν γνωρίζω / Δεν απαντώ': 'ΔΓ/ΔΑ'}
CLS = {'E': 'E · μέτρηση', 'S': 'S · επίσημα στοιχεία / κανόνας', 'A': 'A · κρίση AI persona — όχι μέτρηση', 'E+A': 'E κατεύθυνση + A βαθμίδα'}


def sh(k):
    return SHORT.get(k, k)


def bars(d, maxv=None, hl=None, fmt='{:.1f}%', limit=None):
    items = [(k, v) for k, v in d.items() if v > 0]
    items = items[:limit] if limit else items
    m = maxv or max(v for _, v in items) or 1
    out = ['<div class="bars">']
    for k, v in items:
        cls = ' hl' if hl and k in hl else ''
        out.append(f'<div class="row"><div class="lab">{escape(sh(k))}</div><div class="track"><div class="bar{cls}" style="width:{100 * v / m:.1f}%"></div>'
                   f'</div><div class="val">{fmt.format(v)}</div></div>')
    out.append('</div>')
    return ''.join(out)


def ordered(qid, d):
    if qid in ('Q5', 'Q6', 'Q14', 'Q15'):
        return dict(sorted(d.items(), key=lambda x: -x[1]))
    opts = Q.Q[qid]['opts'] if qid in Q.Q else list(d)
    o = {k: d[k] for k in opts if k in d}
    o.update({k: v for k, v in d.items() if k not in o})
    return o


def cls_of(q):
    c = R['questions'][q]['cls'] if q in R['questions'] else []
    return ' / '.join(CLS.get(x, x) for x in c)


def slide(title, body, sub=''):
    return (f'<section class="slide"><div class="tag">{LABEL}</div><h1>{escape(title)}</h1>'
            + (f'<div class="sub">{sub}</div>' if sub else '') + f'<div class="body">{body}</div>'
            f'<div class="foot">Πανελλαδική συνθετική έρευνα · Νοέμβριος 2026 · 1.000 συνθετικά πρόσωπα 17+ · SHA-256 {SHA[:16]}…</div></section>')


def qblock(q, title=None, limit=None):
    d = ordered(q, R['questions'][q]['dist'])
    return f'<div class="q"><h3>{escape(title or Q.Q[q]["text"])}</h3>{bars(d, limit=limit)}<div class="cls">{escape(cls_of(q))}</div></div>'


def main():
    est, est9 = R['Q3_estimate'], R['Q9_estimate']
    S = []
    # 1 εξώφυλλο
    S.append(f'''<section class="slide cover"><div class="tag">{LABEL}</div><h1 class="big">Πολιτικές και εκλογικές τάσεις<br>Νοέμβριος 2026</h1>
<div class="sub">Πανελλαδική συνθετική έρευνα · 1.000 συνθετικά πρόσωπα 17+ · με σενάριο νέου κόμματος Αντώνη Σαμαρά</div>
<ul class="cov"><li>Κάθε πρόσωπο απαντά όπως πραγματικοί ερωτώμενοι με το ίδιο προφίλ (δημοσιευμένοι πίνακες δημοσκοπήσεων Οκτ.–Νοε. 2026).</li>
<li>Όπου δεν υπάρχει πραγματική απάντηση: κρίση AI persona, με σήμανση «A — όχι μέτρηση».</li>
<li>Το αποτέλεσμα είναι το άθροισμα των 1.000 προσώπων — όχι μέσος όρος δημοσκοπήσεων. Καμία στάθμιση πάνω από ×2 (όλα τα πρόσωπα βάρος 1).</li>
<li>Αποτελέσματα κλειδωμένα πριν από την παράδοση: SHA-256 {SHA}</li>
<li><b>Δεν είναι δημοσκόπηση κατά τον ν. 3603/2007 και δεν δημοσιεύεται ως δημοσκόπηση.</b></li></ul></section>''')
    # 2 πρόθεση & εκτίμηση
    S.append(slide('Πρόθεση ψήφου και εκτίμηση', f'''<div class="two"><div><h3>Πρόθεση ψήφου (Ε3) — επί του συνόλου</h3>{bars(R["Q3_intention"])}</div>
<div><h3>Εκτίμηση επί των εγκύρων</h3>{bars(est["final"])}
<p class="note">Βάση: {est["n_voters"]} πρόσωπα που θα ψήφιζαν (εκτός αποχής/λευκού/άκυρου/ΔΑ και «δεν θα ψηφίσω»). {est["n_undecided"]} αναποφάσιστοι μοιράστηκαν
όπως οι αποφασισμένοι της ίδιας ψήφου 2023. Κανόνας ορίου ανά δεξαμενή (κόμματα 2–4%): δεξιά της ΝΔ ×1,16, μικρά αριστερά ×0,90.</p></div></div>''',
                   (f'Ε3: {R["class_counts_Q3"].get("E", 0)} πρόσωπα από πραγματικούς δότες (E) · {R["class_counts_Q3"].get("E+A", 0)} με σύνολα από πραγματικά δεδομένα (Metron, μέθοδος αφαίρεσης) και ανάθεση από AI persona (E+A)' if V2 else
                    f'Ε3: {R["class_counts_Q3"].get("E", 0)} απαντήσεις από πραγματικούς δότες (E) · {R["class_counts_Q3"].get("A", 0)} από AI persona (A)')))
    if V2:
        keys = [k for k in R['Q3_estimate']['final'] if R['Q3_estimate']['final'][k] >= 0.5]
        cmp_ = ''.join(f'<tr><td>{escape(sh(k))}</td><td>{R1["Q3_estimate"]["final"].get(k, 0):.1f}</td><td><b>{R["Q3_estimate"]["final"][k]:.1f}</b></td>'
                       f'<td>{R_ALT["Q3_estimate"]["final"].get(k, 0):.1f}</td><td>{R["Q9_estimate"]["final"].get(k, 0):.1f}</td></tr>' for k in keys)
        S.append(slide('2η έκδοση: τι άλλαξε και γιατί', f'''<div class="two"><div><table><tr><th>Κόμμα</th><th>1η έκδ.</th><th>2η έκδ. (κεντρική)</th><th>2η, ευαισθησία</th><th>2η, με Σαμαρά</th></tr>{cmp_}</table></div>
<div class="lim"><p><b>Γιατί 2η έκδοση:</b> τυφλό τεστ — η AI persona μάντεψε την πρόθεση 357 προσώπων για τα οποία ξέρουμε τις πραγματικές απαντήσεις.
Απόκλιση: ψηφοφόροι ΝΔ {BT["Νέα Δημοκρατία"]["tvd"]:.0f} μονάδες (υπερεκτίμησε τη συσπείρωση: {BT["Νέα Δημοκρατία"]["ai"].get("Νέα Δημοκρατία",0):.0f}% έναντι {BT["Νέα Δημοκρατία"]["real"].get("Νέα Δημοκρατία",0):.0f}%), ΣΥΡΙΖΑ {BT["ΣΥΡΙΖΑ"]["tvd"]:.0f}, ΠΑΣΟΚ {BT["ΠΑΣΟΚ – ΚΙΝΑΛ"]["tvd"]:.0f}.</p>
<p><b>Τι άλλαξε:</b> στη 2η έκδοση η AI persona <u>δεν ορίζει σύνολα</u>. Για όσους δεν ψήφισαν ΝΔ/ΣΥΡΙΖΑ/ΠΑΣΟΚ το 2023, οι απαντήσεις βγαίνουν από τη Metron Νοε. 2026 με αφαίρεση (σύνολο μείον τις γνωστές ομάδες) και από τους πίνακες «προέλευσης» ψηφοφόρων της. Η AI persona ορίζει μόνο ποιο πρόσωπο παίρνει ποια απάντηση.</p>
<p><b>Ευαισθησία:</b> το μερίδιο του δείγματος Metron που ψήφισε κόμμα το 2023 μετριέται 0,70 (κεντρική) έως 0,77. Η ΝΔ είναι το πιο ευαίσθητο κόμμα σε αυτό.</p>
<p><b>Γιατί η ΝΔ βγαίνει χαμηλότερα από τις δημοσκοπήσεις:</b> τα πρόσωπα ακολουθούν την πραγματική αποχή του 2023 (περισσότεροι απέχοντες από όσους απαντούν σε δημοσκοπήσεις, ×{R["method"]["gray_ratio_persons_vs_sample"]}, μέσα στο όριο ×2), και οι απέχοντες του 2023 δηλώνουν σπάνια ΝΔ.</p></div></div>'''))
    # 3 Σαμαράς
    diff = {k: round(est9['final'].get(k, 0) - est['final'].get(k, 0), 1) for k in est9['final']}
    diff = dict(sorted(diff.items(), key=lambda x: x[1]))
    b = R['Q9_samaras_bounds_measured']
    S.append(slide('Σενάριο: νέο κόμμα Αντώνη Σαμαρά', f'''<div class="two"><div><h3>Ε8 · Πόσο πιθανό να ψηφίσετε κόμμα Σαμαρά (E)</h3>{bars(ordered("Q8", R["questions"]["Q8"]["dist"]))}
<p class="note">Μετρημένο εύρος (επί του συνόλου): «σίγουρα» {b["lower_sigoura"]:.1f}% · «σίγουρα + μάλλον» {b["upper_sigoura_mallon"]:.1f}%.</p></div>
<div><h3>Ε9 · Εκτίμηση με κόμμα Σαμαρά (επί των εγκύρων)</h3>{bars(est9["final"], hl={"Νέο κόμμα Αντώνη Σαμαρά"})}
<p class="note"><b>A · κρίση AI persona:</b> καμία δημοσκόπηση δεν έχει μετρήσει ψήφο με κόμμα Σαμαρά στη λίστα. Κάθε πρόσωπο αποφάσισε με βάση τη
δική του μετρημένη απάντηση στην Ε8 («σίγουρα δεν» → ποτέ Σαμαράς).</p></div></div>'''))
    gain = '<table><tr><th>Κόμμα</th><th>Χωρίς Σαμαρά</th><th>Με Σαμαρά</th><th>Διαφορά</th></tr>' + ''.join(
        f'<tr><td>{escape(sh(k))}</td><td>{est["final"].get(k, 0):.1f}</td><td>{est9["final"].get(k, 0):.1f}</td><td>{v:+.1f}</td></tr>' for k, v in diff.items()) + '</table>'
    src = R['samaras_from_Q3']; tot = sum(src.values()) or 1
    srcb = bars({k: 100 * v / tot for k, v in src.items()}, limit=10)
    S.append(slide('Από πού παίρνει το κόμμα Σαμαρά', f'<div class="two"><div><h3>Εκτίμηση: χωρίς και με κόμμα Σαμαρά (μονάδες)</h3>{gain}</div>'
                   f'<div><h3>Οι ψηφοφόροι του κόμματος Σαμαρά: τι δήλωναν στην Ε3 ({tot} πρόσωπα)</h3>{srcb}</div></div>'))
    # σύγκριση (μόνο αναφορά)
    sys.path.insert(0, HERE)
    import engine as E
    refs = {}
    for sid, lab in [('metron_202611', 'Metron (11–17/11)'), ('opinionpoll_202611', 'Opinion Poll (10–13/11)'), ('pulse_202611', 'Pulse (11–14/11)')]:
        d = {}
        for r in csv.DictReader(open(os.path.join(HERE, 'sources', 'polls', f'xt_{sid}.csv'), encoding='utf-8')):
            if r['question_id'] == 'Q3' and r['measure'] == 'vote_estimate' and r['breakdown'] == 'total':
                p = E.norm_party(r['answer'])
                if p:
                    d[p] = d.get(p, 0) + float(r['pct'])
        refs[lab] = d
    keys = [k for k in est['final'] if est['final'][k] >= 1.0 and k != 'Άλλο κόμμα']
    head = '<tr><th>Κόμμα</th><th>Συνθετική (1.000 πρόσωπα)</th>' + ''.join(f'<th>{escape(l)}</th>' for l in refs) + '</tr>'
    body = ''.join(f'<tr><td>{escape(sh(k))}</td><td><b>{est["final"][k]:.1f}</b></td>' + ''.join(
        f'<td>{refs[l].get(k, float("nan")):.1f}</td>'.replace('nan', '—') for l in refs) + '</tr>' for k in keys)
    S.append(slide('Σύγκριση με δημοσιευμένες εκτιμήσεις (μόνο για αναφορά)', f'<table>{head}{body}</table>'
                   '<p class="note">Οι δημοσιευμένες εκτιμήσεις ΔΕΝ χρησιμοποιήθηκαν ως στόχος ή διόρθωση (κλειστό poll_benchmark). Κάθε εταιρεία έχει δική της μέθοδο '
                   'μοιράσματος αναποφασίστων· οι αριθμοί δεν είναι ακριβώς συγκρίσιμοι.</p>'))
    # 5 κλίμα
    S.append(slide('Πολιτικό κλίμα', f'<div class="grid">{qblock("Q10")}{qblock("Q11")}{qblock("Q12")}{qblock("Q16")}</div>'))
    S.append(slide('Προβλήματα, πρωθυπουργός, νικητής', f'<div class="grid">{qblock("Q13", "Σημαντικότερα προβλήματα (έως 3· % προσώπων)")}'
                   f'{qblock("Q14", "Καταλληλότερος πρωθυπουργός", limit=10)}{qblock("Q15", "Ποιο κόμμα θα έρθει πρώτο", limit=8)}{qblock("Q17")}</div>'))
    S.append(slide('Οικονομία, ιδεολογία, συμμετοχή', f'<div class="grid">{qblock("Q18")}{qblock("Q26")}{qblock("Q19")}{qblock("Q2")}</div>'))
    S.append(slide('Βεβαιότητα, δεύτερη επιλογή, κλίση', f'<div class="grid">{qblock("Q4")}{qblock("Q5", limit=10)}{qblock("Q6", limit=10)}{qblock("Q7")}</div>'))
    # μέθοδος
    rows = ''.join(f'<tr><td>Ε{q[1:]}</td><td>{escape(Q.Q[q]["text"][:70])}</td><td>{escape(cls_of(q) if q in R["questions"] else "")}</td></tr>'
                   for q in Q.Q if q in R['questions'])
    rows = (f'<tr><td>Ε3</td><td>Πρόθεση ψήφου</td><td>' + ('E (ψηφοφόροι ΝΔ/ΣΥΡΙΖΑ/ΠΑΣΟΚ 2023: Metron, Alco) · E+A (υπόλοιποι: σύνολα από Metron με αφαίρεση, ανάθεση AI persona)' if V2 else 'E (ψηφοφόροι ΝΔ/ΣΥΡΙΖΑ/ΠΑΣΟΚ 2023, πίνακες Metron) · A (υπόλοιποι)') + '</td></tr>'
            f'<tr><td>Ε9</td><td>Ψήφος με κόμμα Σαμαρά</td><td>A · κρίση AI persona — όχι μέτρηση (με βάση την Ε8, E)</td></tr>') + rows
    S.append(slide('Πώς έγινε — κατηγορία κάθε ερώτησης', f'<table class="small"><tr><th></th><th>Ερώτηση</th><th>Πηγή απάντησης</th></tr>{rows}</table>'))
    S.append(slide('Περιορισμοί', '''<ul class="lim">
<li><b>Λίγοι πραγματικοί δότες για την πρόθεση ψήφου.</b> (Στη 2η έκδοση τα σύνολα των υπόλοιπων ομάδων βγαίνουν από τη Metron με αφαίρεση· στηρίζονται άρα σε μία εταιρεία και σε στρογγυλεμένους πίνακες.) Οι ελληνικές εταιρείες δεν δημοσιεύουν ατομικά δεδομένα· πίνακες «ψήφος 2023 → σήμερα» βρέθηκαν μόνο
από τη Metron Analysis (Οκτ.–Νοε. 2026) και μόνο για ψηφοφόρους ΝΔ, ΣΥΡΙΖΑ και ΠΑΣΟΚ. ''' + ('Για τους υπόλοιπους (μικρά κόμματα, όσοι απείχαν, νέοι ψηφοφόροι) τα σύνολα βγαίνουν από τη Metron με αφαίρεση και η AI persona ορίζει μόνο ποιο πρόσωπο παίρνει ποια απάντηση. ' if V2 else 'Για τους υπόλοιπους (μικρά κόμματα, όσοι απείχαν, νέοι ψηφοφόροι) αποφάσισε η AI persona, βλέποντας τις πραγματικές τους απαντήσεις σε άλλες ερωτήσεις. ') + '''Αυτό είναι το πιο αδύναμο σημείο της μελέτης.</li>
<li><b>Σενάριο Σαμαρά:</b> δεν έχει μετρηθεί πουθενά ψήφος με κόμμα Σαμαρά στη λίστα· το νούμερο είναι κρίση AI persona πάνω σε μετρημένη πρόθεση (Ε8).</li>
<li><b>Καμία πηγή ανά ηλικία, φύλο ή περιφέρεια</b> για τις πολιτικές ερωτήσεις· οι διαφορές ανά ομάδα δεν πρέπει να διαβάζονται ως ευρήματα.</li>
<li>Τύπος περιοχής: η επίσημη ταξινόμηση έχει 3 κατηγορίες· η «κωμόπολη» είναι μαζί με τις μικρές/μεσαίες πόλεις. Εκπαίδευση: 3 επίσημα επίπεδα.</li>
<li>Πηγή μετακινήσεων από αποτελέσματα ανά εκλογικό τμήμα και «πιθανότητα ψήφου ανά κόμμα» (ELNES/EES): ανενεργές σε αυτή τη μελέτη.</li>
<li>Το «Κίνημα Δημοκρατίας» μετονομάστηκε σε «Δημοκράτες – Προοδευτικό Κέντρο» (Κασσελάκης)· στο ερωτηματολόγιο εμφανίζονται και τα δύο.</li>
<li>1.000 πρόσωπα με κλήρωση: τυχαία διακύμανση περίπου ±3 μονάδες για κόμμα στο 30%, ±1,5 για κόμμα στο 5%.</li></ul>'''))
    css = '''@page{size:338.7mm 190.5mm;margin:0}body{margin:0;font-family:"DejaVu Sans",sans-serif;color:#1d2433;background:#fff}
.slide{width:338.7mm;height:190.5mm;box-sizing:border-box;padding:14mm 16mm 12mm;position:relative;page-break-after:always;overflow:hidden}
.tag{position:absolute;top:5mm;right:16mm;font-size:9pt;font-weight:bold;color:#b42318;letter-spacing:.5px}
h1{font-size:22pt;margin:0 0 3mm;color:#12305a}.big{font-size:34pt;margin-top:25mm}.sub{font-size:11pt;color:#4a5568;margin-bottom:5mm}
h3{font-size:10.5pt;margin:0 0 2mm;color:#12305a}.two{display:grid;grid-template-columns:1fr 1fr;gap:10mm}.grid{display:grid;grid-template-columns:1fr 1fr;gap:5mm 10mm}
.bars .row{display:grid;grid-template-columns:52mm 1fr 14mm;align-items:center;gap:2mm;font-size:8.6pt;margin:1px 0}
.track{background:#eef1f5;height:3.6mm;border-radius:1mm}.bar{background:#2e5c9a;height:100%;border-radius:0 1mm 1mm 0}.bar.hl{background:#c2410c}
.val{text-align:right;font-variant-numeric:tabular-nums}.note{font-size:8.3pt;color:#4a5568;margin-top:2mm}.cls{font-size:7.5pt;color:#7a5b00;margin-top:1mm}
.foot{position:absolute;bottom:5mm;left:16mm;font-size:7.5pt;color:#8a94a6}table{border-collapse:collapse;font-size:8.6pt;width:100%}
td,th{border-bottom:1px solid #e2e6ec;padding:1.2mm 2mm;text-align:left}table.small{font-size:7.6pt}table.small td{padding:.6mm 2mm}
.cov{font-size:12pt;line-height:1.6;margin-top:10mm}.lim{font-size:10pt;line-height:1.5}.q .bars .row{grid-template-columns:62mm 1fr 13mm;font-size:7.8pt}'''
    html = f'<!doctype html><html lang="el"><head><meta charset="utf-8"><style>{css}</style></head><body>{"".join(S)}</body></html>'
    os.makedirs(OUT, exist_ok=True)
    hp = os.path.join(OUT, 'report' + ('_v2' if V2 else '') + '.html'); open(hp, 'w', encoding='utf-8').write(html)
    pdf = os.path.join(OUT, 'ΕΛΛΑΔΑ_ΝΟΕ2026_ΣΥΝΘΕΤΙΚΗ_ΕΡΕΥΝΑ' + ('_v2' if V2 else '') + '.pdf')
    js = f"const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage();await p.goto('file://{hp}');" \
         f"await p.pdf({{path:{json.dumps(pdf)},preferCSSPageSize:true,printBackground:true}});await b.close();}})();"
    subprocess.run(['node', '-e', js], check=True)
    print(pdf)


if __name__ == '__main__':
    main()
