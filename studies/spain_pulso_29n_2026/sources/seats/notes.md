# Seats sources: Spanish general election, 29 Nov 2026 (compiled 28 Nov 2026)

Every number in these CSVs was parsed from a downloaded page, and each row carries its URL. If a value was not published, the cell reads `NOT FOUND`. A blank cell means the party was not listed, not standing, or not reported in that row. Raw downloads are in `raw/` (treat them as untrusted data). The parsing scripts were kept outside the repository.

## 1. `results_2023_by_province.csv`: 23 July 2023 Congress results, 52 constituencies

- **Parsed from:** the 2023 results table in each English Wikipedia constituency article, e.g. https://en.wikipedia.org/wiki/Madrid_(Congress_of_Deputies_constituency)#2023. Each row's `source_url` gives the article. Those tables cite the Ministerio del Interior (infoelectoral).
- **Checked against the official record:** Junta Electoral Central, *Resolución de 30 de agosto de 2023*, BOE 1 Sep 2023, https://www.boe.es/boe/dias/2023/09/01/pdfs/BOE-A-2023-18907.pdf (Cuadro I).
  - Electorate, votes cast, valid votes, votes for lists, blank and invalid votes match the official figures in **all 52/52** constituencies.
  - Party votes were spot-checked against Cuadro II and matched: Albacete, Álava, Barcelona, Bizkaia, Cádiz.
  - The correction BOE-A-2023-19537 (https://www.boe.es/boe/dias/2023/09/16/pdfs/BOE-A-2023-19537.pdf) only fixes a Senate candidate figure. It does not affect Congress.
- **Internal checks, all passed for 52/52:** party votes + blank = valid votes, and party seats = constituency seats.
- **National sums:** PP 8,160,837 / 137; PSOE 7,821,718 / 121; Vox 3,057,000 / 33; Sumar 3,044,996 / 31; ERC 466,020 / 7; Junts 395,429 / 7; EH Bildu 335,129 / 6; PNV 277,289 / 5; BNG 153,995 / 1; CC 116,363 / 1; UPN 52,188 / 1. Electorate 37,469,458; valid votes 24,688,087. These equal the Wikipedia national table and the JEC total line.
- **How lists are grouped:**
  - PSOE includes PSC, PSdeG, PSE-EE, PSIB and PSN.
  - Sumar includes Sumar-ECP, Sumar-Compromís, Més-MxMe-Sumar and Sumar Aragón.
  - CC = CCa.
  - `votes_others` covers all other lists and **excludes blank ballots**; blank votes have their own column.
  - `valid_votes` includes blank votes, which is the base for the 3% threshold.
  - `others_largest_list` names the largest "other" list, e.g. Teruel Existe, UPL, NC-BC, SY, XAV, GBai.
- **Not available:** the infoelectoral Interior Ministry downloads (infoelectoral.interior.gob.es) are behind a Cloudflare challenge (HTTP 403) and could not be fetched.

## 2. `seats_2026_by_province.csv`: seats per constituency for 2026

- **Source:** official BOE text of Real Decreto 806/2026, de 5 de octubre (BOE-A-2026-20742, published 6 Oct 2026), annex. https://www.boe.es/buscar/doc.php?id=BOE-A-2026-20742
- **Total:** 350 seats across 52 constituencies.
- **Changes vs 2023:** **Madrid 37 → 38 (+1)** and **Cádiz 9 → 8 (−1)**. Every other constituency is unchanged. The table in the 2026 Wikipedia article agrees: https://en.wikipedia.org/wiki/2026_Spanish_general_election

## 3a. `seat_projections_2026.csv`: national polls with fieldwork ending in November 2026

- **Source:** the "2026 (Oct–Nov)" table of https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Spanish_general_election. Each row has the poll's own citation URL, title, outlet and date, taken from the wiki reference.
- **Size:** 124 rows. 120 have fieldwork ending 1–23 Nov (`in_window_1_23_nov=yes`), and 114 of those include seats.
- **Pollsters with seat projections in the window:** SW Demoscopia, EM-Analytics, Sigma Dos, 40dB, Data10, Sondaxe, SocioMétrica, NC Report, IMOP, GESOP, Target Point, Cluster17, Ateneo del Dato, Celeste-Tel, Winston, DYM, GAD3, AtlasIntel, Convergent Opinion, Ipsos, Hamalgama, YouGov, Infortécnica, plus internal PP and PSOE trackings.
- **Seat format:** "a/b" is a range.
- **Post-ban rows:** rows shaded on Wikipedia as conducted after the legal ban on publishing polls (fieldwork after 23 Nov, e.g. GESOP/The Adelaide Review and the PSOE tracking) are kept but flagged in `wikipedia_post_ban_shading`.
- **CIS:**
  - *Official preelectoral (Estudio 3584):* fieldwork 7–30 Oct 2026, so outside the November window and not in this CSV. Published estimates: PSOE 33.3% (134–143), PP 25.5% (98–106), Vox 18.4% (57–65), Frente Amplio 4.7% (7–11), ERC-Podemos 3.1% (10–14), EH Bildu 1.8% (7–10), Compromís-FV 1.6% (4–6), Adelante Andalucía 1.5% (3–4), Junts 1.2% (2–4), Podemos 1.1% (0–1), BNG 1.0% (2–3), PNV 0.7% (2–4), UPC 0.4% (0–2), Ara Més-FA 0.2% (0–1). Source: https://www.cis.es/documents/d/cis/3584_estimacion-pdf. Per-province seat ranges (5th–95th percentile) are in `cis_3584_seat_ranges_by_province.csv`.
  - *Barómetro de noviembre (Estudio 3587):* fieldwork 10–17 Nov 2026 (es3587mar_A in `../cis/raw`). It publishes **vote shares only, no seats**: PSOE 34.4, PP 24.7, Vox 15.6, FA 5.7, ERC-Podemos 2.7, Bildu 1.8, Compromís-FV 1.8, SALF 1.8, AA 1.7, BNG 1.1, Junts 1.0, Podemos 0.8, PNV 0.7, UPC 0.4, Ara Més 0.3, CC 0.3. Source: https://www.cis.es/documents/d/cis/3587_estimacion-pdf. This row did not parse from Wikipedia: its row there is missing the fieldwork and sample cells.
  - *"CIS (Ateneo del Dato)":* a third-party re-estimate from CIS raw data, not CIS official. It is labelled as such in the CSV.

## 3b. `regional_polls_2026.csv`: polls of autonomous communities and provinces (long format: one row per poll × area × party)

- **Source:** https://en.wikipedia.org/wiki/Sub-national_opinion_polling_for_the_2026_Spanish_general_election. The anchor to each area's section is in `compiled_from`, and the poll's own citation is in `source_url`.
- **Size:** 489 poll×area rows with fieldwork ending in Nov 2026 (most end 1–23 Nov).
- **`cell_note`:** "efn:FA" means the party is counted inside Frente Amplio in that poll; "efn:ERC" means Podemos is counted inside ERC in Catalonia.
- **Coverage, in-window rows:**
  - **Catalonia, Basque Country, Navarre, Madrid:** seat estimates only (GAD3, SW Demoscopia, Sigma Dos, SocioMétrica, Sondaxe; YouGov/Ara also covers Catalonia). **Vote shares: NOT FOUND.**
  - **Galicia:** Sondaxe/La Voz de Galicia gives shares and seats for Galicia and for each of the four provinces.
  - **Canary Islands:** GCEMOP, Perfiles and Ágora Integral give shares. GCEMOP and Perfiles also give the Las Palmas and Santa Cruz de Tenerife provinces.
  - **Andalusia:** CENTRA/CEA gives shares. Social Data/Grupo Viva gives shares for Andalusia and all 8 provinces.
  - **Valencian Community:** Demoscopia Servicios/Mitjans gives shares for the community and its 3 provinces.
  - **Murcia:** CEMOP and OBEDE/UCAM give shares.
  - **Aragon:** A+M/Heraldo gives shares.
- **Checked at the primary source:**
  - **SW Demoscopia/La Séptima, 23 Nov:** https://laseptima.com/wp-content/uploads/2026/11/barometro-n19-23nov2026.pdf
  - Its central regional seat allocations were added as rows marked `VERIFIED AT PRIMARY SOURCE`.
  - National central allocation: PSOE 136, PP 125, Vox 47, FA 9, ERC 11, Bildu 7, Junts 4, PNV 3, AA 3, BNG 2, CC 1, PP–UPN 2.

## Caveats (read before modelling)

1. **The 2026 party landscape differs from 2023.** Sumar no longer runs as in 2023. **Frente Amplio (FA)** runs nationally, with regional lists:
   - Compromís: Front Valencià (FV), shown separately by most pollsters;
   - UPC (Unidad del Pueblo Canario, which includes NC-BC and Podemos in the Canaries);
   - Ara Més–FA in the Balearics.
   Podemos runs separately in most of Spain, but jointly campaigns with ERC in Catalonia. New lists include **SALF** and **Adelante Andalucía** (AA).
2. **PP and UPN run a joint PP–UPN list in Navarre** (per SW Demoscopia PDF). In 2023 they ran separately (PP 0 seats, UPN 1 seat).
3. **Wikipedia sometimes changes what the pollster published.** In the SW 23 Nov row, Wikipedia shows PP 30.3% / 123–129. The PDF has PP 30.1% / 121–127 plus PP–UPN 0.2% / 2, so Wikipedia added PP–UPN into PP. Its seat ranges for SW are the P25–P75 intervals. Other rows were **not** checked at source; treat them as secondary data.
4. **Fieldwork dates:** tracking polls (SocioMétrica "1 Sep–23 Nov", SW "26 Oct–23 Nov", EM-Analytics "9–23 Nov") have rolling windows. `fieldwork_end` is the last day.
5. **Publication ban:** the legal ban on publishing polls starts on 24 Nov 2026, per the campaign timetable in https://en.wikipedia.org/wiki/2026_Spanish_general_election. Later rows come from foreign-hosted outlets or party trackings.
6. **CIS method:** CIS uses a "scenario" method (Alaminos-Tezanos model, per the 3587 ficha técnica). In the files here it puts PSOE well above private pollsters. Its 3584 seat ranges are 5th–95th percentile, not central estimates.
7. **Fieldwork window:** no poll in either CSV has fieldwork after 28 Nov 2026. Sample and turnout are `NOT FOUND` where the wiki shows "?".
