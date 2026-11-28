import csv, re
RAW = '/home/user/subscription-starter/studies/spain_pulso_29n_2026/sources/cis/raw/'
OUT = '/home/user/subscription-starter/studies/spain_pulso_29n_2026/sources/cis/ideology_crosstab.csv'
G = 'https://www.cis.es/documents/d/guest/'
CELL = r'(?:\(?[\d.]+,\d+\)?|\([\d.]+\)|-)'

def val(s):
    s = s.strip('()')
    return s.replace('.', '').replace(',', '.') if s != '-' else '0 (-)'

out = []
# (a) C3 ideology by recall 2023 (es3584vp_A)
L = open(RAW + 'es3584vp_A.txt', encoding='utf-8').read().split('\n')
i = [k for k, l in enumerate(L) if re.match(r'^\s*Pregunta C3\s*$', l)][0]
panels = [['TOTAL', 'PP', 'PSOE', 'VOX', 'Sumar', 'ERC', 'Junts', 'EH Bildu', 'EAJ-PNV', 'BNG', 'CCa'],
          ['UPN', 'PACMA', 'Otro partido', 'En blanco', 'Nulo', 'No votó', 'No tenía edad', 'No tenía derecho a voto',
           'No recuerda', 'N.C.']]
p = 0
rowlab = re.compile(r'^\s*(\d+ Izquierda|\d+ Derecha|\d+|N\.S\.|N\.C\.|\(N\)|Media|Desviación típica)\s+(.*)$')
nrows_in_panel = 0
prev = ''
for l in L[i:i + 60]:
    m = rowlab.match(l)
    if not m:
        continue
    cells = re.findall(CELL, m.group(2))
    cols = panels[p]
    if len(cells) != len(cols):
        continue
    lab = m.group(1)
    if lab == '(N)' and prev == 'Desviación típica':
        lab = '(N) base media'
    prev = m.group(1)
    for c, v in zip(cols, cells):
        out.append(dict(table='C3 ideología (1-10) por recuerdo de voto 2023 (participación+recuerdo, recodificada); column %',
                        row=lab, column=c, value=val(v), estudio='3584 Preelectoral elecciones generales 2026',
                        fieldwork='2026-10-07 to 2026-10-30', source_url=G + 'es3584vp_A-pdf', secondary_source='no'))
    nrows_in_panel += 1
    if lab == '(N) base media' and p == 0:
        p = 1; nrows_in_panel = 0
    elif lab == '(N) base media' and p == 1:
        break

# (b) P3R vote intention by ideology (es3584creencias_A)
L = open(RAW + 'es3584creencias_A.txt', encoding='utf-8').read().split('\n')
i = [k for k, l in enumerate(L) if re.match(r'^\s*Pregunta 3R\s*$', l)][0]
cols = ['TOTAL', '1 Izquierda', '2', '3', '4', '5', '6', '7', '8', '9', '10 Derecha', 'N.S.', 'N.C.']
rre = re.compile(r'^(\S.*?)\s{2,}((?:' + CELL + r'\s+){12}' + CELL + r')\s*$')
rows = []
for l in L[i + 6:i + 120]:
    if l.strip().startswith('(N)'):
        cells = re.findall(r'\([\d.]+\)', l)
        rows.append(['(N)', cells]); break
    m = rre.match(l)
    if m:
        rows.append([m.group(1).strip(), re.findall(CELL, m.group(2))])
    elif l.strip() and rows and not re.search(r'\d,\d', l) and not l.startswith(' '):
        rows[-1][0] += ' ' + l.strip()
for lab, cells in rows:
    for c, v in zip(cols, cells):
        out.append(dict(table='P3R intención directa de voto por escala de autoubicación ideológica (1-10); column %',
                        row=lab, column=c, value=val(v), estudio='3584 Preelectoral elecciones generales 2026',
                        fieldwork='2026-10-07 to 2026-10-30', source_url=G + 'es3584creencias_A-pdf', secondary_source='no'))
with open(OUT, 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
    w.writeheader(); w.writerows(out)
print(len(out))
