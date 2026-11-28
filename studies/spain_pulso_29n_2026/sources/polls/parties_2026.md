# Parties and coalitions standing on 29 November 2026 (Congreso), and how they map to the poll columns

Sources I read (raw wikitext saved in `raw/`):
- es.wikipedia "Elecciones generales de España de 2026", section Candidaturas: https://es.wikipedia.org/wiki/Elecciones_generales_de_Espa%C3%B1a_de_2026
- en.wikipedia "2026 Spanish general election", section Parties and lists: https://en.wikipedia.org/wiki/2026_Spanish_general_election
- CIS estimates (they list the 2026 candidacies by name): https://www.cis.es/documents/d/cis/3584_estimacion-pdf and https://www.cis.es/documents/d/cis/3587_estimacion-pdf
- Official proclamation of candidacies (cited by es-wiki, not opened by me): https://www.juntaelectoralcentral.es/cs/jec/eleccionesEnCurso/Elecciones_generales_2026?apartado=candidaturas

## Main candidacies and column mapping

| Poll column (`polls_nov2026.csv`) | 2026 candidacy | Who is in it (per es/en Wikipedia) | Notes / change vs 2023 |
|---|---|---|---|
| PP | Partido Popular (PP) | PP; UPN (in Navarra only); Foro Asturias (informally, per en-wiki) | In 2023 UPN ran on its own (1 seat, 0.21%). In 2026 PP and UPN run together **only in Navarra**. The Wikipedia PP column is **PP+UPN**. Where the pollster published UPN on its own, `PP_alone_published` and `UPN` hold the separate figures (33 rows). Example checked at source: Data10 2–3 Nov published PP 32.4; Wikipedia shows 32.7 = PP 32.4 + UPN 0.3. |
| PSOE | PSOE (with PSC in Catalonia) | PSOE, PSC | Same as 2023. Officially PSOE and PSC are separate lists; BOE 2023 shows them apart (6,600,383 + 1,221,335 = 7,821,718). |
| Vox | Vox | Vox | Same as 2023. |
| **Sumar** (this column holds **Frente Amplio, FA**) | Frente Amplio (head of list Ada Colau) | IU, Movimiento Sumar, Catalunya en Comú, Más Madrid, CHA, Izquierda Asturiana, Recortes Cero, Batzarre, Verdes Equo, IdPA, Somos. Regional allied lists: **Unidad del Pueblo Canario (UPC)** = NC-BC + Podemos Canarias + IUC + Sumar; **Ara Més–Front Ampli** = Ara Més + EUIB + Sumar + others (Balearics) | **There is no "Sumar" list in 2026.** The 2023 Sumar coalition (31 seats, 12.33%) split into five lists: Frente Amplio, Podemos, Compromís–Front Valencià, UPC, Ara Més–FA. es-wiki apportions the 2023 seats as 22 FA, 3 Podemos, 4 Compromís–FV, 1 Ara Més–FA, 1 UPC. On Wikipedia the FA column = FA + UPC + Ara Més–FA (es-wiki note says so; cell comments confirm it, e.g. 40dB FA 3.9 + UPC + Ara Més = 4.4; CIS FA 5.7 + UPC 0.4 + Ara Més 0.3 = 6.4). Some rows also add CHA where a pollster shows it apart (SocioMétrica). |
| `FV_Compromis` (extra column) | Compromís: Front Valencià (Àgueda Micó) | Més-Compromís, IdPV, Verds, CCPV, Podem (Valencia), EUPV, ERPV, Recortes Cero | In 2023 Compromís ran inside Sumar. en-wiki says FV plans its own parliamentary group, separate from FA. **When a pollster did not give FV on its own, Wikipedia merged FA+FV into one cell.** Then the Sumar column includes FV and `Sumar_col_includes_FV = yes`. |
| Podemos | Podemos (Irene Montero) | Podemos | Ran inside Sumar in 2023. In 2026 it runs alone in most of Spain. In **Catalonia it campaigns with ERC**; CIS reports "ERC-Podemos" and says there is no formal coalition. In the Canaries it is inside UPC. In Valencia it is inside Compromís–FV. In Menorca/Ibiza it is in the PSOE-led Senate alliance. |
| ERC | Esquerra Republicana (Gabriel Rufián) | ERC; Podem in Catalonia (en-wiki) | CIS labels it "ERC-Podemos". Wikipedia puts that figure in the ERC column. |
| Junts | Junts per Catalunya (Míriam Nogueras) | JxCat, Demòcrates de Catalunya, MES | Same as 2023. |
| EHBildu | EH Bildu (Oskar Matute) | Sortu, EA, Alternatiba | Same as 2023. |
| PNV | EAJ-PNV (Maribel Vaquero) | PNV | Same as 2023. |
| BNG | BNG (Néstor Rego) | BNG | Same as 2023. |
| CC | Coalición Canaria–Municipalistas Primero Canarias (Cristina Valido) | CCa, 1ºCAN | In 2023 CCa ran alone. NC-BC, which ran separately in 2023, is now inside UPC (left bloc). |
| SALF | Se Acabó La Fiesta (Alvise Pérez) | SALF | **New at a general election.** It did not stand in 2023. In the EU 2024 election it took 4.58% (it ran as a grouping of electors). |
| `AdelanteAndalucia` (extra column) | Adelante Andalucía | AA | Ran in 2023 (0.21% in Andalusia, no seat). Wikipedia polls list it in 2026. |
| UPN | — | — | No separate national list in 2026 (it runs with PP in Navarra). The column is filled only where a pollster published UPN apart. |
| Others | — | — | Wikipedia does not publish "Others". The column is filled only for the two official CIS rows (CIS "Otros partidos"). |

Other lists with no seats in the outgoing parliament (es-wiki, Formaciones sin representación): PACMA, Por un Mundo Más Justo, Escaños en Blanco, SALF, Democracia para el Siglo 21 (D21 + UCIN; CIS 3587 gives it 0.1%), Frente Obrero, FE de las JONS, PCTE, Adelante Andalucía, Drago Canarias, Coalición Existe (Teruel Existe + Aragón Existe), Soria ¡Ya!, Iustitia Europa, Alhora, Alantre. PCPE calls for a null vote.

## Senate-only alliance (does not affect the Congress columns)
en-wiki: PSOE, IU, Sumar, Más Madrid, Compromís, CHA, Batzarre, Ara Més, GxF and Podemos (Menorca/Ibiza) stand together for the Senate in some places as "Senado de Progreso" (SDP). ERC and EH Bildu also have a joint Senate list.

## Comparing with 2023
- 2023 "Sumar" (12.33%, 31 seats) should be compared with the 2026 sum of **FA (incl. UPC and Ara Més) + Compromís–FV + Podemos** (+ the Podemos share inside ERC in Catalonia, which cannot be separated). The poll columns `Sumar` (+`FV_Compromis` when separate) + `Podemos` approximate that sum.
- 2023 "PP" (33.06%) was PP alone. 2026 "PP" in polls is PP+UPN; 2023 PP+UPN = 33.06 + 0.21 = 33.27%.
- 2023 NC-BC (0.18%) was outside Sumar and CC. In 2026 it is inside UPC (FA column).
