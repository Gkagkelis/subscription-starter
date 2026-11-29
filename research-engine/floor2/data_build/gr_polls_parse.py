"""Parse Greek pre-election poll tables from raw Wikipedia wikitext.

Run with: python3 -I gr_polls_parse.py <raw_dir> <out_csv>
Raw wikitext files are untrusted data: only parsed as text, never executed.
Exit polls (row background #EAFFEA) and election-result rows are dropped.
Only polls whose fieldwork ended in the 14 days before the publication
blackout (blackout = the day before election day, ν.3603/2007 art.7 as
amended by ν.4255/2014 / ν.4315/2014) are kept.
"""
import csv
import datetime as dt
import re
import sys

ELECTIONS = {
    # key: (wikitext file, wiki title, election date, which table index)
    "GR_2015_09": ("Opinion_polling_for_the_September_2015_Greek_parliamentary_election.wiki",
                   "Opinion polling for the September 2015 Greek parliamentary election", "2015-09-20"),
    "GR_2019_07": ("Opinion_polling_for_the_2019_Greek_parliamentary_election.wiki",
                   "Opinion polling for the 2019 Greek parliamentary election", "2019-07-07"),
    "GR_2023_05": ("Opinion_polling_for_the_May_2023_Greek_parliamentary_election.wiki",
                   "Opinion polling for the May 2023 Greek parliamentary election", "2023-05-21"),
    "GR_2023_06": ("Opinion_polling_for_the_June_2023_Greek_parliamentary_election.wiki",
                   "Opinion polling for the June 2023 Greek parliamentary election", "2023-06-25"),
    "EP_2024_06": ("2024_European_Parliament_election_in_Greece.wiki",
                   "2024 European Parliament election in Greece", "2024-06-09"),
}

LABEL_MAP = {
    "ND": "ND", "SYRIZA": "SYRIZA", "Syriza": "SYRIZA",
    "PASOK": "PASOK_KINAL", "KINAL": "PASOK_KINAL", "DISI": "PASOK_KINAL",
    "KKE": "KKE", "EL": "EL", "MeRA25": "MERA25", "NIKI": "NIKI",
    "PE": "PLEFSI", "Sp.": "SPARTIATES", "SP": "SPARTIATES",
    "NA": "NEA_ARISTERA", "FL": "FONI", "XA": "XA", "Potami": "POTAMI",
    "ANEL": "ANEL", "EK": "EK", "LAE": "LAE", "ANT": "ANTARSYA", "Antarsya": "ANTARSYA",
    "EKE": "EKE", "ED": "ED", "R": "RECREATE", "DIMO": "DIMO", "KOS": "KOSMOS",
    "PAT": "PATRIOTES", "KIDISO": "KIDISO",
}
PARTY_COLS = ["ND", "SYRIZA", "PASOK_KINAL", "KKE", "EL", "MERA25", "NIKI", "PLEFSI",
              "SPARTIATES", "NEA_ARISTERA", "FONI", "XA", "POTAMI", "ANEL", "EK", "LAE",
              "ANTARSYA", "EKE", "ED", "RECREATE", "DIMO", "KOSMOS", "PATRIOTES", "KIDISO"]

MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def split_top(s, sep="|"):
    """Split on sep outside [[ ]] and {{ }}."""
    out, depth_sq, depth_cu, cur, i = [], 0, 0, "", 0
    while i < len(s):
        two = s[i:i + 2]
        if two == "[[":
            depth_sq += 1; cur += two; i += 2; continue
        if two == "]]":
            depth_sq -= 1; cur += two; i += 2; continue
        if two == "{{":
            depth_cu += 1; cur += two; i += 2; continue
        if two == "}}":
            depth_cu -= 1; cur += two; i += 2; continue
        if s.startswith(sep, i) and depth_sq == 0 and depth_cu == 0:
            out.append(cur); cur = ""; i += len(sep); continue
        cur += s[i]; i += 1
    out.append(cur)
    return out


def header_label(h):
    h = h.lstrip("!")
    parts = split_top(h)
    content = parts[-1].strip()
    m = re.search(r"\[\[([^\]]*)\]\]", content)
    if not m:
        return content
    inner = m.group(1).split("|")
    if inner[0].startswith("File:"):
        last = inner[-1]
        if last.startswith("link="):
            return last[5:].split("|")[-1]
        return last
    return inner[-1]


def cell_content(c):
    parts = split_top(c)
    if len(parts) > 1:
        attrs = "|".join(parts[:-1])
        if "Party shading" in attrs or "=" in attrs or attrs.strip() == "":
            return attrs, parts[-1]
    return "", c


def first_num(s):
    s = re.sub(r"<ref.*?(</ref>|/>)", "", s, flags=re.S)
    s = s.split("<br")[0].replace("'''", "")
    s = re.sub(r"\{\{[^}]*\}\}", "", s)
    m = re.search(r"\d+(?:[.,]\d+)?", s)
    if not m:
        return None, s.strip()
    raw = s.strip()
    return float(m.group(0).replace(",", ".")), raw


def end_date(s):
    s = re.sub(r"\{\{small\|[^}]*\}\}", "", s)
    s = re.sub(r"<ref.*?(</ref>|/>)", "", s, flags=re.S)
    yrs = re.findall(r"\d{4}", s)
    dm = re.findall(r"(\d{1,2})\s*([A-Za-z]{3})[a-z]*", s)
    if not yrs or not dm:
        return None
    d, mon = dm[-1]
    try:
        return dt.date(int(yrs[-1]), MONTHS[mon.lower()], int(d))
    except (KeyError, ValueError):
        return None


def build_refs(text):
    refs = {}
    for m in re.finditer(r'<ref name\s*=\s*"?([^">/]+?)"?\s*>(.*?)</ref>', text, flags=re.S):
        u = re.search(r"url\s*=\s*([^\s|}]+)", m.group(2)) or re.search(r"\[(https?://[^\s\]]+)", m.group(2))
        if u:
            refs[m.group(1).strip()] = u.group(1)
    return refs


def cell_url(c, refs):
    u = re.search(r"url\s*=\s*([^\s|}]+)", c) or re.search(r"\[(https?://[^\s\]]+)", c)
    if u:
        return u.group(1)
    n = re.search(r'<ref name\s*=\s*"?([^">/]+?)"?\s*/>', c)
    if n:
        return refs.get(n.group(1).strip(), "")
    return ""


def parse(path, key, title, edate):
    text = open(path, encoding="utf-8").read()
    refs = build_refs(text)
    if key == "EP_2024_06":
        text = text[text.index("== Opinion polling =="):]
    start = text.index("{|")
    end = text.index("\n|}", start)
    table = text[start:end]
    rows = re.split(r"\n\|-", table)
    headers = []
    for line in table.split("\n"):
        if line.startswith("!") and ("rowspan" in line or "[[" in line or "#01AAFA" in line):
            if "party color" in line or ("background" in line and "[[" not in line):
                continue
            headers.append(header_label(line))
    # first three are pollster/date/sample; then parties; then lead/other
    blackout = dt.date.fromisoformat(edate) - dt.timedelta(days=1)
    win_start = blackout - dt.timedelta(days=14)
    out = []
    for r in rows[1:]:
        lines = r.split("\n")
        rowattr = lines[0]
        if "EAFFEA" in rowattr.upper():
            continue  # exit poll
        cells = []
        for line in lines[1:]:
            if line.startswith("|") and not line.startswith("|}"):
                for c in split_top(line[1:], "||"):
                    cells.append(c)
            elif cells and not line.startswith("!"):
                cells[-1] += "\n" + line
        if len(cells) < 6:
            continue
        name_cell = cells[0]
        if "election" in name_cell.lower() and "[[" in name_cell:
            continue
        fe = end_date(cell_content(cells[1])[1])
        if fe is None or not (win_start <= fe < blackout):
            continue
        name = re.sub(r"<ref.*?(</ref>|/>)", "", name_cell, flags=re.S)
        name = re.sub(r"<ref[^>]*>.*", "", name, flags=re.S).strip()
        name = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", name)
        if "/" in name:
            pollster, client = [x.strip() for x in name.split("/", 1)]
        else:
            pollster, client = name, ""
        ss = re.sub(r"[^\d]", "", cell_content(cells[2])[1].split("<")[0])
        rec = {"election": key, "election_date": edate, "blackout_start": blackout.isoformat(),
               "pollster": pollster, "client": client, "fieldwork_raw": cell_content(cells[1])[1].strip(),
               "fieldwork_end": fe.isoformat(), "sample_size": ss,
               "base": "wiki_valid_vote", "range_flag": ""}
        party_headers = headers[3:]
        for i, h in enumerate(party_headers):
            code = LABEL_MAP.get(h)
            if code is None or 3 + i >= len(cells):
                continue
            v, raw = first_num(cell_content(cells[3 + i])[1])
            if v is None:
                continue
            if re.search(r"\d\s*[–-]\s*(<br/>)?\s*\d", raw):
                rec["range_flag"] = "range_low_bound_recorded"
            if rec.get(code) in (None, ""):
                rec[code] = v
        rec["source_url"] = cell_url(name_cell, refs)
        rec["wiki_page"] = "https://en.wikipedia.org/wiki/" + title.replace(" ", "_")
        out.append(rec)
    return headers, out


def main():
    raw_dir, out_csv = sys.argv[1], sys.argv[2]
    allrows = []
    for key, (fn, title, edate) in ELECTIONS.items():
        headers, rows = parse(f"{raw_dir}/{fn}", key, title, edate)
        print(key, "headers:", headers, "n=", len(rows), file=sys.stderr)
        allrows += rows
    cols = ["election", "election_date", "blackout_start", "pollster", "client", "fieldwork_raw",
            "fieldwork_end", "sample_size", "base", "range_flag"] + PARTY_COLS + ["source_url", "wiki_page"]
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in allrows:
            w.writerow(r)


if __name__ == "__main__":
    main()
