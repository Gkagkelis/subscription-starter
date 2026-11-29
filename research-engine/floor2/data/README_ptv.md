# Greek propensity-to-vote (PTV) microdata: what exists and what we could get

Checked 29/11/2026. Every fact below comes from a page, API record or document that was downloaded and read. Facts that
could not be checked are marked **not verified**. No values or variable names were invented.

## Bottom line

- **No Greek survey with PTV items ("how probable is it that you will ever vote for party X", 0–10) could be downloaded
  openly from here.** Every source with real PTV items needs a login or registration. Two sources may be open but could
  not be reached because the host blocks this network.
- So **no `gr_ptv_<dataset>.csv.gz` extract was built.** No file was made with empty `ptv_*` columns, because it would
  look like data when it is not.
- Documentation (codebooks, questionnaires, party lists) that *was* freely downloadable is kept in
  `.synthetic-lab-data/raw/ptv/<dataset>/docs/`. That folder is not in git.
- `floor2/ptv.py` expects ELNES/EES PTV donors. For now it has none. The fastest path is **EES 2019 (GESIS ZA7581)**,
  where PTV items for Greece are confirmed (see below). It needs a free GESIS account.

## Datasets checked

| # | Dataset | Status | PTV for Greece? | Access |
|---|---|---|---|---|
| 1a | ELNES 2023 (Hellenic National Election Study, Andreadis et al.) | **not found** in any public repository | not verified | – |
| 1b | ELNES 2019 | Greek CSES Module 5 component only (row 3) | **no** PTV in the released CSES part | CSES (row 3) |
| 1c | ELNES 2009 / 2012 / EES-2014 Greek panel / 2015 web surveys | found on openICPSR | not inspected | **login required** (openICPSR / ICPSR account) |
| 2a | EES 2024 Voter Study (GESIS ZA8868) | found | PTV battery confirmed in the study abstract; Greek party list **not verified** | **login required** (GESIS, category A) |
| 2b | EES 2019 Voter Study (GESIS ZA7581) | found | **yes, 7 parties (verified from the official party codebook)** | **login required** (GESIS, category A) |
| 2c | EES 2019 Stacked Data Matrix (GESIS ZA7890) | found | yes (derived from ZA7581 Q10) | **login required** (GESIS, category A) |
| 3 | CSES Module 5 (Greece 2015, Greece 2019); CSES Module 6 | found | **no** PTV: CSES uses party like–dislike (0–10) instead. Greece is **not** in CSES Module 6 (Advance Release 3) | free direct download after a voluntary web registration form |
| 4a | What2vote 2023 VAA data (FES Athens; SoDaNet) | found | **yes**, 6 parties (per the FES report) | **could not be reached**: SoDaNet returns HTTP 403 (Cloudflare) to this network; terms not verified |
| 4b | EKKE national post-election survey 2024 (2023 elections; SoDaNet) | found | **not verified** | **could not be reached**: SoDaNet 403; terms not verified |
| 4c | Euroscepticism survey, Greece, May 2019 (UK Data Service ReShare 853917) | found | **no** PTV (checked in the Greek questionnaire) | data restricted (UKDS End User Licence; file marked `staffonly`) |
| 4d | Harvard Dataverse, Zenodo, OSF, DataCite, CESSDA catalogue searches | no other Greek PTV microdata found | – | – |

## Details per dataset

### 1. ELNES (Hellenic National Election Studies)
- Site: https://elnes.gr/studies. It lists voter studies only up to 2015 ("as soon as the datasets are available we will
  update you"). It has no 2019 or 2023 data links.
- ELNES 2023: an ECPR paper (https://ecpr.eu/Events/Event/PaperDetails/82900) and an AUTh thesis
  (https://doi.org/10.26262/heal.auth.ir.360411) describe the survey. No data deposit was found on openICPSR (via DataCite),
  Harvard Dataverse, Zenodo, OSF, SoDaNet (via DataCite/CESSDA) or GESIS (via CESSDA). Contact: info@elnes.gr.
- ELNES 2019: released as the Greek component of CSES Module 5 (GRC_2019; PI Ioannis Andreadis). Fieldwork was
  12 Dec 2019 – 07 Mar 2020, N = 1,324 in CSES (`cses5_codebook_part1_introduction.txt`). The design report gives 1,537
  completed and 104 partial interviews, and the weight is `sample_weight` = 1 / number of mobile phones owned
  (`GRC_2019_Design.pdf`). The English questionnaire (`GRC_2019_English.pdf`) has **no** PTV wording.
- Older ELNES on openICPSR (all need an ICPSR/openICPSR login to download; licence field is empty in DataCite; the
  pages are behind Cloudflare and could not be read from here):
  - Hellenic Voter Study 2009: https://doi.org/10.3886/E100018V3 (CSES Module 3, phone, 10–18 Dec 2009)
  - Hellenic Voter Study 2012: https://doi.org/10.3886/E100022V6 (19 Oct 2012 – 5 Jan 2013; 529 web + 500 face-to-face)
  - Hellenic Panel Study: EES 2014: https://doi.org/10.3886/E100027V12
  - Web based surveys – Greek Elections 2015: https://doi.org/10.3886/E100074V22
  - PTV variables in these files: **not inspected**.

### 2b. EES 2019 Voter Study (ZA7581): best confirmed source
- DOI (latest, v2.0.1): https://doi.org/10.4232/1.13846 (GESIS: https://search.gesis.org/research_data/ZA7581).
- Access: GESIS category **"A – Data and documents are released for academic research and teaching"**. Downloading needs a
  free GESIS account (login). GESIS usage terms are accepted at download. They could not be read from here, and GESIS
  normally forbids passing data to third parties. So, to be safe, **do not commit the microdata or a row-level extract to the
  repo** until the terms have been read. Keep it under `.synthetic-lab-data/`. Commercial use is not covered by
  category A.
- Fieldwork 14 Jun – 7 Nov 2019 (DataCite "Collected"), online access panels with quotas (Gallup International).
- Greek N = **1,005**. This is the total of the Greek cross-tables in the ZA7890 stacked codebook, Table B.12.5.
- PTV battery `Q10_1 … Q10_7` for Greece. Source: the official party codebook `ZA7581_cp.csv`, downloaded from
  https://access.gesis.org/dbk/67448 and kept at `.synthetic-lab-data/raw/ptv/ees2019/docs/`:

  | EES variable | Party (English name in codebook) | our column |
  |---|---|---|
  | Q10_1 | Coalition of the Radical Left | `ptv_SYRIZA` |
  | Q10_2 | New Democracy | `ptv_ND` |
  | Q10_3 | Golden Dawn | `ptv_XA` |
  | Q10_4 | Panhellenic Socialist Movement / Movement for Change | `ptv_PASOK` |
  | Q10_5 | Communist Party of Greece | `ptv_KKE` |
  | Q10_6 | The River (Greece) | `ptv_POTAMI` |
  | Q10_7 | Independent Greeks | `ptv_ANEL` |

  Greek Solution (Ελληνική Λύση) and MeRA25 appear in the codebook **only** as vote-choice codes, with **no** Q10 PTV
  variable. Union of Centrists, Popular Unity and Ecologist Greens also have no PTV.
  Νίκη, Πλεύση Ελευθερίας, Σπαρτιάτες, Νέα Αριστερά and Φωνή Λογικής did not yet exist or run in 2019.
- The same codebook maps the other variables: Q13_x = left–right placement of party x, Q7 = EP-2019 vote, Q9/Q25 = national
  vote codes, Q2 = most suitable party. Party codes for Greece: 1201–1212 (Q7).
- Weight variable, sex/age/education/region variable names: **not verified**. They are in the main ZA7581 codebook, which
  needs the GESIS page. The stacked codebook mentions recoded `D4_1_rec` (age) and `EDU_rec` (education) from the original
  `D4_1` and education variables.

### 2a. EES 2024 Voter Study (ZA8868)
- DOI: https://doi.org/10.4232/1.14409, version 1.0.0 (2024-11-04). Fieldwork 10–30 Jun 2024 (DataCite). At least 1,000
  interviews per member state (Greece included), CAWI, quota sample (B2FIND/CESSDA abstract). The abstract confirms
  "propensity to vote questions". It also says NUTS III regional information "will be offered at a later stage".
- Access: GESIS category **A**, login required, same limits as above.
- Greek N, the Greek PTV party list and variable names: **not verified**. The codebook could not be reached because
  search.gesis.org blocks this network, and no access.gesis.org document id was found.

### 3. CSES
- Module 5: https://cses.org/data-download/cses-module-5-2016-2021/ (`cses5_csv.zip`, `cses5_stata.zip`, `cses5_spss.zip`, …).
  Greece 2015: N = 1,078, fieldwork 29 Oct 2015 – 29 Feb 2016. Greece 2019: N = 1,324, fieldwork 12 Dec 2019 – 07 Mar 2020.
- Module 6 (Advance Release 3, `M6AR3_V6.*`): https://cses.org/data-download/cses-module-6-2021-2026/. **Greece is not
  included** (no GRC study documents; Greece does not appear among M6 polities).
- CSES describes its data as "a single, free, public dataset". The download page asks users to fill in a registration form
  (https://cses.org/registration/: email, name, organisation). The zip links themselves are public.
- **No PTV.** CSES has party like–dislike scales (0–10) instead. The CSES-6 codebook itself notes that Switzerland asks
  PTV "rather than party likability". Like–dislike is not the same measure, so it was **not** downloaded or used as PTV.
  If wanted, the Greece 2019 like–dislike items can be extracted after the CSES registration.

### 4a. What2vote 2023 (VAA)
- DOI: https://doi.org/10.17903/FK2/AWSSD3 (SoDaNet Data Catalogue). Creators: Rori, Georgiadou, Roumanias, Sotiropoulos,
  Teperoglou, Tsatsanis, Tsirbas.
- From the FES report (Rori et al., *The Greek party landscape in 2023*, https://collections.fes.de/publikationen/ident/fes/21157):
  - PTV for "the six parties represented in the Greek parliament", question «How likely are you to vote for each of the
    following parties?» on 0–10.
  - Also: birth year, gender, education, place of residence, 30 policy items, 2019 vote recall and 2023 vote intention.
  - 137,579 valid responses collected 18 Apr – 25 Jun 2023. 94,564 have full background data and a weight.
  - Post-stratification weights (Kieskompas): age × sex × education × 13 regions × 2019 vote recall, trimmed at the 95th percentile.
  - This is a self-selected VAA sample, not a probability sample.
- Which six parties, the variable names, the licence and whether login is needed: **not verified**, because SoDaNet answers
  HTTP 403 to this network.

### 4b. EKKE national post-election survey 2024
- DOI: https://doi.org/10.17903/FK2/JQZQDA. Georgiadou, Linardis, Seriatos. Ministry of Interior – EKKE agreement.
- Post-election for May/June 2023 and pre-election for EP 2024. CATI 25/04–24/05/2024, CAWI 29/04–30/05/2024. Quota sample,
  voters aged 17+ (CESSDA record). It continues an equivalent 2019 post-election survey.
- PTV items, N, licence and access: **not verified** (SoDaNet 403).

## What the user needs to do (register / log in)

1. **GESIS account** (free, academic use): https://search.gesis.org. Then download
   - ZA7581 EES 2019 Voter Study v2.0.1 (Stata or SPSS) **and its codebook**,
   - ZA8868 EES 2024 Voter Study v1.0.0 (+ codebook / Greek questionnaire),
   - optionally ZA7890 (EES 2019 stacked matrix), ZA5160 (EES 2014) and ZA5055 (EES 2009).
2. **SoDaNet** (https://datacatalogue.sodanet.gr): open in a normal browser and download What2vote 2023 (FK2/AWSSD3) and the
   EKKE 2024 post-election survey (FK2/JQZQDA), if their terms allow. A login may be needed (not verified).
3. **openICPSR / ICPSR account**: older ELNES files (2009, 2012, EES-2014 Greek panel, 2015).
4. **CSES registration form** (optional, free): only if like–dislike scores for Greece 2015/2019 are wanted.
5. **ELNES 2023**: ask the ELNES team (info@elnes.gr) whether and where the data will be released.

Place downloaded files under `.synthetic-lab-data/raw/ptv/<dataset>/`. A row-level extract can then be built with the column
layout below. Keep GESIS-derived extracts out of git unless the accepted terms clearly allow it.

## Planned extract layout (not yet built)

`respondent_id, weight, sex, age, education (tertiary / secondary / primary_or_less), region (NUTS1/NUTS2),
left_right (0–10), vote_intention, vote_recall_last_national, ptv_<PARTY> …` (0–10, missing = blank). Party column
names follow `gr_parties_v2023b.csv` (`ND, SYRIZA, PASOK, KKE, EL, NIKI, PLEFSI, MERA25, SPARTIATES, FONI_LOGIKIS`), plus
`NEA_ARISTERA` and the historical `XA, POTAMI, ANEL` for 2019.

## Local files (not in git)

`.synthetic-lab-data/raw/ptv/`
- `ees2019/docs/ZA7581_cp.csv`: EES 2019 party/variable codebook, UTF-8. Greek party names are "?" in the GESIS original.
- `ees2019/docs/ZA7581_cp_original.csv`: the same file as downloaded.
- `ees2019/docs/ZA7890_stacked_codebook_dbk72943.pdf`: EES 2019 SDM codebook (source of Greek N = 1,005).
- `ees2024/docs/ZA8868_ddi.xml`: GESIS OAI DDI study record (no document links).
- `cses/docs/`: CSES-5 and CSES-6 codebooks, plus GRC_2019 questionnaire and design report.
- `what2vote2023/docs/fes_21157.pdf`: FES report with the What2vote method section.
- `ukds853917/docs/q_gr.pdf`: Greek questionnaire of the 2019 Euroscepticism survey (no PTV).
