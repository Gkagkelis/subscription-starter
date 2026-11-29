# Greek election results by polling station (εκλογικό τμήμα), 2019–2024

Official results of the Ministry of Interior (ΥΠΕΣ) results sites, downloaded per
polling station and checked against the same sites' national and constituency totals.
Built for estimating voter transition matrices (ecological inference).

| file | election | rows |
|---|---|---|
| `gr_results_v2019.csv.gz` | national election, 7 July 2019 | 21,544 stations |
| `gr_results_v2023a.csv.gz` | national election, 21 May 2023 | 21,300 stations + 58 RESIDUAL rows (see Gaps) |
| `gr_results_v2023b.csv.gz` | national election, 25 June 2023 | 21,869 stations |
| `gr_results_e2024.csv.gz` | European Parliament election, 9 June 2024 | 18,617 stations |
| `gr_results_<election>_ekd.csv.gz` | the same, summed to εκλογικό διαμέρισμα (EKD) | 7,204 / 7,203 / 7,202 / 7,207 EKD units, plus non-geographic rows |
| `gr_parties_<election>.csv` | PARTY_ID → column code → official party name | |
| `gr_checks_<election>.json` | full comparison with the official totals | |
| `gr_match_report.json` | cross-election matching statistics | |

**Granularity achieved: polling station (the finest level that exists).** Every station
also carries its εκλογικό διαμέρισμα, δημοτική ενότητα, δήμος, περιφερειακή ενότητα,
περιφέρεια and εκλογική περιφέρεια, so it can be aggregated to any of these levels.

## Sources (exact URLs)

All data come from the official results platform of the Ministry of Interior, operated
by SingularLogic. The live host is `https://ekloges.ypes.gr/`. Its "Αποτελέσματα
προηγούμενων εκλογών" (results of previous elections) menu links to the archive host
`ekloges-prev.singularlogic.eu`:

| election | app (human-readable) | data prefix |
|---|---|---|
| 2019 national | https://ekloges-prev.singularlogic.eu/2019/v/home/index.html | `https://ekloges-prev.singularlogic.eu/2019/{stat,dyn,dyn1}/v/` |
| May 2023 national | https://ekloges-prev.singularlogic.eu/2023/may/v/home/index.html | `https://ekloges-prev.singularlogic.eu/2023/may/{stat,dyn,dyn1}/v/` |
| June 2023 national | https://ekloges-prev.singularlogic.eu/2023/june/v/home/index.html | `https://ekloges-prev.singularlogic.eu/2023/june/{stat,dyn,dyn1}/v/` |
| 2024 European | https://ekloges.ypes.gr/current/e/home/index.html | `https://ekloges.ypes.gr/current/{stat,dyn,dyn1}/e/` |

The sites have no bulk download (no CSV/XLS). They are static JavaScript apps that
read one small JSON file per unit. That JSON is what was downloaded:

- station list: embedded in the app bundle `…/{v|e}/home/dist/model.el.js` (TM_ID, name, constituency, type)
- per station: `{prefix}/stat/{t}/{constituency}/tm_{TM_ID}.js` (metadata: EKD/DEN/DHM/PEN ids and names, electoral-roll count `CATAL_V`)
  and `{prefix}/dyn/{t}/{constituency}/tm_{TM_ID}.js` (results: `Gramenoi` registered, `TotalVotes`, `Egkyra` valid, `Akyra` invalid, `Leyka` blank, votes per `PARTY_ID`)
- national totals: `{prefix}/dyn1/{t}/epik_1.js`; constituency totals: `{prefix}/dyn/{t}/ep_{id}.js`, metadata `{prefix}/stat/{t}/ep_{id}.js`
- municipality / municipal-unit names (missing from the 2024 station files): `{prefix}/stat/{t}/dhm_{id}.js`, `…/den_{id}.js`
- regional-unit (περιφερειακή ενότητα) and region names come from the October 2023 regional-election bundle
  `https://ekloges-prev.singularlogic.eu/2023/october/p/home/dist/model.el.js` (`PEN_ID` → name, 74 units; region = `PEN_ID // 100`).

Data were downloaded on 2026-11-29 with up to 8 parallel requests per host and a pause
after each request, with retries and backoff. That came to about 175,000 small files.
One unofficial mirror was used: the Wikipedia pages mentioned under Checks, as a
secondary cross-check only.

Raw responses are kept outside git at `.synthetic-lab-data/raw/ypes/<election>/`
(`stat.jsonl`, `dyn.jsonl`, `areas.jsonl`, `aux/`). The scripts are in `../data_build/`:

- `ypes_download.py <election>` is the polite, resumable downloader.
- `ypes_fetch_areas.py <election>` fetches the municipality and municipal-unit names.
- `ypes_build.py <election>…` builds the tables and the checks.
- `ypes_match.py v2019 v2023a v2023b e2024` writes the cross-election report.

## Licence / terms

- The results sites show **no licence and no terms of use**. Their "Πληροφορίες" page
  (e.g. https://ekloges.ypes.gr/current/e/home/info/) says, verbatim:
  *«Τα αποτελέσματα των Βουλευτικών εκλογών που παρουσιάζονται, παρέχονται από την
  SingularLogic στον ιστότοπο του Υπουργείου Εσωτερικών και είναι ανεπίσημα. Τα επίσημα
  αποτελέσματα θα ανακοινωθούν εν καιρώ από τα κατά τόπους Πρωτοδικεία.»*
  ("The results shown are provided by SingularLogic on the Ministry of Interior's
  website and are unofficial. The official results will be announced in due course by
  the local Courts of First Instance.")
- Every page footer, including the archived 2019/2023 sites, says:
  *«Τα στοιχεία έχουν προσαρμοσθεί στα επίσημα στοιχεία των Πρωτοδικείων»*
  ("The data have been adjusted to the official figures of the Courts of First
  Instance"). The JSON files still carry `"official":0`. **So these are the Ministry's
  published figures, reconciled to the courts' official figures, not the court rulings
  themselves.**
- `www.ypes.gr` (where a general terms page would be) returned HTTP 403 to automated
  access, so no site-specific terms could be read. Re-use rests on the general Greek
  regime for re-using public-sector information, Law 4727/2020 (Part on open data and
  re-use, transposing Directive (EU) 2019/1024). No dataset licence (e.g. CC-BY) was
  found. No polling-station election dataset was found on data.gov.gr either; only a
  quick check of its search page was made, so this is not exhaustive. **Cite as "Υπουργείο Εσωτερικών – ekloges.ypes.gr
  (SingularLogic)".**

## Columns

Station files (`gr_results_<election>.csv.gz`, UTF-8):

| column | meaning |
|---|---|
| `unit_id` | TM_ID, the Ministry's station id (= constituency × 10000 + station number for ordinary stations); `R<constituency>` for RESIDUAL rows |
| `unit_name` | station name as published (e.g. `1 E.T. Δήμου Αλεξανδρούπολης`) |
| `unit_type` | `Κ` ordinary · `Ε` special (ειδικά, e.g. polling staff) · `Μ` voters from another constituency (ετεροδημότες) · `Φ` prison · `Τ` postal-vote count (2024) · `RESIDUAL` (see Gaps) |
| `ekd_id`, `ekd_name` | εκλογικό διαμέρισμα (EKD; community-level electoral district). Empty for non-geographic stations |
| `den_id`, `municipal_unit` | δημοτική ενότητα |
| `dhm_id`, `municipality` | δήμος (for 2023 stations abroad: city and country) |
| `pen_id`, `regional_unit`, `region` | περιφερειακή ενότητα and περιφέρεια |
| `constituency_id`, `constituency` | εκλογική περιφέρεια (59 in 2019; 60 in 2023 and in 2024, counting «Εξωτερικού»). The 2024 European election has one nationwide constituency, but the site files stations under the national constituencies, and those are kept here |
| `station_seq` | station number inside the constituency |
| `registered` | εγγεγραμμένοι on the station's count sheet (`Gramenoi`) |
| `voters` | ψηφίσαντες (`TotalVotes`; equals valid + blank + invalid in every row) |
| `valid`, `blank`, `invalid` | έγκυρα, λευκά, άκυρα |
| `roll_catal_v` | electoral-roll count from the station metadata (`CATAL_V`), for reference |
| party columns | votes per list. The named columns come first, then `OTHERS` (= sum of all `P<id>` columns), then one `P<id>` column for every other list. Named columns + `OTHERS` = `valid` in every row |

EKD files (`*_ekd.csv.gz`) have the same geography and vote columns, plus `n_stations`.
Non-geographic stations are summed per constituency into rows with
`unit_type = NONGEO_Ε / NONGEO_Μ / NONGEO_Φ / NONGEO_Τ / NONGEO_ABROAD / NONGEO_RESIDUAL`
(`unit_id = X<constituency>_<type>`).

### Party codes (Ministry `PARTY_ID`s are the same in all four elections)

| code | PARTY_ID | party |
|---|---|---|
| ND | 2 | Νέα Δημοκρατία |
| SYRIZA | 4 | ΣΥΡΙΖΑ (2019) / ΣΥΡΙΖΑ-ΠΣ |
| PASOK | 106 | Κίνημα Αλλαγής (2019) / ΠΑΣΟΚ-Κίνημα Αλλαγής |
| KKE | 3 | ΚΚΕ |
| EL | 108 | Ελληνική Λύση – Κυριάκος Βελόπουλος |
| NIKI | 131 | ΝΙΚΗ (2023, 2024) |
| PLEFSI | 123 | Πλεύση Ελευθερίας – Ζωή Κωνσταντοπούλου |
| MERA25 | 122 | ΜέΡΑ25 |
| SPARTIATES | 157 | Σπαρτιάτες (June 2023 only) |
| NEA_ARISTERA | 166 | Νέα Αριστερά (2024 only) |
| FONI_LOGIKIS | 158 | Φωνή Λογικής – Αφροδίτη Λατινοπούλου (June 2023, 2024) |
| XA | 41 | Λαϊκός Σύνδεσμος – Χρυσή Αυγή (2019 only) |
| LAE | 100 | Λαϊκή Ενότητα (2019 only) |
| EK | 15 | Ένωση Κεντρώων |
| ANTARSYA | 44 | ΑΝΤΑΡΣΥΑ |
| P\<id\> | other | every other list. The full names are in `gr_parties_<election>.csv`, e.g. P60 = Δημιουργία ξανά (2019) / Εθνική Δημιουργία (May 2023), P135 = Συμμαχία Ανατροπής, P153 = Πατριωτικός Συνασπισμός, P160 = ΣΥΜΜΕΤΕΧΩ, P998 = independent candidates |

A code appears in a file only if that list ran in that election.

## Checks: sums of the published tables vs the official national results

"Official" here means the site's own national file `dyn1/{t}/epik_1.js`. Its
"Updated" timestamps are 2019-11-08, 2023-06-01, 2023-07-12 and 2024-06-27, i.e.
after the court adjustments. Each table (stations + RESIDUAL rows) was summed and compared.

| election | registered official / table | valid | blank | invalid | every party list |
|---|---|---|---|---|---|
| 2019 | 9,984,934 / 9,984,934 | 5,649,527 = | 42,640 = | 77,477 = | all equal |
| May 2023 | 9,813,595 / 9,919,115 (see note) | 5,902,763 = | 34,959 = | 123,318 = | all equal (stations alone are 72,230 valid short; see Gaps) |
| June 2023 | 9,813,595 / 9,921,151 (see note) | 5,215,207 = | 26,273 = | 32,219 = | all equal |
| 2024 EP | 9,849,154 / 9,849,154 | 3,976,086 = | 30,714 = | 55,295 = | all equal |

Examples of official national party votes (all reproduced exactly by the station
sums):

- 2019: ND 2,251,618, SYRIZA 1,781,057, KINAL 457,623.
- June 2023: ND 2,115,322, SYRIZA 930,013, PASOK 617,487, SPARTIATES 243,922.
- 2024: ND 1,125,510, SYRIZA 593,167, PASOK 508,431.

Every constituency also matches its `ep_<id>.js` total in all four elections.

**Note on registered voters, 2023.** For both 2023 elections the national file gives the
same figure, 9,813,595. The constituency files themselves sum to 9,919,115 (May) and
9,921,151 (June), and the stations sum exactly to those constituency totals. So the
national figure is not the sum of the station count sheets. A plausible reason is that
voters in special (`Ε`) and ετεροδημότες (`Μ`) stations also stay on their home-station
rolls. That is not verified, and the size of the gap does not match those stations'
registered totals exactly. **For turnout or abstention in EI, compute it from
`registered` at unit level, and treat `Ε`/`Μ` registered counts as overlapping.**

Other checks, all passing:

- in every row, voters = valid + blank + invalid;
- in every row, named parties + OTHERS = valid;
- no negative values;
- no station with zero voters;
- every geographic station has a municipality.

Three stations show voters > registered (2 in May 2023, 1 in June 2023). They are kept as
published.

Secondary cross-check: Wikipedia pages (which cite the Ministry) agree for 2019 and
June 2023. They differ by a handful of votes in two places: May 2023 KKE (Wikipedia
426,628 vs site 426,633) and 2024 (e.g. ND 1,125,602 vs 1,125,510; registered 9,814,685
vs 9,849,154). These tables follow the Ministry site.

## Matching units across elections

- **Recommended unit: εκλογικό διαμέρισμα (`ekd_id`).** It is a stable Ministry code
  built on the Kallikratis/Kleisthenis code of the δημοτική ενότητα plus a sequence
  (e.g. 1301010 = 1st EKD of ΔΕ Αλεξανδρούπολης). Between any two elections, 7,187–7,199
  EKD codes are common, covering **≥ 99.94 % of registered voters on both sides**.
  The name differences (≈ 400 between 2019 and 2023) are cosmetic spelling or prefix
  changes (e.g. `ΟΡΓΑΝΗ-(ΚΥΜΗ)` vs `Ε.Δ. ΟΡΓΑΝΗΣ-(ΚΥΜΗ)`) under the same code and
  municipality. Median registered-voter ratio of matched EKDs: 0.97 (2019→2023), 1.00
  (May→June 2023), 0.97 (June 2023→2024).
- **Station level only works May 2023 ↔ June 2023**: 21,029 stations share both TM_ID
  and EKD, and 19,947 of them also have registered voters within 5 %. Stations were
  renumbered between 2019 and 2023, and heavily again in 2024 (18,617 stations vs
  21,869). For 2019↔2023, only 7,010 TM_IDs keep the same EKD; for 2023↔2024, fewer than
  1,900 do. **Do not join stations by `unit_id` across those pairs; use `ekd_id`.**
- Non-geographic units (`Ε`, `Μ`, `Φ`, `Τ`, abroad, RESIDUAL) cannot be matched
  geographically. Their share of all voters is:

  | election | non-geographic share | made up of |
  |---|---|---|
  | 2019 | 1.18 % | |
  | May 2023 | 1.58 % | mostly RESIDUAL |
  | June 2023 | 1.91 % | |
  | 2024 | **3.75 %** | the new postal vote: 237 `Τ` count stations across all 60 constituencies, 152,216 voters |

  Keep them as separate pseudo-units per constituency, or drop them and say so.

## Gaps

1. **May 2023: 407 special stations have no per-station result file.** These are
   270 `Ε` and 137 `Μ` stations; `dyn/v/<ep>/tm_<id>.js` returns 404 although their
   metadata exists. Their votes are in the official constituency and national totals.
   For each of the 58 constituencies concerned there is one `RESIDUAL` row, equal to
   the official constituency total minus the published stations. It is derived only
   by subtracting official figures and holds 73,367 voters (1.21 %). With these rows the
   May table matches the national results exactly.
2. The app bundles of 2019, May 2023 and June 2023 store stations whose id ends in
   `…1000` in short number form (`61e3`). The downloader handles this. (An early
   version missed 3 stations in each national election; this is fixed and re-checked.)
3. 2024 postal votes (`Τ`) are counted per constituency, not per residence. This is a
   built-in limit of the data for any 2024 transition estimate.
4. The figures are the Ministry's published, court-adjusted results (see Licence). The
   court rulings themselves (Πρωτοδικεία) were not collected.
