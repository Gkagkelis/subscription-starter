#!/usr/bin/env python3
"""After ypes_download.py: fetch the official metadata files of every
municipality (stat/<t>/dhm_<id>.js) and municipal unit (stat/<t>/den_<id>.js)
referenced by the downloaded stations. Needed because the 2024 station files
do not carry municipality / municipal-unit names.

Usage: python3 -I ypes_fetch_areas.py <election>
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ypes_download import ELECTIONS, RAW, fetch  # noqa: E402


def main(election):
    host, prefix, t = ELECTIONS[election]
    d = os.path.join(RAW, election)
    dhm, den = set(), set()
    with open(os.path.join(d, "stat.jsonl"), encoding="utf-8") as f:
        for line in f:
            o = json.loads(line)
            if o.get("DHM_ID"):
                dhm.add(o["DHM_ID"])
            if o.get("DEN_ID"):
                den.add(o["DEN_ID"])
    out = os.path.join(d, "areas.jsonl")
    done = set()
    if os.path.exists(out):
        with open(out, encoding="utf-8") as f:
            for line in f:
                o = json.loads(line)
                done.add((o["_kind"], o["_id"]))
    with open(out, "a", encoding="utf-8") as fo:
        for kind, ids in (("dhm", dhm), ("den", den)):
            for i in sorted(ids):
                if (kind, i) in done:
                    continue
                data = fetch(f"{host}{prefix}/stat/{t}/{kind}_{i}.js")
                time.sleep(0.15)
                if data is None:
                    print("404", kind, i)
                    continue
                o = json.loads(data.decode("utf-8-sig"))
                o["_kind"], o["_id"] = kind, i
                fo.write(json.dumps(o, ensure_ascii=False) + "\n")
    print(election, len(dhm), "municipalities,", len(den), "municipal units")


if __name__ == "__main__":
    main(sys.argv[1])
