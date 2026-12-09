# Data review list

Items found while converting the report to structured data. None were silently "fixed";
each needs a decision from the research team.

## Matrix vs. country text (flagged ⚑ in the site; remove the `flags` entry in `data/matrix.json` once resolved)
1. ~~**Germany – Renewable energy share = No** (matrix) vs. a stated 40 % renewable-share target for 2030 in the Germany text.~~ **Resolved 2026-12-08: set to Yes.**
2. ~~**Germany – Energy output = Yes** (matrix) vs. "There is no minimum or maximum energy output for an APV system defined" (Germany text and discussion).~~ **Resolved 2026-12-08: set to No.**
3. ~~**France – Responsible entity = Municipal authority** (matrix) vs. text: APV is authorised by the prefect, "rather than by the mayor".~~ **Resolved 2026-12-08: set to Regional and municipal authorities.**

## Inconsistencies inside the report
4. Spain: RENOINN first round is "EUR 144 million" in the text but "EUR 148.5 million, 199 projects" in the timeline; the text also calls the first phase "RENOINN 2". The timeline wording was used for the timeline; the text was left as written in the deep-dive.
5. Spain: text refers to "Subprogram 3" where the table says 1.3; "Program 1" vs. subprogrammes 1.1–1.3.
6. Executive summary lists "economic requirements" as an assessment area; the body uses "agronomic requirements" (and "energy market", which section 3.1 does not define). The site follows the body.
7. Austria's requirement table is captioned "Table 1 … in France".
8. The published image of Table 1 is cropped after "APV support subsidies": the "General PV subsidies" criterion (defined in 3.1) and any energy-market rows have no matrix values, so they are absent from the site matrix.
9. France "Technical requirements" contains unfinished notes ("(3) R 314-118 , 2,10m & for vertically PV: 0,8m (1), case by case").

## Fields added during conversion (need validation)
10. `scope` on each requirement (binding rule / condition for subsidy / technical standard / optional, scored in grant) and `criterion` (which matrix criterion it belongs to) were assigned from the report text. The report does not tabulate them.
11. `cited_in` on references is matched automatically by title/author. Roughly 12 of 57 references are treated as "general".
12. Timeline dates: month-only entries use the 1st of the month for sorting; the displayed label is the report's wording.

## Not included
13. Expert interview appendix (Appendix A) and the AI statement.
14. Table 4 (search strings for signal detection / update tracking).

## Rights
15. The report's colophon states all rights reserved by the authors ("No part … may be reproduced or distributed … without prior consent"). Obtain the authors' / commissioners' consent before publishing the converted content publicly. `scripts/report.gfm.md` is a full text copy of the report; exclude it from a public repository.

## Criteria background document (added 2026-12-08)
- **DE, National agricultural subsidy eligibility:** resolved as **Yes**, based on the report's statement (Fraunhofer ISE, 2024) that national agricultural support is paid for the first 20 years. Still open: the report names no law for this support; the background window says so.
- DE renewable energy share (now Yes) and DE energy output (now No) are resolved.
- **General PV subsidies:** in the criteria document but not a row in the comparison matrix, so it is not shown.
- **ES, Responsible entity:** the citation "art. 53 of Law 24/2013" has no entry in the reference list.
