import csv, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cisparse import *

RAW = '/home/user/subscription-starter/studies/spain_pulso_29n_2026/sources/cis/raw/'
OUT = '/home/user/subscription-starter/studies/spain_pulso_29n_2026/sources/cis/'
G = 'https://www.cis.es/documents/d/guest/'

STUD = {
    '3584': dict(file='es3584mar_A.txt', url=G + 'es3584mar_A-pdf', fw='2026-10-07 to 2026-10-30',
                 name='3584 Preelectoral elecciones generales 2026'),
    '3587': dict(file='es3587mar_A.txt', url=G + 'es3587mar_A-pdf', fw='2026-11-10 to 2026-11-17',
                 name='3587 Barómetro de noviembre 2026'),
    '3582': dict(file='es3582mar_A.txt', url=G + 'es3582mar_A-pdf', fw='2026-10-01 to 2026-10-06',
                 name='3582 Barómetro de octubre 2026'),
}

def load(f):
    return open(RAW + f, encoding='utf-8').read().split('\n')

rows = []
def add(key, st, n, q, cat, pct, url=None):
    s = STUD[st]
    rows.append(dict(key=key, estudio=s['name'], fieldwork=s['fw'], base_n=n, question_es=q,
                     category=cat, pct=pct, source_url=url or s['url'], secondary_source='no'))

def fmt(v):
    return ('%.2f' % v).rstrip('0').rstrip('.') if isinstance(v, float) else v

def single(key, st, pid, prefix='', occ=1):
    L = load(STUD[st]['file'])
    i = find_pregunta(L, pid, occ)
    q, rs, n, ex = parse_block(L, i, 1)
    q = 'P%s. %s' % (pid, q)
    for lab, vals in rs:
        add(key, st, n[0], q, prefix + lab, fmt(vals[0]))
    if 'Media' in ex:
        add(key, st, ex.get('N_media'), q, prefix + 'Media (scale mean)', fmt(ex['Media']))
        add(key, st, ex.get('N_media'), q, prefix + 'Desviación típica', fmt(ex['Desviación típica']))
    return rs, n

def multi(key, st, pid, colnames):
    L = load(STUD[st]['file'])
    i = find_pregunta(L, pid)
    q, rs, n, ex = parse_block(L, i, len(colnames))
    q = 'P%s. %s' % (pid, q)
    for lab, vals in rs:
        for c, v in zip(colnames, vals):
            add(key, st, n[0], q, '%s | %s' % (lab, c), fmt(v))
    return rs

def leaders(st, pid_con, pid_val, names):
    L = load(STUD[st]['file'])
    i = find_pregunta(L, pid_con)
    qc = 'P%s. %s' % (pid_con, ' '.join(x.strip() for x in L[i+1:i+3] if x.strip()))
    con = parse_conoce(L, i, names)
    j = find_pregunta(L, pid_val)
    qv = 'P%s. %s' % (pid_val, ' '.join(x.strip() for x in L[j+1:j+3] if x.strip()))
    me = parse_means(L, j, names)
    for nm in names:
        if nm in con:
            add('leader_ratings', st, con[nm][1], qc, '%s | Conoce (%%)' % nm, fmt(con[nm][0]))
        if nm in me:
            add('leader_ratings', st, me[nm][2], qv, '%s | Media 1-10' % nm, fmt(me[nm][0]))
            add('leader_ratings', st, me[nm][2], qv, '%s | Desviación típica' % nm, fmt(me[nm][1]))
    return con, me

def estimate(st, fname, url, has_seats):
    L = load(fname)
    s = 0
    base = max(k for k, l in enumerate(L) if 'ESTIMACI' in l and 'VOTO' in l) if st != '3584' else 0
    for k in range(base, len(L)):
        if re.search(r'^\s*PSOE\s+\d', L[k]):
            s = k; break
    q = 'CIS Estimación de voto (columnas: voto directo % sobre censo; estimación % sobre voto válido' + (
        '; estimación de escaños' if has_seats else '; intervalo') + ')'
    num = r'(\d+(?:,\d+)?)'
    k = s
    while k < len(L):
        l = L[k]
        if re.match(r'^\s*\(N\)', l) or 'Como consecuencia' in l:
            break
        m = re.match(r'^\s*(\S.*?)?\s{2,}' + num + r'\s+±' + num + r'(?:\s+' + num + r')?(?:\s+(\d+\s*[–-]\s*\d+|\d+,\d+\s*[–-]\s*\d+,\d+|-))?\s*$', l)
        if m:
            name = (m.group(1) or '').strip()
            if not name:
                prv = next(L[x].strip() for x in range(k - 1, 0, -1) if L[x].strip())
                nxt = next(L[x].strip() for x in range(k + 1, len(L)) if L[x].strip())
                name = prv + ' ' + nxt
            n = 45074 if st == '3584' else int(STUD[st]['n'])
            add('vote_estimate', st, n, q, name + ' | Voto directo (% censo)', m.group(2).replace(',', '.'), url)
            if m.group(4):
                add('vote_estimate', st, n, q, name + ' | Estimación (% voto válido)', m.group(4).replace(',', '.'), url)
            if m.group(5) and m.group(5) != '-':
                lab = 'Escaños (horquilla)' if has_seats else 'Intervalo estimación (% voto válido)'
                add('vote_estimate', st, n, q, name + ' | ' + lab, m.group(5).replace(' ', '').replace(',', '.'), url)
        k += 1

STUD['3587']['n'] = 8034
STUD['3582']['n'] = 5025

# ---------------- 3584 Preelectoral ----------------
multi('news_sources', '3584', '1', ['Primer lugar', 'Segundo lugar', 'TOTAL'])
single('news_sources', '3584', '1a', prefix='Red social más seguida (base: se informan por redes) | ')
single('vote_probability', '3584', '2')
single('vote_intention_direct', '3584', '3R')
single('second_option', '3584', '4R')
single('vote_plus_sympathy', '3584', '5R', prefix='Simpatía (base: sin intención de voto) | ')
single('vote_plus_sympathy', '3584', '5a', prefix='Voto+simpatía | ')
single('vote_plus_sympathy', '3584', '5aR', prefix='Voto+simpatía sobre quienes mencionan partido | ')
single('vote_certainty', '3584', '7')
multi('vote_reason', '3584', '8', ['Primer lugar', 'Segundo lugar', 'TOTAL'])
single('party_most_capable', '3584', '9R')
leaders('3584', '10', '10a', ['Pedro Sánchez', 'Alberto Núñez Feijóo', 'Santiago Abascal', 'Ada Colau',
                              'Emilio Delgado', 'Gabriel Rufián', 'Irene Montero'])
single('preferred_president', '3584', '11R')
single('preferred_president', '3584', '11Ra', prefix='Sobre quienes mencionan líder | ')
single('expected_winner', '3584', '12R')
single('preferred_winner', '3584', '13R')
single('recall_2023', '3584', 'C1', prefix='Participación | ')
single('recall_2023', '3584', 'C1aR', prefix='Recuerdo de voto (base: votaron) | ')
single('recall_2023', '3584', 'C1aa', prefix='Participación+recuerdo | ')
single('party_closeness', '3584', 'C2R')
single('ideology', '3584', 'C3')
estimate('3584', '3584_estimacion.txt', G + '3584_estimacion-pdf', True)

# ---------------- 3587 Barómetro noviembre ----------------
single('econ_personal_vs_year', '3587', '4', prefix='[closest item: current personal situation] ')
single('econ_spain', '3587', '5')
multi('problems_spain', '3587', '6R', ['Primer problema', 'Segundo problema', 'Tercer problema', 'TOTAL'])
multi('problems_personal', '3587', '7R', ['Primer problema', 'Segundo problema', 'Tercer problema', 'TOTAL'])
single('preferred_president', '3587', '8R')
single('preferred_president', '3587', '8Ra', prefix='Sobre quienes mencionan líder | ')
single('vote_probability', '3587', '9')
single('vote_intention_direct', '3587', '10R')
single('second_option', '3587', '11R')
single('vote_plus_sympathy', '3587', '12R', prefix='Simpatía (base: sin intención de voto) | ')
single('vote_plus_sympathy', '3587', '12a', prefix='Voto+simpatía | ')
single('vote_plus_sympathy', '3587', '12aR', prefix='Voto+simpatía sobre quienes mencionan partido | ')
single('leader_ratings', '3587', '13', prefix='Confianza en Pedro Sánchez | ')
single('leader_ratings', '3587', '14', prefix='Confianza en Alberto Núñez Feijóo | ')
single('expected_winner', '3587', '15R')
single('preferred_winner', '3587', '16R')
single('recall_2023', '3587', '17', prefix='Participación | ')
single('recall_2023', '3587', '18aR', prefix='Recuerdo de voto (base: votaron) | ')
single('recall_2023', '3587', '18aa', prefix='Participación+recuerdo | ')
single('vote_certainty', '3587', '19', prefix='Votaría lo mismo que en 2023 | ')
single('party_closeness', '3587', '20R')
single('vote_certainty', '3587', '21')
single('vote_certainty', '3587', '22', prefix='Cuándo decide el voto | ')
single('ideology', '3587', '24')
estimate('3587', 'es3587mar_A.txt', G + 'es3587mar_A-pdf', False)

# ---------------- 3582 Barómetro octubre ----------------
single('econ_personal_vs_year', '3582', '11', prefix='[closest item: current personal situation] ')
single('econ_spain', '3582', '12')
multi('problems_spain', '3582', '13R', ['Primer problema', 'Segundo problema', 'Tercer problema', 'TOTAL'])
multi('problems_personal', '3582', '14R', ['Primer problema', 'Segundo problema', 'Tercer problema', 'TOTAL'])
single('preferred_president', '3582', '15R')
single('preferred_president', '3582', '15Ra', prefix='Sobre quienes mencionan líder | ')
single('vote_probability', '3582', '16')
single('vote_intention_direct', '3582', '17R')
single('second_option', '3582', '18R')
single('vote_plus_sympathy', '3582', '19R', prefix='Simpatía (base: sin intención de voto) | ')
single('vote_plus_sympathy', '3582', '19a', prefix='Voto+simpatía | ')
single('vote_plus_sympathy', '3582', '19aR', prefix='Voto+simpatía sobre quienes mencionan partido | ')
leaders('3582', '20', '20a', ['Pedro Sánchez', 'Alberto Núñez Feijóo', 'Yolanda Díaz', 'Santiago Abascal'])
single('leader_ratings', '3582', '21', prefix='Confianza en Pedro Sánchez (base: le conocen) | ')
single('leader_ratings', '3582', '22', prefix='Confianza en Alberto Núñez Feijóo (base: le conocen) | ')
single('recall_2023', '3582', '24', prefix='Participación | ')
single('recall_2023', '3582', '24aR', prefix='Recuerdo de voto (base: votaron) | ')
single('recall_2023', '3582', '24aa', prefix='Participación+recuerdo | ')
single('vote_certainty', '3582', '25', prefix='Votaría lo mismo que en 2023 | ')
single('party_closeness', '3582', '26R')
single('vote_certainty', '3582', '27')
single('vote_certainty', '3582', '28', prefix='Cuándo decide el voto | ')
single('ideology', '3582', '30')
estimate('3582', 'es3582mar_A.txt', G + 'es3582mar_A-pdf', False)

# ---------------- NOT FOUND ----------------
for key in ['political_situation', 'interest_politics', 'feeling_politics', 'govt_evaluation',
            'govt_preference', 'identity', 'trust_institutions']:
    for st in ['3584', '3587', '3582']:
        add(key, st, '', 'NOT FOUND in this study (checked all marginal questions)', 'NOT FOUND', 'NOT FOUND')

flds = ['key', 'estudio', 'fieldwork', 'base_n', 'question_es', 'category', 'pct', 'source_url', 'secondary_source']
with open(OUT + 'cis_marginals.csv', 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=flds)
    w.writeheader()
    for r in rows:
        w.writerow(r)
print(len(rows))

# ---------------- vote by CCAA (direct intention P3R and voto+simpatía P5a) ----------------
L = load(STUD['3584']['file'])
CCAA = ['Andalucía', 'Aragón', 'Principado de Asturias', 'Illes Balears', 'Canarias', 'Cantabria',
        'Castilla-La Mancha', 'Castilla y León', 'Cataluña', 'Comunitat Valenciana', 'Extremadura', 'Galicia',
        'Comunidad de Madrid', 'Región de Murcia', 'Comunidad Foral de Navarra', 'País Vasco', 'La Rioja',
        'Ciudad autónoma de Ceuta', 'Ciudad autónoma de Melilla']
cr = []
for pid, lab in [('3R', 'Intención directa de voto (P3R, % sobre total entrevistados)'),
                 ('5a', 'Voto+simpatía (P5a, % sobre total entrevistados)')]:
    occ = all_preguntas(L, pid)
    for ci, name in enumerate(CCAA):
        i = occ[ci + 1]
        # page header just above, for verification
        q, rs, n, ex = parse_block(L, i, 1)
        for party, vals in rs:
            cr.append(dict(ccaa=name, measure=lab, party=party, pct=fmt(vals[0]), base_n=n[0],
                           estudio='3584 Preelectoral elecciones generales 2026',
                           fieldwork='2026-10-07 to 2026-10-30', source_url=STUD['3584']['url'],
                           secondary_source='no'))
with open(OUT + 'vote_by_ccaa.csv', 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=list(cr[0].keys()))
    w.writeheader()
    for r in cr:
        w.writerow(r)
print('ccaa rows', len(cr))
