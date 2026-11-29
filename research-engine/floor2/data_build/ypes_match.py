#!/usr/bin/env python3
"""Cross-election matching report for the unit tables built by ypes_build.py.

Two candidate keys are evaluated between every pair of elections:
  * EKD level: ekd_id (εκλογικό διαμέρισμα code, Kallikratis/Kleisthenis based)
  * station level: unit_id (TM_ID = constituency*10000 + station number) and the
    stricter (unit_id, ekd_id) pair, i.e. same station number in the same EKD

Writes research-engine/floor2/data/gr_match_report.json and prints a summary.
Usage: python3 -I ypes_match.py v2019 v2023a v2023b e2024
"""
import csv
import gzip
import json
import os
import sys
from itertools import combinations

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"))


def load(fn):
    with gzip.open(fn, "rt", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main(els):
    st = {e: load(os.path.join(OUT, f"gr_results_{e}.csv.gz")) for e in els}
    ek = {e: load(os.path.join(OUT, f"gr_results_{e}_ekd.csv.gz")) for e in els}
    rep = {}
    for a, b in combinations(els, 2):
        r = {}
        # EKD
        A = {x["ekd_id"]: x for x in ek[a] if x["unit_type"] == "EKD"}
        B = {x["ekd_id"]: x for x in ek[b] if x["unit_type"] == "EKD"}
        common = set(A) & set(B)
        regA = sum(int(A[k]["registered"]) for k in A)
        regB = sum(int(B[k]["registered"]) for k in B)
        r["ekd"] = {
            "n_a": len(A), "n_b": len(B), "common": len(common),
            "share_registered_a_matched": round(sum(int(A[k]["registered"]) for k in common) / regA, 4),
            "share_registered_b_matched": round(sum(int(B[k]["registered"]) for k in common) / regB, 4),
            "name_disagreements": sum(1 for k in common if A[k]["ekd_name"].strip().upper() != B[k]["ekd_name"].strip().upper()),
        }
        # registered-voter stability of matched EKDs (ratio b/a)
        ratios = sorted(int(B[k]["registered"]) / max(1, int(A[k]["registered"])) for k in common)
        if ratios:
            n = len(ratios)
            r["ekd"]["registered_ratio_b_over_a_p05_p50_p95"] = [round(ratios[int(n * q)], 3) for q in (0.05, 0.5, 0.95)]
        # stations
        SA = {x["unit_id"]: x for x in st[a]}
        SB = {x["unit_id"]: x for x in st[b]}
        cid = set(SA) & set(SB)
        cpair = [k for k in cid if SA[k]["ekd_id"] == SB[k]["ekd_id"] and SA[k]["ekd_id"]]
        reg_ok = [k for k in cpair if abs(int(SA[k]["registered"]) - int(SB[k]["registered"]))
                  <= max(10, 0.05 * int(SA[k]["registered"]))]
        r["stations"] = {"n_a": len(SA), "n_b": len(SB), "same_unit_id": len(cid),
                         "same_unit_id_and_ekd": len(cpair),
                         "same_id_ekd_and_registered_within_5pct": len(reg_ok)}
        rep[f"{a}~{b}"] = r
        print(a, b, json.dumps(r, ensure_ascii=False))
    with open(os.path.join(OUT, "gr_match_report.json"), "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1:])
