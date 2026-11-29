"""Official results + poll supplements + poll-vs-result table.

Run with: python3 -I gr_polls_compare.py <raw_dir> <data_dir>
 - reads the {{Election results}} template (votes per party, citing the
   Ministry of Interior) from raw Wikipedia wikitext, computes % of valid votes
   = party votes / sum of party votes (blank and invalid excluded);
 - applies SUPPLEMENTS (2024 small-party vote estimates read from the poll's
   own cited article, where Wikipedia shows "–");
 - writes gr_official_results.csv and gr_poll_vs_result.csv; rewrites
   gr_final_polls.csv with the supplements applied.
"""
import csv
import re
import statistics
import sys

RESULT_PAGES = {
    "GR_2015_09": ("September_2015_Greek_parliamentary_election.wiki", "September 2015 Greek parliamentary election"),
    "GR_2019_07": ("2019_Greek_parliamentary_election.wiki", "2019 Greek parliamentary election"),
    "GR_2023_05": ("May_2023_Greek_parliamentary_election.wiki", "May 2023 Greek parliamentary election"),
    "GR_2023_06": ("June_2023_Greek_parliamentary_election.wiki", "June 2023 Greek parliamentary election"),
    "EP_2024_06": ("2024_European_Parliament_election_in_Greece.wiki", "2024 European Parliament election in Greece"),
}
# Wikipedia link target -> party code
TARGET_MAP = {
    "New Democracy (Greece)": "ND", "Syriza": "SYRIZA",
    "Movement for Change (Greece)": "PASOK_KINAL", "PASOK – Movement for Change": "PASOK_KINAL",
    "Democratic Alignment (2015)": "PASOK_KINAL",
    "Communist Party of Greece": "KKE", "Greek Solution": "EL", "MeRA25": "MERA25",
    "Victory (Greek political party)": "NIKI", "Niki (Greek political party)": "NIKI",
    "Course of Freedom": "PLEFSI", "Spartans (Greek political party)": "SPARTIATES",
    "New Left (Greece)": "NEA_ARISTERA", "Voice of Reason (political party)": "FONI",
    "Golden Dawn (Greece)": "XA", "The River (Greece)": "POTAMI", "Independent Greeks": "ANEL",
    "Union of Centrists": "EK", "Popular Unity (Greece)": "LAE", "Antarsya": "ANTARSYA",
    "National Creation": "ED", "Recreate Greece": "RECREATE", "Democrats (Greece, 2024)": "DIMO",
    "Kosmos (political party)": "KOSMOS", "Patriots – Prodromos Emfietzoglou": "PATRIOTES",
}

# (election, pollster, fieldwork_end) -> {party: value}, source url, verbatim evidence
SUPPLEMENTS = [
    ("EP_2024_06", "Marc", "2024-06-05", {"NIKI": 3.6, "FONI": 2.6, "NEA_ARISTERA": 2.4},
     "Στην εκτίμηση αποτελέσματος ... Ακολουθούν η Νίκη με 3,6%, το ΜέΡΑ25 με 2,8%, η Φωνή Λογικής με 2,6%, η Νέα Αριστερά με 2,4%"),
    ("EP_2024_06", "Good Affairs", "2024-06-05", {"NIKI": 3.2, "FONI": 3.0, "NEA_ARISTERA": 2.7},
     "(σ.σ. εκτίμηση ψήφου) ... η ΝΙΚΗ εντοπίζεται στο 3,2% και η Φωνή Λογικής ... στο 3% ... τη Νέα Αριστερά στο 2,7%"),
    ("EP_2024_06", "Prorata", "2024-06-04", {"NIKI": 3.8, "NEA_ARISTERA": 3.8, "FONI": 2.8},
     "η κεντρική τιμή της εκτίμησης ... τη Νίκη 3.8%, τη Νέα Αριστερά 3.8%, το ΜεΡΑ25 και τη Φωνή Λογικής 2.8%"),
    ("EP_2024_06", "Opinion Poll", "2024-06-01", {"NIKI": 3.4, "NEA_ARISTERA": 2.7, "FONI": 2.6},
     "[εκτίμηση] Πλεύση Ελευθερίας 3,7% Νίκη 3,4% Νέα Αριστερά 2,7% ΜέΡΑ25 2,6% Φωνή Λογικής 2,6%"),
    ("EP_2024_06", "MARC", "2024-05-30", {"NIKI": 3.6, "NEA_ARISTERA": 2.5},
     "Η εκτίμηση ψήφου ... η Πλέυση 4,6% και η Νίκη με 3,6% ... η Νέα Αριστερά εντοπίζεται στο 2,5%"),
    ("EP_2024_06", "GPO", "2024-05-29", {"NIKI": 3.6, "NEA_ARISTERA": 3.0, "FONI": 2.2},
     "Στην εκτίμηση ψήφου ... ΝΙΚΗ 3,6%, Πλεύση Ελευθερίας 3,5%, Νέα Αριστερά 3%, Δημοκράτες 2,6%, Φωνή Λογικής 2,2%"),
    ("EP_2024_06", "Prorata", "2024-05-28", {"NIKI": 4.5, "NEA_ARISTERA": 4.5, "FONI": 2.3},
     "η εκτίμηση εκλογικής επιρροής ... της Νίκης και της Νέας Αριστεράς, αντίστοιχα, 4,5% ... Φωνή Λογικής: 2,3%"),
    ("EP_2024_06", "Good Affairs", "2024-05-25", {"NIKI": 4.0, "FONI": 2.8, "NEA_ARISTERA": 2.8},
     "... η Νίκη με 4%, η Πλεύση Ελευθερίας με 3%, η Φωνή Λογικής και η Νέα Αριστερά 2,8%"),
]
# polls whose base was checked against the cited article (vote estimate confirmed)
VERIFIED_ESTIMATE = {("EP_2024_06", p, d) for (_, p, d, _, _) in SUPPLEMENTS}

MAIN = ["ND", "SYRIZA", "PASOK_KINAL", "KKE", "EL", "MERA25", "NIKI", "PLEFSI", "SPARTIATES",
        "NEA_ARISTERA", "FONI", "XA", "POTAMI", "ANEL", "EK", "LAE"]


def results(raw_dir):
    rows = []
    for key, (fn, title) in RESULT_PAGES.items():
        t = open(f"{raw_dir}/{fn}", encoding="utf-8").read()
        block = t[t.index("{{Election results"):]
        block = block[:block.index("\n}}")]
        src = re.search(r"source=\[(\S+)", block)
        votes = {}
        total = 0
        for m in re.finditer(r"\|party(\d+)=(.*?)\|votes\1=(\d+)", block):
            v = int(m.group(3))
            total += v
            tm = re.match(r"\s*\[\[([^|\]]+)", m.group(2))
            code = TARGET_MAP.get(tm.group(1)) if tm else None
            if code:
                votes[code] = votes.get(code, 0) + v
        for code, v in votes.items():
            rows.append({"election": key, "party": code, "votes": v, "valid_votes_total": total,
                         "pct_valid": round(100 * v / total, 2),
                         "ministry_source_url": src.group(1) if src else "",
                         "source_url": "https://en.wikipedia.org/wiki/" + title.replace(" ", "_")})
    return rows


def main():
    raw_dir, data_dir = sys.argv[1], sys.argv[2]
    res = results(raw_dir)
    with open(f"{data_dir}/gr_official_results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(res[0].keys()))
        w.writeheader(); w.writerows(res)

    path = f"{data_dir}/gr_final_polls.csv"
    polls = list(csv.DictReader(open(path, encoding="utf-8")))
    cols = list(polls[0].keys())
    if "supplement_note" not in cols:
        cols.insert(cols.index("source_url"), "supplement_note")
    for p in polls:
        p.setdefault("supplement_note", "")
        for (e, pol, d, vals, ev) in SUPPLEMENTS:
            if p["election"] == e and p["pollster"] == pol and p["fieldwork_end"] == d:
                for k, v in vals.items():
                    if p.get(k, "") == "":
                        p[k] = v
                p["supplement_note"] = ("NIKI/NEA_ARISTERA/FONI added from source_url article (wiki shows –): " + ev)
        if (p["election"], p["pollster"], p["fieldwork_end"]) in VERIFIED_ESTIMATE:
            p["base"] = "vote_estimate_verified_in_source"
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader(); w.writerows(polls)

    # latest poll per pollster (pollster name case-insensitive) within the window
    out = []
    for e in RESULT_PAGES:
        latest = {}
        for p in polls:
            if p["election"] != e or p["range_flag"]:
                continue
            k = p["pollster"].strip().lower()
            if k not in latest or p["fieldwork_end"] > latest[k]["fieldwork_end"]:
                latest[k] = p
        resd = {r["party"]: r["pct_valid"] for r in res if r["election"] == e}
        for party in MAIN:
            vals = [float(p[party]) for p in latest.values() if p.get(party, "") not in ("", None)]
            if not vals or party not in resd:
                continue
            m = statistics.mean(vals)
            out.append({"election": e, "party": party, "poll_mean": round(m, 2), "n_polls": len(vals),
                        "n_pollsters_in_window": len(latest), "poll_min": min(vals), "poll_max": max(vals),
                        "official_pct_valid": resd[party], "diff_result_minus_mean": round(resd[party] - m, 2),
                        "ratio_result_over_mean": round(resd[party] / m, 3)})
    with open(f"{data_dir}/gr_poll_vs_result.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader(); w.writerows(out)
    for r in out:
        print(r)


if __name__ == "__main__":
    main()
