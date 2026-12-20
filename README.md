# The Paleblood Codex

An unofficial reading companion for *Bloodborne* and *The Old Hunters*. Explore 38 chapters across seven eras, ten essays, character dossiers and original English records with selected Japanese annotations.

## Start reading

Open `index.html` in this folder, or run the optional local preview from PowerShell.

```powershell
.\start-server.ps1 -Port 8080 -NoBrowser
```

The archive, its scripts and its images work offline. Opening an external source or streaming a trailer needs a connection. Notes, bookmarks, chapter progress and preferences live in the browser. Export a backup from My library before clearing site data. Browsers may store local file and server preferences separately.

- Press Ctrl+K or / to search. Japanese text such as 青ざめた血 is searchable where it appears in the archive.
- Use the release selector in the header or mobile menu. Dialogue and search also let you hide cut text or show only records marked cut.
- Open any source button to inspect a record. Copy a concise citation or a direct link. Escape closes the record, and the Back button returns to the reading position.
- Use Tools for the timeline, relationship search, spoiler settings, source comparison and reading mode. The spoiler controls operate on whole entries. A chapter can still refer to later events.

## Reading the archive

The chronicle and biographies offer editorial interpretations. Each mystery opens with a short answer, its level of support, a primary source and a competing reading. Dashed graph connections indicate interpretations. The evidence guide explains those labels.

The 203 character dossiers include groups and unused characters. The item index separates 462 items and ten additional origin or menu records. The 3,099 text records across 45 collections include spoken lines, notes, prompts and unused text. The three base endings appear alongside the expansion finale.

## Maintaining sources

Edit the JSON in `data/` and rebuild the JavaScript bundles. Run both checks from this directory using Python 3.10 or newer. They use only the standard library.

```powershell
python scripts/build_site.py --strict
python scripts/test_evidence.py
```

Each primary citation includes `game`, `source`, `type` and `quote`. Item citations pin an `item_id`, including the specific variant. Dialogue citations pin a `speaker_id` and an ordered `line_ids` array. Strict builds check the whole passage against the linked local records after normalizing case, punctuation, whitespace and Unicode. The tests also exercise incorrect variants, incomplete excerpts and noncontiguous lines. These checks establish consistency with the bundled archive. They do not independently establish the historical claims in the essays.

The cut / unused flag follows explicit annotations on lines, scenes and collections. An unmarked record alone does not prove it appears during play.

## Useful test routes

Append a fragment to the local page address.

- `#story?era=era_5_research_hall_choir_mensis_ritual&chapter=ch_25_mensis_audience_with_mergo_and_roms_veil` opens the Mensis chapter. The Cord points to record 4323.
- `#items?id=goods_4323` opens the Wet Nurse variant directly.
- `#dialogue?speaker=gehrman&line=501401&end=501403` highlights a three-line passage.
- `#dialogue?speaker=gehrman&status=cut` shows the unused lines in that collection.
- `#search?q=青ざめた血` exercises Japanese search.
