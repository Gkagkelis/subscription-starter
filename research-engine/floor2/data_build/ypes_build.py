#!/usr/bin/env python3
"""Build compact per-unit result tables from the raw downloads made by
ypes_download.py.

Outputs (in research-engine/floor2/data/):
  gr_results_<election>.csv.gz       one row per polling station (εκλογικό τμήμα)
  gr_results_<election>_ekd.csv.gz   one row per εκλογικό διαμέρισμα (EKD; the
                                     local/municipal community level), summed
                                     from the stations; the unit that is stable
                                     across elections
  gr_parties_<election>.csv          PARTY_ID -> column code -> official name
  gr_checks_<election>.json          sums of stations vs official national and
                                     constituency aggregates

Usage: python3 -I ypes_build.py <election> [<election> ...]
"""
import csv
import gzip
import json
import os
import re
import sys
from collections import OrderedDict, defaultdict

RAW = "/home/user/subscription-starter/.synthetic-lab-data/raw/ypes"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
OUT = os.path.normpath(OUT)

# Stable Ministry PARTY_IDs (identical across the 2019-2024 sites) -> short codes
MAIN = OrderedDict([
    (2, "ND"), (4, "SYRIZA"), (106, "PASOK"), (3, "KKE"), (108, "EL"),
    (131, "NIKI"), (123, "PLEFSI"), (122, "MERA25"), (157, "SPARTIATES"),
    (166, "NEA_ARISTERA"), (158, "FONI_LOGIKIS"),
    (41, "XA"), (100, "LAE"), (15, "EK"), (44, "ANTARSYA"),
])

STATION_RE = re.compile(
    r'(\d+):\{id:(\d+(?:e\d+)?),name:"((?:[^"\\]|\\.)*)",districtId:(\d+),type:"([^"]*)"\}')
PARTY_RE = re.compile(
    r'(\d+):\{id:(\d+),name:(?:"((?:[^"\\]|\\.)*)"|\'((?:[^\'\\]|\\.)*)\'),'
    r'shortName:(?:"((?:[^"\\]|\\.)*)"|\'((?:[^\'\\]|\\.)*)\')')
DISTRICT_RE = re.compile(r'(\d+):\{id:(\d+),name:"((?:[^"\\]|\\.)*)",order:(\d+),countTm:(\d+)\}')


def jl(fn):
    out = {}
    with open(fn, encoding="utf-8") as f:
        for line in f:
            o = json.loads(line)
            out[o["_tm"]] = o
    return out


def js_obj(path):
    with open(path, "rb") as f:
        return json.loads(f.read().decode("utf-8-sig"))


def pen_names():
    t = open(os.path.join(RAW, "p2023_regional", "model.el.js"), encoding="utf-8").read()
    i = t.find("g={701:")
    seg = t[i:t.find("}}", i) + 2]
    pens = {int(a): n for a, b, n in re.findall(r'(\d+):\{id:(\d+),name:"([^"]*)"', seg)}
    i = t.find("N={1:")
    seg = t[i:t.find("}}", i) + 2]
    regs = {int(a): n for a, b, n in re.findall(r'(\d+):\{id:(\d+),name:"([^"]*)"', seg)}
    return pens, regs


def prefix_of(d):
    """aux file-name prefix, e.g. '2023__june' or 'current'."""
    for fnm in os.listdir(os.path.join(d, "aux")):
        m = re.match(r"(.+)__dyn1__[ve]__epik_1\.js$", fnm)
        if m:
            return m.group(1)
    raise RuntimeError("no epik_1 file")


def cols_placeholder(base_cols):
    return base_cols


def build(election):
    d = os.path.join(RAW, election)
    model = open(os.path.join(d, "aux", "model.el.js"), encoding="utf-8").read()
    # parties: first occurrence of each id is the party dictionary
    parties = OrderedDict()
    for k, pid, n1, n2, s1, s2 in PARTY_RE.findall(model):
        name, short = n1 or n2, s1 or s2
        if k == pid and int(pid) not in parties:
            parties[int(pid)] = (short.strip(), name.strip())
    # constituency names from the official per-constituency metadata files
    districts = {}
    for fnm in os.listdir(os.path.join(d, "aux")):
        m = re.search(r"__stat__[ve]__ep_(\d+)\.js$", fnm)
        if m:
            districts[int(m.group(1))] = js_obj(os.path.join(d, "aux", fnm)).get("Descr", "")
    bundle = {int(float(s[1])): s for s in STATION_RE.findall(model)}  # ids may be minified (61e3)
    pens, regs = pen_names()
    # municipality / municipal-unit names (ypes_fetch_areas.py)
    area_names = {}
    afn = os.path.join(d, "areas.jsonl")
    if os.path.exists(afn):
        with open(afn, encoding="utf-8") as f:
            for line in f:
                o = json.loads(line)
                area_names[(o["_kind"], o["_id"])] = o.get("Descr") or ""

    stat = jl(os.path.join(d, "stat.jsonl"))
    dyn = jl(os.path.join(d, "dyn.jsonl"))
    ids = sorted(bundle)
    missing_stat = [i for i in ids if i not in stat]
    missing_dyn = [i for i in ids if i not in dyn]

    # party ids that actually appear in station results
    seen = set()
    for r in dyn.values():
        for p in r.get("party", []):
            seen.add(p["PARTY_ID"])
    pids = [p for p in parties if p in seen] + sorted(seen - set(parties))
    code = {}
    for p in pids:
        code[p] = MAIN.get(p, f"P{p}")
    named = [p for p in MAIN if p in seen]
    minor = [p for p in pids if p not in MAIN]

    base_cols = ["unit_id", "unit_name", "unit_type", "ekd_id", "ekd_name", "den_id",
                 "municipal_unit", "dhm_id", "municipality", "pen_id", "regional_unit",
                 "region", "constituency_id", "constituency", "station_seq",
                 "registered", "voters", "valid", "blank", "invalid", "roll_catal_v"]
    party_cols = [code[p] for p in named] + ["OTHERS"] + [code[p] for p in minor]
    rows = []
    for i in ids:
        s, r = stat.get(i), dyn.get(i)
        if s is None or r is None:
            continue
        b = bundle[i]
        dist = int(b[3])
        pv = {p["PARTY_ID"]: int(p["VOTES"] or 0) for p in r.get("party", [])}
        pen = s.get("PEN_ID") or 0
        muni = s.get("dhm_Descr") or area_names.get(("dhm", s.get("DHM_ID")), "")
        if not muni and s.get("city_Descr"):
            muni = f'{s.get("city_Descr")} ({s.get("country_Descr") or ""})'
        row = OrderedDict(
            unit_id=i,
            unit_name=s.get("Descr") or b[2],
            unit_type=s.get("TM_KIND") or b[4],
            ekd_id=s.get("EKD_ID") or "",
            ekd_name=(s.get("EKD_Descr") or s.get("ekd_Descr") or "").strip(),
            den_id=s.get("DEN_ID") or "",
            municipal_unit=s.get("den_Descr") or area_names.get(("den", s.get("DEN_ID")), ""),
            dhm_id=s.get("DHM_ID") or "",
            municipality=muni,
            pen_id=pen or "",
            regional_unit=pens.get(pen, ""),
            region=regs.get(pen // 100, "") if pen else "",
            constituency_id=dist,
            constituency=districts.get(dist, s.get("ep_Descr") or ""),
            station_seq=s.get("EP_SEQ", ""),
            registered=int(r.get("Gramenoi") or 0),
            voters=int(r.get("TotalVotes") or 0),
            valid=int(r.get("Egkyra") or 0),
            blank=int(r.get("Leyka") or 0),
            invalid=int(r.get("Akyra") or 0),
            roll_catal_v=s.get("CATAL_V", ""),
        )
        for p in named:
            row[code[p]] = pv.get(p, 0)
        row["OTHERS"] = sum(pv.get(p, 0) for p in minor)
        for p in minor:
            row[code[p]] = pv.get(p, 0)
        rows.append(row)

    # Residual rows: official constituency total (dyn/.../ep_<d>.js) minus the
    # sum of the stations that have a per-station file. Non-zero only where
    # the site publishes no per-station result for some stations (May 2023:
    # special Ε / Μ stations). Derived by subtraction of official figures.
    tk = "v" if election[0] == "v" else "e"
    residual_rows = []
    sums = defaultdict(lambda: defaultdict(int))
    for row in rows:
        for c in ["registered", "voters", "valid", "blank", "invalid"] + party_cols:
            sums[row["constituency_id"]][c] += row[c]
    for did in sorted(districts):
        efn = os.path.join(d, "aux", f"{prefix_of(d)}__dyn__{tk}__ep_{did}.js")
        if not os.path.exists(efn):
            continue
        o = js_obj(efn)
        off = {"registered": o.get("Gramenoi") or 0, "valid": o.get("Egkyra") or 0,
               "blank": o.get("Leyka") or 0, "invalid": o.get("Akyra") or 0}
        off["voters"] = off["valid"] + off["blank"] + off["invalid"]
        opv = {p["PARTY_ID"]: int(p["VOTES"] or 0) for p in o.get("party", [])}
        res = OrderedDict((c, "") for c in cols_placeholder(base_cols))
        res.update(unit_id=f"R{did}", unit_name=f"RESIDUAL: official constituency total minus published stations ({districts[did]})",
                   unit_type="RESIDUAL", constituency_id=did, constituency=districts[did])
        nz = False
        for c in ("registered", "voters", "valid", "blank", "invalid"):
            res[c] = off[c] - sums[did][c]
            nz |= res[c] != 0
        res["roll_catal_v"] = ""
        oth = 0
        for p in named:
            res[code[p]] = opv.get(p, 0) - sums[did][code[p]]
            nz |= res[code[p]] != 0
        for p in minor:
            res[code[p]] = opv.get(p, 0) - sums[did][code[p]]
            oth += res[code[p]]
            nz |= res[code[p]] != 0
        res["OTHERS"] = oth
        if nz:
            residual_rows.append(res)
    rows.extend(residual_rows)

    os.makedirs(OUT, exist_ok=True)
    cols = base_cols + party_cols
    fn = os.path.join(OUT, f"gr_results_{election}.csv.gz")
    with gzip.open(fn, "wt", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)

    # EKD aggregate (geographic stations only; special / postal / abroad
    # stations have no EKD and are kept in a per-constituency remainder row)
    num = ["registered", "voters", "valid", "blank", "invalid"] + party_cols
    agg = OrderedDict()
    for row in rows:
        if row["ekd_id"]:
            key = ("EKD", row["ekd_id"])
            meta = {k: row[k] for k in ("ekd_id", "ekd_name", "den_id", "municipal_unit", "dhm_id",
                                        "municipality", "pen_id", "regional_unit", "region",
                                        "constituency_id", "constituency")}
            meta["unit_id"] = f'E{row["ekd_id"]}'
            meta["unit_name"] = row["ekd_name"]
            meta["unit_type"] = "EKD"
        else:
            ut = row["unit_type"]
            if ut == "Κ" and row["constituency"] == "Εξωτερικού":
                ut = "ABROAD"  # in-person stations abroad (2023)
            key = ("NONGEO", row["constituency_id"], ut)
            meta = {"unit_id": f'X{row["constituency_id"]}_{ut}',
                    "unit_name": f'non-geographic stations type {ut} ({row["constituency"]})',
                    "unit_type": "NONGEO_" + ut,
                    "constituency_id": row["constituency_id"], "constituency": row["constituency"]}
        a = agg.get(key)
        if a is None:
            a = OrderedDict((c, "") for c in ["unit_id", "unit_name", "unit_type", "ekd_id", "ekd_name",
                                               "den_id", "municipal_unit", "dhm_id", "municipality",
                                               "pen_id", "regional_unit", "region", "constituency_id",
                                               "constituency", "n_stations"])
            a.update(meta)
            a["n_stations"] = 0
            for c in num:
                a[c] = 0
            agg[key] = a
        a["n_stations"] += 1
        for c in num:
            a[c] += row[c]
    fn2 = os.path.join(OUT, f"gr_results_{election}_ekd.csv.gz")
    acols = list(next(iter(agg.values())).keys())
    with gzip.open(fn2, "wt", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=acols)
        w.writeheader()
        w.writerows(agg.values())

    with open(os.path.join(OUT, f"gr_parties_{election}.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["party_id", "column", "short_name", "official_name", "in_OTHERS"])
        for p in pids:
            sn, nm = parties.get(p, ("", ""))
            w.writerow([p, code[p], sn, nm, int(p not in MAIN)])

    # ---- checks against the official aggregates
    checks = {"election": election, "stations_in_bundle": len(ids), "stations_built": len(rows),
              "missing_stat": missing_stat, "missing_dyn": missing_dyn, "ekd_units": sum(1 for k in agg if k[0] == "EKD"),
              "nongeo_units": sum(1 for k in agg if k[0] == "NONGEO")}
    tot = defaultdict(int)
    ptot = defaultdict(int)
    for i in ids:
        r = dyn.get(i)
        if r is None:
            continue
        for k in ("Gramenoi", "TotalVotes", "Egkyra", "Akyra", "Leyka"):
            tot[k] += int(r.get(k) or 0)
        for p in r.get("party", []):
            ptot[p["PARTY_ID"]] += int(p["VOTES"] or 0)
    aux = os.path.join(d, "aux")
    epik = None
    for fnm in os.listdir(aux):
        if "dyn1" in fnm and fnm.endswith("epik_1.js"):
            epik = js_obj(os.path.join(aux, fnm))
    nat = {"official_file": "dyn1/.../epik_1.js", "updated": epik.get("Updated"),
           "NumTm": epik.get("NumTm"), "fields": {}, "parties": {}}
    for k in ("Gramenoi", "Egkyra", "Akyra", "Leyka"):
        nat["fields"][k] = {"official": epik.get(k), "stations_sum": tot[k], "diff": tot[k] - (epik.get(k) or 0)}
    nat["fields"]["TotalVotes(sum of stations)"] = tot["TotalVotes"]
    nat["fields"]["Egkyra+Akyra+Leyka (stations)"] = tot["Egkyra"] + tot["Akyra"] + tot["Leyka"]
    for p in epik.get("party", []):
        pid = p["PARTY_ID"]
        nat["parties"][code.get(pid, f"P{pid}")] = {"official": p["VOTES"], "stations_sum": ptot.get(pid, 0),
                                                    "diff": ptot.get(pid, 0) - p["VOTES"]}
    checks["national"] = nat
    # same comparison on the published table (stations + RESIDUAL rows)
    wr = {"n_residual_rows": len(residual_rows), "fields": {}, "party_diffs": {}}
    for c, k in (("registered", "Gramenoi"), ("valid", "Egkyra"), ("blank", "Leyka"), ("invalid", "Akyra")):
        s_ = sum(r[c] for r in rows)
        wr["fields"][c] = {"official": epik.get(k), "table_sum": s_, "diff": s_ - (epik.get(k) or 0)}
    for p in epik.get("party", []):
        c = code.get(p["PARTY_ID"])
        s_ = sum(r[c] for r in rows) if c else 0
        if s_ != p["VOTES"]:
            wr["party_diffs"][c or f'P{p["PARTY_ID"]}'] = s_ - p["VOTES"]
    checks["national_table_incl_residual"] = wr
    print("   table incl. residual:", wr["fields"], "party diffs:", wr["party_diffs"] or "none")
    # constituency level
    bydist = defaultdict(lambda: defaultdict(int))
    for row in rows:
        dd = bydist[row["constituency_id"]]
        for c in ("registered", "valid", "blank", "invalid"):
            dd[c] += row[c]
    dist_diff = {}
    for did in sorted(bydist):
        fnm = os.path.join(aux, [x for x in os.listdir(aux) if x.endswith(f"__dyn__{'v' if election[0]=='v' else 'e'}__ep_{did}.js")][0]) \
            if any(x.endswith(f"__ep_{did}.js") and "__dyn__" in x for x in os.listdir(aux)) else None
        if not fnm:
            continue
        o = js_obj(fnm)
        diff = {c: bydist[did][c] - (o.get(k) or 0) for c, k in
                (("registered", "Gramenoi"), ("valid", "Egkyra"), ("blank", "Leyka"), ("invalid", "Akyra"))}
        if any(diff.values()):
            dist_diff[did] = diff
    checks["constituencies_with_differences"] = dist_diff
    with open(os.path.join(OUT, f"gr_checks_{election}.json"), "w", encoding="utf-8") as f:
        json.dump(checks, f, ensure_ascii=False, indent=1)
    print(election, "rows", len(rows), "ekd", checks["ekd_units"], "missing", len(missing_stat), len(missing_dyn))
    for k, v in nat["fields"].items():
        print("  ", k, v)
    bad = {k: v for k, v in nat["parties"].items() if v["diff"]}
    print("   party diffs:", bad if bad else "none", "| constituencies with diffs:", len(dist_diff))


if __name__ == "__main__":
    for e in sys.argv[1:]:
        build(e)
