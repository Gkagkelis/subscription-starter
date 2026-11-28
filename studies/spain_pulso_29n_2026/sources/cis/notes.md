# CIS sources: Spanish general election of 29 November 2026

Collected 2026-11-28. Every figure in the CSVs was parsed from the CIS PDFs listed below, using `pdftotext -layout`. The files came straight from cis.es with plain HTTPS. All rows are **primary** (`secondary_source = no`). No press coverage was used.

## Documents used

| Study | Document | URL | Local copy (raw/) |
|---|---|---|---|
| 3584 Preelectoral elecciones generales 2026 | Avance de resultados, marginales (national section pp. 1-25, then CCAA and provinces) | https://www.cis.es/documents/d/guest/es3584mar_A-pdf | es3584mar_A.pdf |
| 3584 | Estimación de voto (national estimate and seat ranges by province) | https://www.cis.es/documents/d/guest/3584_estimacion-pdf | 3584_estimacion.pdf |
| 3584 | Informe técnico de la estimación (method, 125 pp.) | https://www.cis.es/documents/d/guest/3584_informetecnico_estimacion | 3584_informetecnico_estimacion.pdf |
| 3584 | Tabulación por variables de creencias (ideology scale, religiosity) | https://www.cis.es/documents/d/guest/es3584creencias_A-pdf | es3584creencias_A.pdf |
| 3584 | Tabulación por recuerdo de voto EG 2023 | https://www.cis.es/documents/d/guest/es3584vp_A-pdf | es3584vp_A.pdf |
| 3584 | Sociodemographic / socioeconomic crosstabs (downloaded, not extracted) | https://www.cis.es/documents/d/guest/es3584sd_A-pdf , https://www.cis.es/documents/d/guest/es3584se_A-pdf | es3584sd_A.pdf, es3584se_A.pdf |
| 3584 | Press note: release on 12 Nov 2026 at 17:00 | https://www.cis.es/es/w/pr%C3%B3xima-entrega-del-avance-de-resultados-del-estudio-3584-preelectoral-elecciones-generales-2026- | p3584.html |
| 3587 Barómetro de noviembre 2026 | Marginales, with the vote estimate on the last pages | https://www.cis.es/documents/d/guest/es3587mar_A-pdf | es3587mar_A.pdf |
| 3587 | Informe técnico estimación (downloaded, not extracted) | https://www.cis.es/documents/d/guest/3587_informetecnico_estimacion | 3587_informetecnico_estimacion.pdf |
| 3582 Barómetro de octubre 2026 | Marginales, with the vote estimate on the last pages | https://www.cis.es/documents/d/guest/es3582mar_A-pdf | es3582mar_A.pdf |
| 3582 | Informe técnico estimación (downloaded, not extracted) | https://www.cis.es/documents/d/guest/3582_informetecnico_estimacion | 3582_informetecnico_estimacion.pdf |

## Fieldwork and samples

| Study | Fieldwork | Release | Sample (achieved) | Mode | Universe |
|---|---|---|---|---|---|
| 3584 Preelectoral | 7–30 Oct 2026 | 12 Nov 2026 | 45,074 (designed 45,000), 4,190 municipalities, 52 constituencies. Error ±0.5% national (95.5%, P=Q, SRS) | CATI, 14.6% landline and 85.4% mobile, sex/age quotas, weighted (PESO) | Spanish citizens aged 18+ entitled to vote in general elections and resident in Spain |
| 3587 Barómetro nov. | 10–17 Nov 2026 | 23 Nov 2026 (12:00) | 8,034 (designed 8,000) | CATI | Spanish population aged 18+ |
| 3582 Barómetro oct. | 1–6 Oct 2026 | 14 Oct 2026 (12:30) | 5,025 | CATI | Spanish population aged 18+ |

## Files

- `cis_marginals.csv`: one row per answer category. `pct` is the % of the base `base_n`. Rows labelled "Media" and "Desviación típica" hold scale statistics, not percentages; their `base_n` is the valid N for the mean. In `vote_estimate`, the "Escaños (horquilla)" rows (3584) and "Intervalo" rows (3587) hold ranges, not percentages. In multi-column tables (problems, news sources, vote reason), the column is appended to the category as `| Primer problema` … `| TOTAL`. The question code (P…) is the first token of `question_es`.
- `vote_by_ccaa.csv`: **direct vote intention** P3R and **voto+simpatía** P5a by autonomous community, taken from the CCAA sections of es3584mar_A, as % of all respondents. **CIS publishes no vote estimate by CCAA**: the estimate document gives only a national % and seat ranges by province. CIS applies the PESOCCAA weight within each CCAA. The `base_n` values equal the achieved samples in Cuadro 2 of the ficha técnica, which confirms the CCAA ordering.
- `ideology_crosstab.csv`: (a) C3 ideology 1–10, distribution and mean, by recall of the 2023 vote (es3584vp_A p. 75); (b) P3R direct vote intention by ideology position 1–10 (es3584creencias_A p. 6). Both are column %.
- `scripts/`: the parsers that produced the CSVs (`build.py`, `xtab.py`, `cisparse.py`). They read only the .txt conversions in raw/.

## Keys found and keys not found

| Key | Status | Source questions |
|---|---|---|
| econ_spain | FOUND | 3587 P5; 3582 P12 (very good … very bad, plus a spontaneous "Regular", N.S./N.C.) |
| econ_personal_vs_year | **Closest item only** | No "compared with a year ago" item exists. The rows hold the *current* personal economic situation: 3587 P4, 3582 P11 |
| political_situation | NOT FOUND | Not asked in 3584, 3587 or 3582 |
| interest_politics | NOT FOUND | Not asked |
| feeling_politics | NOT FOUND | Not asked |
| vote_probability | FOUND | 3584 P2 (0–10, mean 9.37); 3587 P9; 3582 P16 |
| vote_intention_direct | FOUND | 3584 P3R; 3587 P10R; 3582 P17R |
| vote_plus_sympathy | FOUND | 3584 P5R/P5a/P5aR; 3587 P12R/P12a/P12aR; 3582 P19R/P19a/P19aR |
| vote_estimate | FOUND | 3584 estimate (PSOE 33.3, PP 25.5, VOX 18.4, Frente Amplio 4.7 …, with seat ranges); 3587 (PSOE 34.4, PP 24.7, VOX 15.6, FA 5.7); 3582 (PSOE 34, PP 22.2, VOX 17.1, Sumar/FA 6.1) |
| vote_certainty | FOUND (proxies) | No direct "how decided is your vote" item. Used: 3584 P7 (always / usually the same party / depends); 3587 P19 (would vote as in 2023), P21, P22 (when they decide); 3582 P25, P27, P28 |
| second_option | FOUND | 3584 P4R; 3587 P11R; 3582 P18R |
| vote_reason | FOUND | 3584 P8 (first and second reason, total) |
| recall_2023 | FOUND | 3584 C1/C1aR/C1aa; 3587 P17/P18aR/P18aa; 3582 P24/P24aR/P24aa |
| leader_ratings | FOUND (partial list) | 3584 P10/P10a: Sánchez, Feijóo, Abascal, Ada Colau, Emilio Delgado, Rufián, Irene Montero (% who know them, mean 1–10). 3582 P20/P20a: Sánchez, Feijóo, Yolanda Díaz, Abascal. Trust in Sánchez and Feijóo: 3587 P13/P14, 3582 P21/P22 |
| preferred_president | FOUND | 3584 P11R/P11Ra; 3587 P8R/P8Ra; 3582 P15R/P15Ra |
| govt_evaluation | NOT FOUND | No evaluation of the government's management in any of the three studies |
| govt_preference | NOT FOUND | No preferred type of government after the election |
| problems_spain | FOUND | 3587 P6R; 3582 P13R (1st, 2nd and 3rd mention, total) |
| problems_personal | FOUND | 3587 P7R; 3582 P14R |
| ideology | FOUND | 3584 C3 (mean 4.65); 3587 P24 (4.57); 3582 P30 (4.51) |
| identity | NOT FOUND | No Linz-Moreno or belonging item |
| trust_institutions | NOT FOUND | No institutional trust battery. The only trust items concern the two leaders (stored under leader_ratings) |
| news_sources | FOUND | 3584 P1 (medium used first and second, total) and P1a (social network followed most) |
| Extra keys | added | party_most_capable (3584 P9R), expected_winner (3584 P12R, 3587 P15R), preferred_winner (3584 P13R, 3587 P16R), party_closeness (3584 C2R, 3587 P20R, 3582 P26R) |

## Caveats

1. **Leader list.** In 3584, Ada Colau, Emilio Delgado, Gabriel Rufián and Irene Montero were added to P10/P10a on 21 Oct 2026, part-way through fieldwork (note H). Their bases are much smaller: about 13,168 asked whether they know each leader, compared with 45,074 for Sánchez, Feijóo and Abascal. Yolanda Díaz, Isabel Díaz Ayuso and Alvise Pérez are **not rated** in 3584 and appear only as spontaneous mentions in preferred president (P11R). Yolanda Díaz is rated only in the October barometer 3582. **Ione Belarra appears in none of the documents.**
2. **Party labels change between studies.** 3584 and 3587 use "Frente Amplio (CHA-FA en Aragón y Comuns-FA en Cataluña)", plus regional groupings such as Compromís: Front Valencià, UPC and Ara Més-Front Ampli (notes E–F in each PDF). 3582 still uses "Sumar" and "Coalición de izquierdas". The estimate tables merge "ERC-Podemos" because the two run a joint campaign in Catalonia, while the marginals list ERC and Podemos separately. Compare across studies with care.
3. **Direct vote is a % of all respondents** (the census base). The estimate is a % of valid votes, produced by the CIS "inercia-incertidumbre" scenario model (Alaminos-Tezanos). It is a model output, not a raw marginal.
4. **A discrepancy inside one CIS document (3587).** The estimate table gives PP direct vote as 18.2, but marginal P10R in the same document gives 18.0. Both values are stored as printed.
5. **Rounding.** CIS reports one decimal. "0,0" means at least one mention. "-" means no mentions and is stored as 0 in cis_marginals.csv and as "0 (-)" in ideology_crosstab.csv.
6. **3582 vote estimate.** Values are printed as in the source, e.g. PSOE "34" with no decimal and UPN "0,04" direct. Per the CIS footnote, UPN's estimate is imputed at 0.1.
7. **Timing.** The preelectoral fieldwork (7–30 Oct) ended a month before election day. The November barometer (10–17 Nov) is the latest CIS measurement. It was released on 23 Nov, before the 24 Nov cut-off.
8. **What these files are.** They are the "avance de resultados" PDFs. Microdata were not used. CCAA figures use CIS's own PESOCCAA weighting and are the CIS's printed tables, not recomputed.
