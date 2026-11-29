#!/usr/bin/env python3
"""Polite downloader for official Greek election results (Ministry of Interior,
results platform operated by SingularLogic) at polling-station level.

The official results sites (ekloges.ypes.gr and the archive host
ekloges-prev.singularlogic.eu) are static apps served from Akamai NetStorage.
Every polling station (εκλογικό τμήμα) has two small JSON files:

  {prefix}/stat/{t}/{district}/tm_{TM_ID}.js   static metadata: hierarchy ids
                                              (EKD/DEN/DHM/PEN/EP), names,
                                              registered voters on the roll
  {prefix}/dyn/{t}/{district}/tm_{TM_ID}.js    results: Gramenoi (registered),
                                              TotalVotes, Egkyra (valid),
                                              Akyra (invalid), Leyka (blank),
                                              votes per PARTY_ID

The list of stations (TM_ID + district id) is embedded in the app bundle
`{prefix}/{t}/home/dist/model.el.js`.

Raw responses are appended, one JSON object per line, to
  RAW/<election>/stat.jsonl and RAW/<election>/dyn.jsonl
(the downloader is resumable: ids already present are skipped).

Usage:  python3 -I ypes_download.py <election> [--workers N]
        election in: v2019, v2023a, v2023b, e2024
"""
import argparse
import json
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

RAW = "/home/user/subscription-starter/.synthetic-lab-data/raw/ypes"

ELECTIONS = {
    # national election 7 July 2019
    "v2019": ("https://ekloges-prev.singularlogic.eu", "/2019", "v"),
    # national election 21 May 2023
    "v2023a": ("https://ekloges-prev.singularlogic.eu", "/2023/may", "v"),
    # national election 25 June 2023
    "v2023b": ("https://ekloges-prev.singularlogic.eu", "/2023/june", "v"),
    # European Parliament election 9 June 2024 (still on the live host)
    "e2024": ("https://ekloges.ypes.gr", "/current", "e"),
}

UA = "Python-urllib/3 (research data download, low rate)"
STATION_RE = re.compile(
    r'(\d+):\{id:(\d+(?:e\d+)?),name:"((?:[^"\\]|\\.)*)",districtId:(\d+),type:"([^"]*)"\}'
)


def fetch(url, tries=6, timeout=30):
    """GET with retries and exponential backoff. Returns bytes, or None on 404."""
    delay = 2.0
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err = e
        except Exception as e:  # network errors, timeouts
            err = e
        print(f"  retry {attempt+1} {url}: {err}", file=sys.stderr, flush=True)
        time.sleep(delay + random.random())
        delay = min(delay * 2, 120)
    raise RuntimeError(f"giving up on {url}: {err}")


def save_aux(host, path, outdir, name=None):
    data = fetch(host + path)
    if data is None:
        print("404", path, file=sys.stderr)
        return None
    fn = os.path.join(outdir, "aux", name or path.strip("/").replace("/", "__"))
    os.makedirs(os.path.dirname(fn), exist_ok=True)
    with open(fn, "wb") as f:
        f.write(data)
    return data


def load_done(fn):
    done = set()
    if os.path.exists(fn):
        with open(fn, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["_tm"])
                except Exception:
                    pass
    return done


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("election", choices=sorted(ELECTIONS))
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--sleep", type=float, default=0.1, help="per-worker pause between requests (s)")
    a = ap.parse_args()

    host, prefix, t = ELECTIONS[a.election]
    outdir = os.path.join(RAW, a.election)
    os.makedirs(outdir, exist_ok=True)

    # 1. app shell + bundle with the station list
    html = save_aux(host, f"{prefix}/{t}/home/index.html", outdir, "index.html").decode("utf-8")
    m = re.search(r'src="([^"]*/dist/model\.el\.js[^"]*)"', html)
    model = save_aux(host, m.group(1).split("?")[0], outdir, "model.el.js").decode("utf-8")
    # ids may be minified as e.g. 61e3 (=61000)
    stations = [(k, str(int(float(i))), n, dd, ty) for k, i, n, dd, ty in STATION_RE.findall(model)]
    # keep unique ids, in order
    seen, todo = set(), []
    for key, sid, name, dist, kind in stations:
        if sid not in seen:
            seen.add(sid)
            todo.append((int(sid), int(dist)))
    print(f"{a.election}: {len(todo)} stations in bundle", flush=True)
    with open(os.path.join(outdir, "stations_bundle.json"), "w", encoding="utf-8") as f:
        json.dump([dict(id=int(s[1]), name=s[2], districtId=int(s[3]), type=s[4]) for s in stations
                   if s[0] == s[1]], f, ensure_ascii=False)

    # 2. national + per-district aggregates (for validation)
    save_aux(host, f"{prefix}/dyn1/{t}/epik_1.js", outdir)
    save_aux(host, f"{prefix}/stat/{t}/epik_1.js", outdir)
    for d in sorted({d for _, d in todo}):
        save_aux(host, f"{prefix}/dyn/{t}/ep_{d}.js", outdir)
        save_aux(host, f"{prefix}/stat/{t}/ep_{d}.js", outdir)

    # 3. per-station files
    lock = threading.Lock()
    files = {k: os.path.join(outdir, f"{k}.jsonl") for k in ("stat", "dyn")}
    done = {k: load_done(v) for k, v in files.items()}
    handles = {k: open(v, "a", encoding="utf-8") for k, v in files.items()}
    missing = []
    jobs = [(k, sid, d) for sid, d in todo for k in ("stat", "dyn") if sid not in done[k]]
    print(f"{len(jobs)} station files to fetch", flush=True)
    counter = [0]
    t0 = time.time()

    def work(job):
        k, sid, d = job
        url = f"{host}{prefix}/{k}/{t}/{d}/tm_{sid}.js"
        data = fetch(url)
        time.sleep(a.sleep)
        with lock:
            counter[0] += 1
            if data is None:
                missing.append(url)
            else:
                obj = json.loads(data.decode("utf-8-sig"))
                obj["_tm"] = sid
                obj["_district"] = d
                handles[k].write(json.dumps(obj, ensure_ascii=False) + "\n")
            if counter[0] % 500 == 0:
                for h in handles.values():
                    h.flush()
                el = time.time() - t0
                print(f"  {counter[0]}/{len(jobs)}  {counter[0]/el:.1f}/s", flush=True)

    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        list(ex.map(work, jobs))
    for h in handles.values():
        h.close()
    with open(os.path.join(outdir, "missing.txt"), "w") as f:
        f.write("\n".join(missing))
    print(f"done; {len(missing)} missing (404)", flush=True)


if __name__ == "__main__":
    main()
