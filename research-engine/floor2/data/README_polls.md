# Greek final pre-election polls vs official results

Collected 29/11/2026. Every number comes from a page that was downloaded and read;
nothing was invented. Built by `research-engine/floor2/data_build/gr_polls_parse.py`
and `gr_polls_compare.py`, run as `python3 -I <script> <raw_dir> ...` (raw downloads are kept in
`.synthetic-lab-data/raw/gr_polls/`, which is not in git).

## Files

| file | content |
|---|---|
| `gr_final_polls.csv` | 105 national polls whose fieldwork ended in the 14 days before the blackout (38 Sep 2015, 16 in 2019, 12 May 2023, 22 June 2023, 17 EP 2024). Exit polls dropped. `source_url` = the poll's own citation in Wikipedia; `wiki_page` = the table it came from. |
| `gr_official_results.csv` | % of valid votes per party = party votes / sum of party votes (blank and invalid excluded), from the `{{Election results}}` template of the Wikipedia election article, which cites the Ministry of Interior (`ministry_source_url`). |
| `gr_poll_vs_result.csv` | per election and party: mean of the polls (latest poll per pollster, inside the window), n_polls, min/max, official result, result − mean, result / mean. |

## Sources

- Polls: raw wikitext (`action=raw`) of
  - https://en.wikipedia.org/wiki/Opinion_polling_for_the_September_2015_Greek_parliamentary_election
  - https://en.wikipedia.org/wiki/Opinion_polling_for_the_2019_Greek_parliamentary_election
  - https://en.wikipedia.org/wiki/Opinion_polling_for_the_May_2023_Greek_parliamentary_election
  - https://en.wikipedia.org/wiki/Opinion_polling_for_the_June_2023_Greek_parliamentary_election
  - https://en.wikipedia.org/wiki/2024_European_Parliament_election_in_Greece (section "Opinion polling"; the separate
    "Opinion polling for the 2024 European Parliament election in Greece" page does not exist: 404)
- Results: the Wikipedia election articles for the same five elections (2015, 2019, May 2023, June 2023, EP 2024). Their
  results templates cite the Ministry: `ekloges-prev.singularlogic.eu/2019/...` for 2019 and
  `ekloges.ypes.gr/current/...` for the others. As a check, the computed shares match the result rows that the polling pages
  print for May 2023 and EP 2024 (to 0.1 points).
- 2024 supplements: for 8 EP-2024 polls, Wikipedia shows "–" for Νίκη / Νέα Αριστερά / Φωνή Λογικής. These values were added
  from the poll's own cited article (tanea.gr, tovima.gr, newpost.gr, enikos.gr, star.gr, dailypost.gr). The quoted Greek
  sentence is kept in the `supplement_note` column. The same articles confirmed that the published figures are the
  **εκτίμηση ψήφου** (vote estimate) and match Wikipedia's numbers for the other parties, so those rows have
  `base=vote_estimate_verified_in_source`.

## Publication blackout (verified)

ν.3603/2007 art. 7 §1, as amended by ν.4315/2014 art. 32 for parliamentary elections and by ν.4255/2014 art. 16 for
European elections, bans publishing polls **from one day before the election until 19:00 on election day**
(https://www.taxheaven.gr/law/4315/2014/arthro/32, https://www.taxheaven.gr/law/4255/2014/arthro/16). The earlier
15-day ban was lifted in December 2014. I did not check whether a later law changed this rule. The fieldwork dates in the data
fit it: the last polls end on the Friday before each election.

| election | election day | blackout starts | window (fieldwork end) |
|---|---|---|---|
| GR_2015_09 | 2015-09-20 | 2015-09-19 | 2015-09-05 … 2015-09-18 |
| GR_2019_07 | 2019-07-07 | 2019-07-06 | 2019-06-22 … 2019-07-05 |
| GR_2023_05 | 2023-05-21 | 2023-05-20 | 2023-05-06 … 2023-05-19 |
| GR_2023_06 | 2023-06-25 | 2023-06-24 | 2023-06-10 … 2023-06-23 |
| EP_2024_06 | 2024-06-09 | 2024-06-08 | 2024-05-25 … 2024-06-07 |

## Caveats

1. **Base.** Wikipedia says the tables list voting-intention estimates. Where a pollster published only raw intention with
   undecided voters included, Wikipedia **re-scaled it to valid votes by a rule of three**. So `base=wiki_valid_vote` means
   "on valid votes, either the pollster's estimate or Wikipedia's re-scaling of raw intention". I did not check this poll
   by poll, except for the 8 EP-2024 rows above. No row is raw intention including undecided voters.
2. **Latest per pollster.** Pollster names are matched without regard to case (Marc = MARC). In Sep 2015, MRB/Star has
   two rows with the same end date; the first one listed was kept. Clients are ignored, so Metron/Mega and Metron/To Vima
   count as one pollster.
3. **Small parties are often missing.** In EP 2024, Metron Analysis/Mega, Alco/Alpha, Interview/Political and Pulse RC
   (30 May) give no figures for Νίκη/Νέα Αριστερά/Φωνή in the text that could be read. The Metron article says only that Νίκη
   and Πλεύση are "above 4%" and that ΜέΡΑ25, Νέα Αριστερά and Φωνή are "around 3%". Wikipedia's Metron Πλεύση figure of
   4.5 could not be found in the article text (it is probably in an image). For those parties n_polls is 7 of 10 pollsters.
   In 2019, Πλεύση is missing for 3 of 10 pollsters. In May 2023, Νίκη and Πλεύση are missing for 2 of 8.
4. **Party lineage.** PASOK_KINAL = Δημοκρατική Συμπαράταξη (PASOK–DIMAR) in 2015, ΚΙΝΑΛ in 2019, ΠΑΣΟΚ-ΚΙΝΑΛ in 2023/2024.
   PLEFSI = Πλεύση Ελευθερίας. FONI ran in June 2023 (0.43%) but no poll in the window listed it.
5. **Not a field survey of our own.** These figures are other organisations' published polls. They are used only as an
   external benchmark (the `poll_benchmark` setting stays closed unless the user explicitly opens it).

## Parties whose poll mean was between 2% and 4%

| election | party | poll mean | n | official result | result / mean |
|---|---|---|---|---|---|
| 2015-09 | ANEL | 2.82 | 18 | 3.69 | 1.31 |
| 2015-09 | EK | 3.37 | 18 | 3.44 | 1.02 |
| 2015-09 | LAE | 3.75 | 18 | 2.86 | 0.76 |
| 2019 | EL | 3.40 | 10 | 3.70 | 1.09 |
| 2019 | MERA25 | 3.35 | 10 | 3.44 | 1.03 |
| 2019 | XA | 3.79 | 10 | 2.93 | 0.77 |
| 2023-06 | EL | 3.76 | 11 | 4.44 | 1.18 |
| 2023-06 | MERA25 | 2.53 | 11 | 2.50 | 0.99 |
| 2023-06 | NIKI | 3.12 | 11 | 3.70 | 1.19 |
| 2023-06 | PLEFSI | 3.65 | 11 | 3.17 | 0.87 |
| 2023-06 | SPARTIATES | 2.95 | 10 | 4.68 | 1.59 |
| 2024 EP | MERA25 | 2.83 | 10 | 2.54 | 0.90 |
| 2024 EP | NIKI | 3.60 | 7 | 4.37 | 1.21 |
| 2024 EP | PLEFSI | 3.61 | 10 | 3.40 | 0.94 |
| 2024 EP | NEA_ARISTERA | 2.96 | 7 | 2.45 | 0.83 |
| 2024 EP | FONI | 2.77 | 7 | 3.04 | 1.10 |

In May 2023 no party had a mean between 2% and 4%. EL (4.04 → 4.45) and MeRA25 (4.05 → 2.63) were just above 4%;
Νίκη (1.67 → 2.92) and Πλεύση (1.63 → 2.89) were below 2%.
