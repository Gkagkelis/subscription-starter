"""Parse CIS 'Avance de resultados' pdftotext -layout output into rows.
Usage: imported by build.py. Reads text files only (untrusted data, no exec)."""
import re

NUM = r'(?:\d{1,3}(?:\.\d{3})*,\d+|\d+,\d+|-)'
NRE = re.compile(r'^\s*\(N\)\s+(.*)$')
SKIP = re.compile(r'(Pág \d+|^\s*Estudio nº|^\s*DE [A-ZÁÉÍÓÚ ]+\s+Octubre 2026)')
HDR_WORDS = ('problema', 'Primer lugar', 'Segundo lugar', 'TOTAL', 'Primer', 'Segundo', 'Tercer')


def to_float(s):
    s = s.strip()
    if s == '-':
        return 0.0
    return float(s.replace('.', '').replace(',', '.'))


def find_pregunta(lines, pid, occurrence=1, start=0):
    pat = re.compile(r'^\s*Pregunta ' + re.escape(pid) + r'\s*$')
    c = 0
    for i in range(start, len(lines)):
        if pat.match(lines[i]):
            c += 1
            if c == occurrence:
                return i
    raise KeyError(pid)


def all_preguntas(lines, pid):
    pat = re.compile(r'^\s*Pregunta ' + re.escape(pid) + r'\s*$')
    return [i for i, l in enumerate(lines) if pat.match(l)]


def parse_block(lines, idx, ncols=1):
    """Return (question, rows[(label, [vals])], n_list, extras{Media,Desv,N2})."""
    rowre = re.compile(r'^\s*(.*?\S)\s{2,}((?:' + NUM + r'\s+){' + str(ncols - 1) + r'}' + NUM + r')\s*$')
    q = []
    rows = []
    n = None
    extras = {}
    i = idx + 1
    in_q = True
    prev_cat = False
    while i < len(lines):
        l = lines[i]
        i += 1
        if SKIP.search(l):
            continue
        if in_q:
            m = rowre.match(l)
            st = l.strip()
            if m or (st and '   ' in st) or (st == '' and q):
                in_q = False
            else:
                if st:
                    q.append(st)
                continue
            if not m:
                continue
        nm = NRE.match(l)
        if nm:
            ns = re.findall(r'\(([\d.]+)\)', nm.group(1))
            if n is None:
                n = [int(x.replace('.', '')) for x in ns]
                # look ahead for Media / Desviación / (N)
                j = i
                while j < len(lines) and j < i + 6:
                    lj = lines[j]
                    mm = re.match(r'^\s*Media\s+(' + NUM + r')\s*$', lj)
                    md = re.match(r'^\s*Desviación típica\s+(' + NUM + r')\s*$', lj)
                    mn = NRE.match(lj)
                    if mm:
                        extras['Media'] = to_float(mm.group(1))
                    elif md:
                        extras['Desviación típica'] = to_float(md.group(1))
                    elif mn and 'Media' in extras:
                        extras['N_media'] = int(re.findall(r'\(([\d.]+)\)', mn.group(1))[0].replace('.', ''))
                        break
                    j += 1
            break
        m = rowre.match(l)
        if m:
            vals = [to_float(v) for v in m.group(2).split()]
            rows.append([m.group(1).strip(), vals])
            prev_cat = True
            continue
        st = l.strip()
        if not st:
            prev_cat = False
            continue
        if prev_cat and rows and not any(w in st for w in HDR_WORDS) and not re.search(r'\d,\d', st):
            rows[-1][0] = rows[-1][0] + ' ' + st
            continue
    return ' '.join(q), rows, n, extras


def parse_means(lines, idx, names):
    """After a ratings grid, read 'Name  mean  sd (N)' rows for given names."""
    out = {}
    for j in range(idx, min(idx + 120, len(lines))):
        l = lines[j]
        for nm in names:
            m = re.match(r'^\s*' + re.escape(nm) + r'\s+(\d+,\d+)\s+(\d+,\d+)\s+\(([\d.]+)\)\s*$', l)
            if m and nm not in out:
                out[nm] = (to_float(m.group(1)), to_float(m.group(2)), int(m.group(3).replace('.', '')))
    return out


def parse_conoce(lines, idx, names):
    out = {}
    for j in range(idx, min(idx + 20, len(lines))):
        l = lines[j]
        for nm in names:
            m = re.match(r'^\s*' + re.escape(nm) + r'\s+(\d+,\d+)\s+(\d+,\d+)\s+(\d+,\d+|-)\s+\(([\d.]+)\)\s*$', l)
            if m and nm not in out:
                out[nm] = (to_float(m.group(1)), int(m.group(4).replace('.', '')))
    return out
