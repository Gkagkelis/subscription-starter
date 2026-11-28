# Cross-national marginals for Spain: sources and caveats

Collected 28 Nov 2026. Every value in `marginals.csv` was read from a document saved in `raw/`. Nothing was estimated or interpolated. Items with no figure are marked `NOT FOUND`.

## A. Standard Eurobarometer 105 (Spring 2026)
- **Document:** EB105 Data Annex (catalogue NA-01-26-017-EN-N, DOI 10.2775/6992239). The copy was downloaded from a third-party mirror: https://cibum.gr/wp-content/uploads/2026/07/Eurobarometer_Standard_STD105_data_annex_en.pdf (`raw/eb105_data_annex_cibum.pdf`). The official page, https://europa.eu/eurobarometer/surveys/detail/3613, is a JavaScript app and could not be read with curl, so the file was not checked against an official download. If you need certainty, re-check the numbers against the official data annex.
- **Fieldwork:** the annex cover says "March–April 2026". Secondary press material gives 12 Mar–5 Apr 2026, but I did not read that in a primary document. One known error in the annex: its metadata page says "Autumn 2026", while the cover and running headers say Spring 2026.
- **Spain base N:** NOT FOUND. The annex has no technical specification table, so `base_n` is left blank.
- **Wave check:** Autumn 2026 (EB106) was not published as of this date, so EB105 is the latest wave.
- **Method:** each row is the Spain (ES) line of the annex table. Columns were matched to response labels by their x-position in `pdftotext -layout` output. Totals ("Total good", etc.) are the annex's own figures. Values are whole-number percentages.
- **Items covered:**
  - D73.1 direction of the country (31% right, 63% wrong)
  - QA1.x current situation: country, national economy, household finances, jobs, public services
  - QA2.x 12-month expectations, including household finances
  - QA3 main national issues: housing 39, inflation/cost of living 32, economic situation 17, health 15, unemployment 12, Middle East 11, immigration 11, international situation 11
  - QA6 trust: government 34/62/4, parliament 26/68/6, justice 49/49/2, parties 14/85/1, media 31/67/2, police 72/26/2, EU 47/46/7
  - Extras: SD18a democracy satisfaction, D71.1 and C2 political discussion and interest, D70 life satisfaction, QA8, QB5.2, QB6.1, QB10.1
- **QA3 caveat:** in 2026 the issue list has 16 named items. Pensions, taxation and energy do not appear in the annex columns.

## B. European Social Survey Round 11 (2023/24)
- **Individual items:** NOT FOUND for trstprl, trstlgl, trstplc, trstplt, trstprt, trstep, polintr, lrscale, gincdif, imbgeco, imueclt and freehms. ESS microdata (DOI 10.21338/ess11e02_0) can only be downloaded after logging in, and I found no published Spain country table for Round 11.
  - The QoG mirror of ESS means (datafinder.qog.gu.se, `ess_trparl`, etc.) only covers up to 2020.
- **Combined political trust:** recorded as **3.3** on a 0–10 scale. This is the mean of trust in parliament, parties and politicians, with post-stratification and design weights. It was reported by ESS director R. Fitzgerald: https://encompass-europe.com/comment/political-trust-in-the-european-social-survey (Dec 2024).
  - That article also has a radar chart with per-institution values (`raw/encompass_ess11_trust_chart1.png`). The chart has no data labels, so I did not read values off it.
- **Round 12:** ESS planned a first release for Nov 2026 (UKRI/ESS fieldwork update), but I did not confirm that it has happened.
- **To fill the gap:** log in at ess.sikt.no, download ESS11 (edition 2.0 or later), filter `cntry=="ES"` and weight with `anweight`.

## C. Reuters Institute Digital News Report 2026 (Spain)
- **Survey:** YouGov online panel, n = 2,008, fieldwork mid-January to end of February 2026. The sample is in the methodology table of the full PDF, https://reutersinstitute.politics.ox.ac.uk/sites/default/files/2026-06/DNR%202026%20FINAL_2.pdf (`raw/dnr2026_full.pdf`).
- **Spain page:** https://reutersinstitute.politics.ox.ac.uk/digital-news-report/2026/spain. Its charts are Datawrapper embeds, and their datasets were downloaded:
  - Cgva6: sources of news (TV 56, print 21, any online 71, social media 47)
  - wN7Vx: top networks for news (Instagram 32, Facebook 31, WhatsApp 29, YouTube 19, TikTok 16, X 16)
  - b0g7n: overall trust in news (33%)
- **Other figures from the Spain page in the PDF:** news podcasts 6%, AI chatbots 8%, pay for online news 9%, news avoidance 37%.
- **Impartiality preference:** Q5c (prefer news without a point of view, Spain 50/15/18/17) comes from the all-markets chart in the full report.
- **Instagram caveat:** Instagram is shown as +14pp year on year. That is the published figure; treat it with caution, because it may partly reflect a change in how the question was asked.
- **Telegram:** NOT FOUND. It is not in Spain's top-6 table.
- **Share/comment on news:** NOT FOUND. It is not on the 2026 Spain page.

## D. Affective polarization and political self-censorship
- **Source:** More in Common España, *Atlas de la Polarización 2025*, https://www.moreincommon.com/media/fiiclx3k/atlas-de-la-polarizacio-n-2025-more-in-common-espan-a.pdf (`raw/mic_atlas_polarizacion_2025.pdf`).
  - Online CAWI survey, n = 2,508 adults eligible to vote, fieldwork 31 Oct–9 Nov 2025.
  - Quotas by region, age × gender, municipality size and income, with raking weights. Margin of error ±1.97%.
- **Items recorded:** "situations in the last year", from the labelled chart on p.25:
  - avoided talking politics so as not to argue: 60% yes
  - felt attacked for expressing political opinions in public: 25%
  - strong argument with someone close: 24%
  - left a family or friends WhatsApp group over politics: 15%
  - broke off or stopped talking to a friend or relative over politics: 14%
  - plus three others
- Also recorded: 50% believe the political system cannot tackle the country's problems because of division.
- **Caveat:** this is an opt-in online panel, not a probability sample.
- **NOT FOUND:**
  - a direct "discomfort with a close relative or partner backing a very different party" item. CEMOP's III Encuesta Nacional de Polarización PDF returned HTTP 403.
  - willingness to reveal one's vote.
- CIS study 3535 (Tendencias Sociales V, Dec 2025) was checked and has no polarization or self-censorship items.

## Not used
OECD Trust Survey and CIS confidence scales are different instruments from the ones requested and were not mixed in.
