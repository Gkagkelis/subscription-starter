# Notes: sources, method, caveats (collected Saturday 28 Nov 2026)

## Files
| File | Content |
|---|---|
| `polls_nov2026.csv` | 122 rows: 121 national polls with fieldwork **end** 1–23 Nov 2026, plus the CIS pre-electoral (Estudio 3584, fieldwork 7–30 Oct) flagged `is_cis=yes`, `in_window_1_23_nov=no` |
| `parties_2026.md` | 2026 candidacies and how they map to the columns |
| `results_2023_by_ccaa.csv` | 23 Jul 2023 Congreso results, 17 CCAA + Ceuta + Melilla + national |
| `results_2023_national.csv` | 23 Jul 2023 national results: votes, % valid, seats, for every party |
| `eu2024_by_ccaa.csv` | 9 Jun 2024 EP election by CCAA: SALF, Podemos, Sumar, PSOE, PP, Vox (% valid and votes) |
| `censo_2026_by_ccaa.csv` | 2026 electoral census by CCAA (INE): total, residents, CERA |
| `raw/` | Untrusted raw downloads (wikitext, PDFs, HTML), kept for audit |

## URLs used
Polls
- https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Spanish_general_election (raw wikitext; table "2026 (Oct–Nov)"). This is the primary list.
- https://es.wikipedia.org/wiki/Encuestas_de_opini%C3%B3n_para_las_elecciones_generales_de_Espa%C3%B1a_de_2026 (cross-check; it is less complete and stops at 22 Nov)
- The column `source_url` gives the original press/pollster URL for each row, taken from the Wikipedia citation.
- Checked at the original source (column `verified_against_source`):
  - CIS 3587: https://www.cis.es/documents/d/cis/3587_estimacion-pdf
  - CIS 3584: https://www.cis.es/documents/d/cis/3584_estimacion-pdf
  - 40dB Preelectoral II: https://ep00.epimg.net/infografias/encuestas40db/2026/11-preelectoral2/PE2-cbe680f8658575bfec9654dda53767bbd334f392/2026_11_preelectoral2_voto.pdf
  - Okdiario/Data10, 2–3 Nov: https://okdiario.com/espana/psoe-paga-tragedia-urda-hunde-hasta-97-escanos-mientras-pp-vox-suman-203-20728358
  - El Mundo/Sigma Dos, 16–23 Nov: https://www.elmundo.es/elecciones/elecciones-generales/2026/11/23/6b048219e9cf4a411a8b4580.html
  - Agenda Pública/Cluster17: https://agendapublica.es/noticia/21726/encuesta-29n-mayoria-absoluta-de-pp-y-vox-con-un-psoe-lider-a-costa-de-su-izquierda
  - The ABC/GAD3 article returned HTTP 403, so that row is not checked.

Election context
- https://es.wikipedia.org/wiki/Elecciones_generales_de_Espa%C3%B1a_de_2026: called 5 Oct 2026 (Real Decreto 806/2026, BOE 6 Oct); campaign 13–27 Nov; poll publication ban 24–28 Nov.
- https://en.wikipedia.org/wiki/2026_Spanish_general_election

2023 results
- https://en.wikipedia.org/wiki/Results_of_the_2023_Spanish_Congress_election (per-CCAA tables; they cite infoelectoral.interior.gob.es and historiaelectoral.com)
- Official check: BOE-A-2023-18907, JEC resolution of 30 Aug 2023: https://www.boe.es/boe/dias/2023/09/01/pdfs/BOE-A-2023-18907.pdf. For every CCAA, the electorate, voters and valid votes match the sum of the BOE Cuadro I province rows. National party votes match BOE Cuadro II for PP, PSOE (6,600,383 + PSC 1,221,335), Vox, Sumar, ERC, Junts, EH Bildu, PNV, BNG, CCa (116,363) and UPN (52,188).
- infoelectoral.interior.gob.es downloads were blocked by a Cloudflare challenge (HTTP 403), so I did not use them directly.

EU 2024
- https://en.wikipedia.org/wiki/Results_of_the_2024_European_Parliament_election_in_Spain
- Official check: BOE-A-2024-13092 (JEC, 27 Jun 2024): https://www.boe.es/boe/dias/2024/06/28/pdfs/BOE-A-2024-13092.pdf. Electorate, voters and valid votes match for all 19 territories. National votes match for PP 5,996,627, Vox 1,688,255, Sumar 818,015, SALF 803,545 and Podemos 578,007. **PSOE differs:** Wikipedia has 5,291,102, BOE-A-2024-13092 has 5,290,945. Wikipedia also cites a JEC correction of 19 Jul 2024, which I did not open.

Census
- INE, 9 Oct 2026: https://www.ine.es/dyngs/Prensa/es/EG2026.htm. **38,728,356 electors**: 35,958,711 resident in Spain, 2,769,645 abroad (CERA). 1,615,127 residents vote for the first time in a general election. The CCAA figures are sums of INE province figures, and they add up exactly to the total.

## Official turnout of previous elections
| Election | Electors | Voters | Turnout | Source |
|---|---|---|---|---|
| Congreso 23 Jul 2023 | 37,469,458 | 24,952,447 | 66.59% | BOE-A-2023-18907 Cuadro I (turnout computed as voters/electors; Wikipedia shows the same 66.59) |
| EP 9 Jun 2024 | 38,050,286 | 17,652,007 | 46.39% | BOE-A-2024-13092 (Wikipedia shows 46.39) |
| Congreso Nov 2019 | 37,001,379 | 24,507,715 | 66.2% | en-wiki infobox (not checked against BOE) |
| Congreso Apr 2019 | 36,898,883 | 26,478,140 | 71.8% | en-wiki infobox (not checked) |
| Congreso 2016 | 36,520,913 | 24,279,259 | 66.5% | en-wiki infobox (not checked) |

All of these include CERA (voters abroad) in both electors and voters. Election-day turnout releases exclude CERA, so they read higher.

## Caveats

**Polls**
1. **The base is % of valid votes**, as published by the pollster. In Spain "valid" includes blank ballots. CIS published both bases; I used only the "estimación (% sobre voto válido)" column, not "voto directo (% sobre censo)".
2. **The shares are Wikipedia's tabulation, not each pollster's own layout.** Wikipedia applies two aggregations:
   - PP = PP + UPN;
   - FA (my `Sumar` column) = FA + UPC + Ara Més–FA, and sometimes + CHA.
   Where a pollster did not give Compromís–FV on its own, FA and FV are merged (`Sumar_col_includes_FV=yes`).
   Each cell's breakdown comment is kept in `wiki_cell_notes`. I filled `PP_alone_published` and `UPN` from those comments.
3. **Many rows are tracking releases, not independent samples.** Daily trackers from 40dB, Sigma Dos, Sondaxe, EM-Analytics, SW Demoscopia, SocioMétrica, Data10 and GESOP have overlapping fieldwork windows. Of the 121 in-window rows, only 30 pollster/commissioner pairs are distinct (CIS excluded).
4. **Rows with no published shares** are kept with blanks:
   - a PP internal poll, 10–18 Nov, reported by Vozpópuli;
   - Infortécnica/La Región, 26 Oct–16 Nov.

   Both appear on en-wiki with "?" for every share. I did not open their source articles.
5. **CIS:**
   - `is_cis=yes` marks the official CIS estimate: the November barometer 3587 (10–17 Nov, N=8,034, published 23 Nov) and the pre-electoral 3584 (7–30 Oct, N=45,074, published 12 Nov).
   - `is_cis=reestimate` marks a third-party re-weighting of CIS raw data (Ateneo del Dato on 3587). It is not a separate poll.
   - CIS is far from the private consensus: it has PSOE +9.7 over PP; the private polls average PP +2.3.
6. **The two Wikipedias disagree** (`es_wiki_check` column):
   - 40dB 31.8/30.9/17.3: en-wiki dates it 10–21 Nov with n=7,500, es-wiki 18–22 Nov with n=2,000. The 40dB PDF confirms **10–21 Nov, N=7,500**, so es-wiki is wrong.
   - Data10 2–3 Nov: es-wiki has PP 32.4, en-wiki 32.7. Both are right in their own way: 32.4 is PP alone, 32.7 is PP+UPN.
   - Many late rows (21–23 Nov) are on en-wiki only.
7. Rows after the ban are excluded. That means anything with fieldwork ending 24–27 Nov (GESOP/Adelaide Review, a PSOE internal tracking) and anything shaded "after legal ban" on en-wiki. The 23 Nov rows (Data10, GESOP 20–23, AtlasIntel, Sigma Dos, EM-Analytics, SW Demoscopia, SocioMétrica) end on 23 Nov and are included.
8. `Others` is blank except for the two CIS rows, because Wikipedia does not tabulate it. I did not compute it as a residual.
9. Wikipedia is crowd-edited. 6 rows were checked at source (all matched once the aggregation conventions were accounted for). The other rows rely on Wikipedia's transcription of the URL in `source_url`.

**2023 / 2024 results**
10. **2023 shares are % of valid votes** (blank ballots included in valid), as on the Wikipedia per-CCAA tables. In `results_2023_by_ccaa.csv`, `Others` = (valid − blank − named parties' votes) / valid. It is plain arithmetic on published votes; blank is shown separately in `blank_pct`.
11. **The 2023 Sumar column** holds the regional brand that ran under the Sumar umbrella: Sumar–ECP (Catalonia), Sumar–Compromís (Valencia), Més–MxMe–Sumar (Balearics), Sumar Aragón, Sumar Canarias. The list name is in `sumar_list_name`. The 2023 PSOE column includes PSC, PSIB, PSdeG and PSN.
12. **2023 PP** is PP alone. UPN is separate (Navarra 15.27%).
13. **EU 2024 Sumar** was Compromís–Sumar in Valencia and Comuns Sumar in Catalonia. In the Balearics, Ara Més ran with ERC (Ahora Repúblicas), not with Sumar. In the EU election, Podemos in Catalonia ran on its own.
14. In 2024, SALF ran as a grouping of electors ("Agrupación de electores Se Acabó La Fiesta").

## Simple average of polls, last 10 days before the ban
- **Window:** fieldwork end 14–23 Nov 2026 inclusive. The ban started 24 Nov.
- **Excluded:** CIS official and re-estimates, party internal polls, rows with no shares.
- These are simple unweighted means of the published shares. They are my arithmetic, not a published figure.

| Party | All in-window rows (N=75) | Latest row per pollster/commissioner (N=26) |
|---|---|---|
| PP (incl. UPN) | 31.00 | 31.33 |
| PSOE | 28.72 | 28.90 |
| Vox | 18.19 | 18.06 |
| FA (`Sumar` col, mixed: some rows include FV) | 5.97 (n=74) | 6.29 (n=25) |
| FA + Compromís–FV combined | 6.80 (n=74) | 6.80 (n=25) |
| FA only, polls that separate FV | 5.40 (n=43) | 5.63 (n=9) |
| SALF | 1.96 (n=51) | 1.79 (n=17) |
| Podemos | 1.18 (n=64) | 1.09 (n=22) |
| ERC | 2.59 (n=51) | 2.63 (n=17) |
| Adelante Andalucía | 1.65 (n=47) | 1.82 (n=13) |
| Junts | 1.29 | 1.28 |
| EH Bildu | 1.51 | 1.47 |
| PNV | 0.81 | 0.85 |
| BNG | 0.97 | 0.91 |
| CC | 0.39 | 0.40 |
| Mean PP−PSOE gap | 2.29 | 2.43 |

For comparison, CIS 3587 (10–17 Nov) has PSOE 34.4, PP 24.7, Vox 15.6, FA 6.4 (with UPC and Ara Més), SALF 1.8.
