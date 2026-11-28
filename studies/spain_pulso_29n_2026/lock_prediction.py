"""Κλείδωμα πρόβλεψης πριν από τις εκλογές (29/11/2026). Γράφει LOCKED_PREDICTION.json/.md και SHA-256."""
import csv, hashlib, json, os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
pa = json.load(open(os.path.join(ROOT, 'run', 'poll_average.json'), encoding='utf-8'))
resp = list(csv.DictReader(open(os.path.join(ROOT, 'run', 'respondents_1000.csv'), encoding='utf-8')))
NAMES = {'PP': 'PP (με UPN στη Ναβάρα)', 'PSOE': 'PSOE', 'Vox': 'Vox', 'FA': 'Frente Amplio (Sumar)', 'Podemos': 'Podemos', 'FV': 'Compromís–Front Valencià',
         'SALF': 'SALF', 'AA': 'Adelante Andalucía', 'ERC': 'ERC', 'Junts': 'Junts', 'Bildu': 'EH Bildu', 'PNV': 'PNV', 'BNG': 'BNG', 'CC': 'Coalición Canaria', 'OTH': 'Λοιπά και λευκά'}
order = ['PP', 'PSOE', 'Vox', 'FA', 'ERC', 'SALF', 'AA', 'Bildu', 'FV', 'Junts', 'Podemos', 'BNG', 'PNV', 'CC', 'OTH']
# συνθετικό δείγμα: μερίδια επί όσων δηλώνουν κόμμα ή λευκό (σταθμισμένα) — δευτερεύον, με θόρυβο δείγματος
W = sum(float(r['weight']) for r in resp if r['E7'] not in ('Άκυρο', 'Δεν θα ψηφίσω', 'Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω'))
syn = {}
for r in resp:
    if r['E7'] in ('Άκυρο', 'Δεν θα ψηφίσω', 'Δεν έχω αποφασίσει', 'Δεν επιθυμώ να απαντήσω'):
        continue
    syn[r['E7']] = syn.get(r['E7'], 0) + float(r['weight']) / W * 100
lock = {
    'title': 'PULSO ELECTORAL 29N — κλειδωμένη πρόβλεψη (ΣΥΝΘΕΤΙΚΗ ΜΕΛΕΤΗ — ΟΧΙ ΔΗΜΟΣΚΟΠΗΣΗ ΠΕΔΙΟΥ)',
    'locked_at_utc': datetime.now(timezone.utc).isoformat(timespec='seconds'),
    'election': 'Congreso de los Diputados, 29/11/2026',
    'method': 'Μέσος όρος 25 εθνικών δημοσκοπήσεων (τελευταία ανά εταιρεία, λήξη πεδίου 17–23/11/2026) — βλ. PREREGISTRATION.md· έδρες: D\'Hondt ανά επαρχία πάνω σε αποτελέσματα 2023 με raking στα εθνικά μερίδια.',
    'vote_share_pct_valid': {NAMES[p]: round(pa['avg'][p], 1) for p in order},
    'poll_range_min_max': {NAMES[p]: pa['range'][p][:2] for p in order if p in pa['range'] and pa['range'][p][0] is not None},
    'seats': {NAMES[p]: pa['seats'].get(p, 0) for p in order if p != 'OTH'},
    'blocs': {'PP+Vox': pa['seats'].get('PP', 0) + pa['seats'].get('Vox', 0), 'majority': 176},
    'turnout_pct_resident_electors': round(pa['turnout'], 1) if pa['turnout'] else None,
    'turnout_basis': f"μέσος όρος {pa['turnout_n']} δημοσκοπήσεων που δημοσίευσαν εκτίμηση συμμετοχής (εύρος {pa['turnout_range']}); αναφέρεται στους εκλογείς κατοίκους (χωρίς CERA), όπως το προσωρινό αποτέλεσμα της βραδιάς",
    'synthetic_sample_1000_E7_share_of_declared': {k: round(v, 1) for k, v in sorted(syn.items(), key=lambda kv: -kv[1])},
    'synthetic_note': 'Το δείγμα των 1.000 κληρώνει ψήφο από τις ίδιες πιθανότητες· διαφέρει από την κεντρική εκτίμηση μόνο λόγω θορύβου δείγματος (περίπου ±3 μονάδες για τα μεγάλα κόμματα). Η κεντρική εκτίμηση είναι η κλειδωμένη πρόβλεψη.',
    'polls_used': pa['polls'],
}
p = os.path.join(ROOT, 'LOCKED_PREDICTION.json')
json.dump(lock, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
md = [f"# {lock['title']}", '', f"Κλειδώθηκε: **{lock['locked_at_utc']}** (UTC) · SHA-256 του LOCKED_PREDICTION.json: `{h}`", '',
      '## Μερίδια ψήφου (% επί των έγκυρων)', '', '| Κόμμα | Πρόβλεψη | Εύρος δημοσκοπήσεων |', '|---|---|---|']
for k, v in lock['vote_share_pct_valid'].items():
    rg = lock['poll_range_min_max'].get(k)
    md.append(f"| {k} | {v} | {f'{rg[0]}–{rg[1]}' if rg else '—'} |")
md += ['', '## Έδρες (350)', '', '| Κόμμα | Έδρες |', '|---|---|'] + [f'| {k} | {v} |' for k, v in lock['seats'].items() if v > 0]
md += ['', f"PP + Vox: **{lock['blocs']['PP+Vox']}** (πλειοψηφία 176)", '', f"Συμμετοχή (εκλογείς κάτοικοι): **{lock['turnout_pct_resident_electors']}%** — {lock['turnout_basis']}", '',
       '> Κανόνας και μέθοδος: internal_package/PREREGISTRATION.md. Δεν δημοσιεύεται πριν κλείσουν οι κάλπες (LOREG· απαγόρευση 24–28/11).']
open(os.path.join(ROOT, 'LOCKED_PREDICTION.md'), 'w', encoding='utf-8').write('\n'.join(md) + '\n')
open(os.path.join(ROOT, 'LOCKED_PREDICTION.sha256'), 'w').write(f'{h}  LOCKED_PREDICTION.json\n')
print(h)
print('\n'.join(md))
