"""python3 -I validate.py in/batch_XX.json out/batch_XX.json  → τυπώνει OK ή τα λάθη."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
spec = json.load(open(os.path.join(HERE, 'questions_spec.json'), encoding='utf-8'))
inp = json.load(open(sys.argv[1], encoding='utf-8')); out = json.load(open(sys.argv[2], encoding='utf-8'))
PARTIES = spec['Q3']['options'][:16] + ['Άλλο κόμμα']  # «Άλλο κόμμα» μετρά ως κόμμα (BRIEF κανόνας 2)
NONPARTY_Q3 = spec['Q3']['options'][16:]
err = []
for pid, item in inp.items():
    o = out.get(pid)
    if o is None:
        err.append(f'{pid}: λείπει'); continue
    need = ['Q2', 'Q4', 'Q5', 'Q6', 'Q9', 'Q10', 'Q11', 'Q12', 'Q13', 'Q17', 'Q18', 'Q19'] + (['Q3'] if item['Q3_needed'] else [])
    for q in need:
        if q not in o:
            err.append(f'{pid}: λείπει {q}'); continue
        v = o[q]
        if q == 'Q13':
            if not isinstance(v, list) or not 1 <= len(v) <= 3 or any(x not in spec[q]['options'] for x in v):
                err.append(f'{pid}: Q13 άκυρο {v}')
        elif v not in spec[q]['options']:
            err.append(f'{pid}: {q} άκυρο «{v}»')
    if 'Q3' in o and not item['Q3_needed']:
        err.append(f'{pid}: Q3 δόθηκε ενώ υπάρχει ήδη (μην την απαντάτε)')
    q3 = o.get('Q3') if item['Q3_needed'] else item['already_answered'].get('Q3 πρόθεση ψήφου')
    if item.get('Q3_exclude') and q3 in item['Q3_exclude']:
        err.append(f'{pid}: Q3 «{q3}» είναι στη λίστα εξαίρεσης')
    if q3 in PARTIES:
        if o.get('Q6') != 'Έχω ήδη αποφασίσει': err.append(f'{pid}: Q6 πρέπει «Έχω ήδη αποφασίσει»')
        if o.get('Q4') == 'Δεν έχω επιλέξει κόμμα': err.append(f'{pid}: Q4 ασυνεπής')
        if o.get('Q5') == q3 and q3 != 'Άλλο κόμμα': err.append(f'{pid}: Q5 ίδιο με Q3')
    else:
        if o.get('Q4') != 'Δεν έχω επιλέξει κόμμα': err.append(f'{pid}: Q4 πρέπει «Δεν έχω επιλέξει κόμμα»')
        if o.get('Q6') == 'Έχω ήδη αποφασίσει': err.append(f'{pid}: Q6 ασυνεπής')
    c10 = item['already_answered']['Q10 κατεύθυνση χώρας (χοντρά)']
    if c10 == 'Σωστή' and o.get('Q10') not in ('Σίγουρα προς τη σωστή', 'Μάλλον προς τη σωστή'): err.append(f'{pid}: Q10 εκτός κατεύθυνσης')
    if c10 == 'Λάθος' and o.get('Q10') not in ('Μάλλον προς τη λάθος', 'Σίγουρα προς τη λάθος'): err.append(f'{pid}: Q10 εκτός κατεύθυνσης')
    if c10.startswith('Δεν') and o.get('Q10') != 'Δεν γνωρίζω / Δεν απαντώ': err.append(f'{pid}: Q10 πρέπει ΔΓ/ΔΑ')
    c11 = item['already_answered']['Q11 κυβέρνηση (χοντρά)']
    if c11 == 'Θετική' and o.get('Q11') not in ('Πολύ', 'Αρκετά'): err.append(f'{pid}: Q11 εκτός κατεύθυνσης')
    if c11 == 'Αρνητική' and o.get('Q11') not in ('Λίγο', 'Καθόλου'): err.append(f'{pid}: Q11 εκτός κατεύθυνσης')
    if c11.startswith('Δεν') and o.get('Q11') != 'Δεν γνωρίζω / Δεν απαντώ': err.append(f'{pid}: Q11 πρέπει ΔΓ/ΔΑ')
    c18 = item['already_answered']['Q18 οικονομική κατάσταση νοικοκυριού (χοντρά)']
    allowed = {'Βελτίωση': ('Έχει βελτιωθεί πολύ', 'Έχει βελτιωθεί λίγο'), 'Παραμένει ίδια': ('Παραμένει ίδια',),
               'Χειροτέρευση': ('Έχει χειροτερέψει λίγο', 'Έχει χειροτερέψει πολύ')}.get(c18, ('Δεν γνωρίζω / Δεν απαντώ',))
    if o.get('Q18') not in allowed: err.append(f'{pid}: Q18 εκτός κατεύθυνσης')
    if o.get('Q9') == 'Νέο κόμμα Αντώνη Σαμαρά' and item['already_answered']['Q8 πιθανότητα να ψηφίσει κόμμα Σαμαρά'] == 'Σίγουρα δεν θα το ψήφιζα':
        err.append(f'{pid}: Q9 Σαμαράς ενώ Q8 «Σίγουρα δεν»')
for pid in out:
    if pid not in inp: err.append(f'{pid}: δεν υπάρχει στην είσοδο')
print('OK' if not err else '\n'.join(err[:60]) + f'\n— {len(err)} λάθη')
