# The Paleblood Codex — Complete History of Yharnam, Byrgenwerth & The Old Hunters

A museum-grade, **100% offline-capable**, primary-source searchable encyclopedia and chronological history of **Bloodborne** and **The Old Hunters** (`v1.09` Complete / GOTY English & Japanese `FMG` archives).

---

## Instant Launch (Zero Server Required or Local HTTP)

The entire archive compiles its canonical JSON datasets into synchronous offline JavaScript bundles (`assets/data/bb_*.js`) loaded via local `<script>` tags—eliminating all `fetch()` CORS errors on `file:///` and requiring **zero external CDNs, fonts, or network requests**.

### Option 1 — Direct Offline File Launch (`file:///`)
Open `R:\Bloodborne\index.html` directly in any modern browser:
```text
file:///R:/Bloodborne/index.html
```

### Option 2 — Local HTTP Server (`http://127.0.0.1:8080/`)
Double-click `start-server.bat` or run via PowerShell:
```powershell
pwsh -NoProfile -File R:\Bloodborne\start-server.ps1 -Port 8080
# Headless / CI mode (no browser auto-open):
pwsh -NoProfile -File R:\Bloodborne\start-server.ps1 -Port 8080 -NoBrowser
```

---

## Ten Interactive Hash-Routed Views

1. **`#overview` — Overview Dashboard**: Epigraph, historiographical introduction, live corpus counters, and the *Four Distinct One Third of Umbilical Cords* artifact showcase.
2. **`#story` — Complete 7-Era Story Chronicle**: Chronological history from Pthumeru, Loran, Isz, and Byrgenwerth's sin at the Fishing Hamlet to Laurence's Healing Church, Old Yharnam's Red Moon fire, Mensis, the Night of the Hunt, and *The Old Hunters*.
3. **`#mysteries` — Ten Central Mysteries Resolved**: Long-form primary-source essays solving *Paleblood*, *Kos & the Fishing Hamlet*, *Three Third Cords*, *Formless Oedon's Surrogates*, *Willem vs. Laurence*, *Choir vs. Mensis*, *Lady Maria & the Doll*, *Rom's Illusion*, *Cainhurst*, and *Ailing Loran*.
4. **`#characters` — Character & Entity Encyclopedia**: **203** standalone dossiers (`107` Great Ones, Byrgenwerth, Healing Church, Chalice Sovereigns & *The Old Hunters* + `96` Hunters, Covenants, Survivors, Summons & Rivals) with 5 interactive sub-tabs (*Lore Biography*, *Questline & Encounter*, *Verbatim Dialogue*, *Linked Items*, and *Story & Endings*).
5. **`#lineage` — Interactive Institutional, Bloodline & Eldritch Lineage Graph**: Pan/zoom layered **42-node / 60-edge** SVG graph (`gapY = 128`, hover-revealed edge labels, fixed zero-CLS inspector bar, and 100% node click-through to Character Dossiers & Great One drawers).
6. **`#endings` — All Canonical Endings & Expansion Finale**: Comparison matrix, interactive unlock checklists, verbatim ending monologues, and English vs. Japanese (`TalkMsg`) localization analyses (*Yharnam Sunrise*, *Honoring Wishes*, *Childhood's Beginning*, and *Returning the Sweet Child of Kos to the Sea*).
7. **`#dialogue` — Verbatim Dialogue & Handwritten World Lore Notes Archive**: Complete **3,099-line** `TalkMsg`, cutscene subtitles, `EventText` / `BloodMsg` corpus across **45** speakers (with formatted controller keycap & FMG entity badges and **60** Handwritten World Lore Notes across Waking Yharnam, Byrgenwerth, Yahar'gul, the Lecture Building, and *The Old Hunters*).
8. **`#items` — Complete Item Compendium**: **462** verbatim items (`394` Base Game + `68` *The Old Hunters*) + **10** Hunter Creation Origins & Menu Lore records (**472** total records) across all **12** Bloodborne item categories, keeping shared-name FMG records (all **4** *One Third of Umbilical Cords*, all **3** *Brain Fluid* stages, both *Blooming Coldblood Flower* variants, all **10** shape/abyssal *Petrified Blood Gem* records, and Tier-3 *Guidance*) individually addressable and inspectable.
9. **`#world` — World, Great Ones, Factions, Regions & FMG Gazetteer**: **14** Slumbering Great Ones & Eldritch Forces, **24** factions/workshops, **20** regions (**69** subregions), and **87** `NpcName` + **87** `PlaceName` + **54** Awakening Headstone Lamp FMG tables.
10. **`#search` — Sub-15ms Global Search (`Ctrl+K` / `/`)**: Primary-title-weighted instant offline search across **3,870+** indexed records with faceted Content Type and Expansion (`Base Game` / `The Old Hunters`) filters.

---

## Recompiling Static Bundles from `data/`

```powershell
python R:\Bloodborne\scripts\build_site.py --strict
```

### Repository Layout
```text
R:\Bloodborne\
├── index.html
├── start-server.ps1
├── start-server.bat
├── README.md
├── scripts\
│   └── build_site.py
├── assets\
│   ├── styles.css
│   ├── app.js
│   └── data\
│       ├── bb_story.js
│       ├── bb_characters.js
│       ├── bb_endings.js
│       ├── bb_world.js
│       ├── bb_items.js
│       ├── bb_dialogue.js
│       └── bb_xref.js
└── data\
    ├── items\items_master.json
    ├── dialogue\dialogue_master.json
    ├── dialogue\npcs_places.json
    └── lore\
        ├── story_chronicle.json
        ├── endings.json
        ├── cosmology_factions.json
        ├── characters_cosmic_dlc.json
        └── characters_hunters_yharnam.json
```
