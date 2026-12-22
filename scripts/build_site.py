#!/usr/bin/env python3
"""
The Paleblood Codex — Static Bundle & Cross-Reference Compiler
==============================================================
Compiles the local data directory to assets/data for offline use.
Run python scripts/build_site.py --strict from the project root.
"""

from __future__ import annotations

if __package__:
    from .evidence import prepare_evidence
else:
    from evidence import prepare_evidence

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


# ---------------------------------------------------------------------------
# Generic Proper Stopwords — ZERO Moniker Bleed Policy (#84)
# ---------------------------------------------------------------------------
# Never allow any of these tokens to act as a standalone single-word moniker
# for item or speaker cross-referencing.
REQUIRED_BLOODBORNE_STOPWORDS: set[str] = {
    "blood",
    "hunter",
    "hunters",
    "old",
    "church",
    "healing",
    "yharnam",
    "nightmare",
    "dream",
    "chalice",
    "great",
    "one",
    "beast",
    "workshop",
    "byrgenwerth",
    "mensis",
    "choir",
    "cainhurst",
    "pthumeru",
    "loran",
    "isz",
    "master",
    "lady",
    "father",
    "queen",
    "saint",
    "martyr",
    "vicar",
}

EXTENDED_BLOODBORNE_STOPWORDS: set[str] = REQUIRED_BLOODBORNE_STOPWORDS | {
    # Articles, prepositions, particles & common descriptors
    "the", "of", "and", "or", "in", "at", "to", "from", "with", "for", "by", "on",
    "under", "above", "below", "first", "last", "true", "false", "impostor", "good",
    "plain", "young", "younger", "older", "elder", "lonely", "skeptical", "narrow",
    "minded", "suspicious", "retired", "harrowed", "accursed", "holy", "forgotten",
    "merciless", "undead", "formless", "vacuous", "nameless", "living", "celestial",
    "arcane", "cursed", "defiled", "sinister", "root", "short", "ritual", "central",
    "upper", "lower", "grand", "forsaken", "abandoned", "unseen", "forbidden", "ailing",
    "pale", "paleblood", "bloody", "red", "white", "gold", "golden", "silver", "black",
    "dark", "deep", "sweet", "blind", "mad", "irreverent", "eccentric", "foreign",
    # Ranks, roles, titles & generic nouns
    "doctor", "doctors", "provost", "scholar", "scholars", "intelligencer", "assassin",
    "executioner", "executioners", "vileblood", "vilebloods", "prospector", "prospectors",
    "tomb", "powder", "keg", "kegs", "heretic", "heretics", "league", "confederate",
    "minister", "dweller", "samaritan", "nun", "woman", "women", "man", "men", "girl",
    "sister", "brother", "mother", "daughter", "son", "wife", "child", "children",
    "dear", "grandmother", "beggar", "wanderer", "priest", "patient", "patients",
    "servant", "servants", "ghost", "ghosts", "widow", "widows", "townsfolk", "citizen",
    "citizens", "huntsman", "huntsmen", "mob", "ally", "companion", "twin", "twins",
    "constable", "defector", "killer", "survivor", "coachman", "gatekeeper", "graveguard",
    "henchmen", "founders", "host", "wet", "nurse", "doll", "messengers", "messenger",
    "cut", "unused", "archived", "characters", "character", "npc", "npcs", "trio", "three",
    # Locations & institutions
    "cathedral", "ward", "chapel", "clinic", "castle", "village", "yahargul", "hemwick",
    "charnel", "lane", "woods", "grave", "graveyard", "lecture", "building", "frontier",
    "astral", "clocktower", "research", "hall", "fishing", "hamlet", "orphanage", "altar",
    "despair", "labyrinth", "pthumerian", "hintertomb", "ihyll", "cosmos", "moon",
    "presence", "sea", "ocean", "well", "tower", "valley",
    # Creature & boss archetypes
    "beasts", "kin", "ones", "darkbeast", "abhorrent", "bloodletting", "starved",
    "cleric", "giant", "giants", "shadow", "shadows", "witch", "witches", "keeper",
    "watchdog", "lords", "lord", "descendant", "watcher", "watchers", "madman", "madmen",
    "escort", "brainsucker", "brainsuckers", "snatcher", "snatchers", "kidnapper",
    "kidnappers", "chime", "maiden", "maidens", "bell", "ringing", "silverbeast",
    "silverbeasts", "warrior", "warriors", "sage", "sages", "emissary", "failures",
    "winter", "lantern", "lanterns", "garden", "eyes", "eye", "phantasm", "phantasms",
    "parasite", "parasites", "spider", "crow", "orphan", "brain", "reborn", "soul",
    "possessed", "shark", "fishmen", "corpse", "pile", "blade", "spear", "rifle",
    "gatling", "gun", "tonitrus", "blacksky", "fist", "wheel",
    "ardeo", "fanatic", "fanatics", "pilgrim", "wandering", "errant", "band",
    "lineage", "confederates", "medical", "waking", "spark", "follower", "followers",
    "charred", "wheelchair", "order", "refuge", "revellers", "incense", "skeptic",
    "door", "xenophobes", "residents", "gargoyle", "gargoyles", "bloodlicker",
    "bloodlickers", "brick", "troll", "trolls", "carrion", "villager", "villagers",
    "merging", "casket", "victim", "victims", "admirer", "drifting", "bone", "ash",
    "beastclaw", "sickroom", "friend", "relic", "relics", "alpha", "defeated",
    "covenant", "covenants", "larvae", "mob", "fluorescent", "flower", "slug",
    "slugs", "princess", "pearl", "concept", "lumenwood", "ascendants", "slime",
    "apostles", "attendants", "husk", "apprentice", "quickening", "bug", "eyed",
    "compatriot", "chirurgeons", "prayer", "guiding", "light", "sprites", "snail",
    "shell", "fish", "mages", "skull", "chanters", "phantom", "maneater", "boar",
    "boss", "royal", "guards", "ritekeepers", "robin", "egg",
    "emissaries", "small", "lifeless", "thinkers", "chief", "petrified", "caretakers",
    "simple", "talking", "enlarged", "head", "subjects", "collector", "aspiring",
    "petitioners", "feral", "guardian", "beings", "being", "tiny", "chieftain",
    "preventative", "gunners", "veterans", "past", "guard", "knights", "knight",
    "serpent", "password", "laughing", "window", "xenophobic", "alleyway", "labourers",
    "bound", "frozen", "steeds", "lost", "saints", "minions", "cultists", "viper",
    "woodsmen", "shield", "wooden", "rival", "two", "remnants", "caskets", "cramped",
    "hags", "summons", "confidant", "association", "archetypes", "seven", "sentry",
    "degenerate", "headless", "clerics", "evil", "spirit", "mole", "boulder",
    "thrower", "hunting", "dogs", "dog", "scorpions", "scorpion", "puddle",
    "searching", "lumenflower", "balcony", "confession", "jailed", "underground",
    "cell", "traitor", "ashen", "crows", "rabid", "chimera", "chimeras", "hounds",
    "hound", "clusters", "vipers", "serpents", "beasthunter", "saif", "cutter",
}

# Explicit canonical speaker_id -> character_id overrides & exact bridges.
# Speakers listed with None are multi-speaker / systemic / note archives that
# must NEVER link indiscriminately onto an individual character dossier.
SPEAKER_TO_CHAR_OVERRIDES: dict[str, list[str]] = {
    "gehrman": ["gehrman"],
    "gehrman_the_first_hunter": ["gehrman"],
    "doll": ["plain_doll"],
    "the_doll": ["plain_doll"],
    "the_plain_doll": ["plain_doll"],
    "plain_doll": ["plain_doll"],
    "master_willem": ["master_willem"],
    "willem": ["master_willem"],
    "laurence": ["laurence"],
    "laurence_the_first_vicar": ["laurence"],
    "willem_and_laurence": ["master_willem", "laurence"],
    "byrgenwerth_schism_cutscene": ["master_willem", "laurence"],
    "father_gascoigne": ["father_gascoigne"],
    "gascoigne": ["father_gascoigne"],
    "eileen": ["eileen_the_crow"],
    "eileen_the_crow": ["eileen_the_crow"],
    "alfred": ["alfred"],
    "alfred_hunter_of_vilebloods": ["alfred"],
    "annalise": ["queen_annalise"],
    "queen_annalise": ["queen_annalise"],
    "annalise_queen_of_the_vilebloods": ["queen_annalise"],
    "djura": ["djura"],
    "retired_hunter_djura": ["djura"],
    "gilbert": ["gilbert"],
    "chapel_dweller": ["chapel_dweller"],
    "oedon_chapel_dweller": ["chapel_dweller"],
    "oedon_chapel_samaritan": ["chapel_dweller"],
    "arianna": ["arianna"],
    "arianna_woman_of_pleasure": ["arianna"],
    "adella": ["adella"],
    "adella_the_nun": ["adella"],
    "lonely_old_woman": ["lonely_old_woman"],
    "sedative_grandmother": ["lonely_old_woman"],
    "skeptical_man": ["skeptical_man"],
    "narrow_minded_man": ["skeptical_man"],
    "true_iosefka": ["true_iosefka"],
    "doctor_iosefka": ["true_iosefka"],
    "iosefka_true": ["true_iosefka"],
    "impostor_iosefka": ["impostor_iosefka"],
    "false_iosefka": ["impostor_iosefka"],
    "iosefka_impostor": ["impostor_iosefka"],
    "young_yharnam_girl": ["young_yharnam_girl"],
    "young_girl": ["young_yharnam_girl"],
    "gascoignes_youngest_daughter": ["young_yharnam_girl"],
    "gascoignes_daughter": ["young_yharnam_girl"],
    "older_yharnam_sister": ["older_yharnam_sister"],
    "older_sister": ["older_yharnam_sister"],
    "gascoignes_older_daughter": ["older_yharnam_sister"],
    "gascoignes_daughters": ["young_yharnam_girl", "older_yharnam_sister"],
    "patches": ["patches_the_spider"],
    "patches_the_spider": ["patches_the_spider"],
    "micolash": ["micolash"],
    "micolash_host_of_the_nightmare": ["micolash"],
    "suspicious_beggar": ["suspicious_beggar"],
    "abhorrent_beast_beggar": ["suspicious_beggar"],
    "valtr": ["valtr"],
    "valtr_master_of_the_league": ["valtr"],
    "forbidden_woods_gatekeeper": ["forbidden_woods_gatekeeper"],
    "password_gatekeeper": ["forbidden_woods_gatekeeper"],
    "blood_minister": ["blood_minister"],
    "vicar_amelia": ["vicar_amelia"],
    "amelia": ["vicar_amelia"],
    "simon": ["simon_the_harrowed"],
    "simon_the_harrowed": ["simon_the_harrowed"],
    "lady_maria": ["lady_maria"],
    "maria": ["lady_maria"],
    "lady_maria_of_the_astral_clocktower": ["lady_maria"],
    "ludwig": ["ludwig"],
    "ludwig_the_accursed": ["ludwig"],
    "ludwig_the_holy_blade": ["ludwig"],
    "saint_adeline": ["saint_adeline"],
    "adeline": ["saint_adeline"],
    "brador": ["brador"],
    "brador_church_assassin": ["brador"],
    "fishing_hamlet_priest": ["fishing_hamlet_priest"],
    "accursed_wanderer": ["fishing_hamlet_priest"],
    "hamlet_priest": ["fishing_hamlet_priest"],
    "research_hall_patients": [
        "research_hall_patients",
        "blind_puddle_patient_research_hall",
        "lumenflower_balcony_patient",
        "robin_egg_patient_of_maria",
    ],
    "yamamura": ["yamamura"],
    "old_hunter_yamamura": ["yamamura"],
    "ludwigs_corpse_pile_survivor": [
        "ludwigs_corpse_pile_survivor",
        "jailed_church_hunter_underground_cell",
    ],
    "nightmare_corpse": ["ludwigs_corpse_pile_survivor"],
    "lonely_old_dear": ["lonely_old_dear"],
    "dog_cage_grandmother": ["lonely_old_dear"],
    "yharnam_citizens": ["yharnam_townsfolk_and_huntsmen"],
    "yharnam_window_and_door_citizens": ["yharnam_townsfolk_and_huntsmen"],
    "yharnam_townsfolk": ["yharnam_townsfolk_and_huntsmen"],
    "orphan_of_kos_closing_prayer": ["orphan_of_kos", "mother_kos", "fishing_hamlet_priest"],
    "cut_dialogue": ["cut_characters_yharnam", "father_norbert_cut_cathedral_minister"],
    "cut_unused_dialogue": ["cut_characters_yharnam", "father_norbert_cut_cathedral_minister"],
    "father_norbert": ["father_norbert_cut_cathedral_minister", "cut_characters_yharnam"],
    "cut_fishing_hamlet_mourners": ["fishmen_villagers_of_hamlet", "fishing_hamlet_priest"],
    "player_prompts_dlc": ["good_hunter"],
    "good_hunter": ["good_hunter"],
}

# Speaker IDs / patterns that represent systemic menus or world lore note archives
SYSTEM_OR_NOTE_SPEAKER_PATTERNS: tuple[str, ...] = (
    "lore_note",
    "lore_notes",
    "handwritten",
    "world_note",
    "world_lore",
    "menu_prompt",
    "system_message",
    "event_text",
    "blood_msg",
)


def fold_text(text: str) -> str:
    """Case-fold, strip diacritics, normalize quotes/dashes, collapse whitespace."""
    if not text:
        return ""
    norm = unicodedata.normalize("NFKD", str(text))
    ascii_str = "".join(ch for ch in norm if not unicodedata.combining(ch))
    ascii_str = (
        ascii_str.replace("’", "'")
        .replace("‘", "'")
        .replace("“", '"')
        .replace("”", '"')
        .replace("—", " ")
        .replace("–", " ")
    )
    return re.sub(r"\s+", " ", ascii_str).strip().lower()


def slugify(text: str) -> str:
    s = fold_text(text)
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s or "entry"


def normalize_dlc(val: Any) -> str:
    s = str(val or "Base Game").strip()
    low = s.lower()
    if "both" in low or ("base" in low and ("old hunter" in low or "dlc" in low)):
        return "Both"
    if "old hunter" in low or low == "dlc":
        return "The Old Hunters"
    return "Base Game"


def strip_relational_clauses(name: str, char_id: str = "") -> str:
    """
    Strip parenthetical notes, slash secondaries, trailing prepositional clauses
    ('of X', 'to X', 'from X', 'under X', 'at X'), and other-entity possessives
    ("Gascoigne's Youngest Daughter") BEFORE single-word moniker extraction.
    """
    cleaned = re.sub(r"\([^)]*\)", " ", str(name or ""))
    # Keep first segment before ' / ' or ', ' for core primary appellation
    cleaned = cleaned.split(" / ")[0]
    cleaned = cleaned.split(",")[0]
    cleaned = cleaned.split(" — ")[0].split(" - ")[0]
    # Strip trailing relational prepositional clauses: 'of the Astral Clocktower', 'of Kos', 'of Queen Annalise'
    cleaned = re.sub(
        r"\s+\b(?:of|to|from|under|by|for|with|at|in|near|below|above)\b.*$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    # Strip leading possessive ("Gascoigne's ...", "Mergo's ...", "Djura's ...", "Ludwig's ...")
    # UNLESS the character's own id begins with that possessive root (none of the owner chars use 's in their own name).
    m_poss = re.match(r"^\s*(?:the\s+)?([A-Za-z]+)['’]s\s+(.+)$", cleaned, flags=re.IGNORECASE)
    if m_poss:
        poss_owner = m_poss.group(1).lower()
        remainder = m_poss.group(2)
        # Example: char_id="mergos_wet_nurse" starts with "mergos_", which is NOT "mergo" alone!
        # Only keep possessive if char_id == poss_owner (which never happens for possessives).
        if char_id.lower() != poss_owner:
            cleaned = remainder
    return re.sub(r"\s+", " ", cleaned).strip()


def build_character_monikers(characters: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """
    Compute zero-bleed phrase monikers and unique single-word personal monikers
    for every character dossier.
    """
    raw_single_candidates: dict[str, set[str]] = defaultdict(set)
    token_owners: dict[str, set[str]] = defaultdict(set)
    phrase_monikers: dict[str, set[str]] = defaultdict(set)

    for ch in characters:
        cid = ch["id"]
        primary_name = str(ch.get("name") or "").strip()

        # 1. Multi-word phrase monikers from primary name segments
        no_parens = re.sub(r"\([^)]*\)", " ", primary_name)
        for part in re.split(r"\s*/\s*", no_parens):
            part_clean = re.sub(r"\s+", " ", part).strip(" ,;-—")
            if part_clean and len(part_clean) >= 4:
                phrase_monikers[cid].add(part_clean)
            head = part_clean.split(",")[0].strip()
            if head and len(head) >= 4 and len(head.split()) >= 2:
                phrase_monikers[cid].add(head)
            # Also relational-stripped multi-word phrase (e.g., "Lady Maria", "Retired Hunter Djura")
            rel_stripped = strip_relational_clauses(part_clean, cid)
            if rel_stripped and len(rel_stripped.split()) >= 2:
                words_low = [w.lower().strip("'") for w in rel_stripped.split()]
                if not all(w in EXTENDED_BLOODBORNE_STOPWORDS for w in words_low):
                    phrase_monikers[cid].add(rel_stripped)

        # 2. Multi-word aliases ONLY when they do NOT contain relational 'of <Other>' or "'s" leaks
        for alias in ch.get("aliases") or []:
            al = re.sub(r"\([^)]*\)", " ", str(alias or "")).strip(" ,;-—")
            al = re.sub(r"\s+", " ", al)
            if not al or len(al.split()) < 2:
                # Exception: single-word alias that is an authentic unique proper name (e.g. "Kosm", "Flora")
                if al and re.match(r"^[A-Z][a-zA-Z]{3,}$", al):
                    tok_low = fold_text(al)
                    if tok_low not in EXTENDED_BLOODBORNE_STOPWORDS:
                        raw_single_candidates[cid].add(al)
                        token_owners[tok_low].add(cid)
                continue
            # Reject relational aliases like "Distant Relative of Queen Annalise", "Wife of Father Gascoigne",
            # "Younger Sister of ...", "Apprentice of Gehrman" so they never match the other person!
            if re.search(
                r"\b(?:relative|wife|daughter|sister|brother|son|apprentice|disciple|ally|companion|servant|steed|victim|killer|friend|mentor|host|kin)\s+(?:of|to)\b",
                al,
                flags=re.IGNORECASE,
            ):
                continue
            words_low = [fold_text(w) for w in re.findall(r"[A-Za-z']+", al)]
            if words_low and not all(w in EXTENDED_BLOODBORNE_STOPWORDS for w in words_low):
                phrase_monikers[cid].add(al)

        # 3. Single-word personal token extraction ONLY from relational-stripped primary name!
        core_primary = strip_relational_clauses(primary_name, cid)
        for tok in re.findall(r"[A-Za-z][A-Za-z'-]*", core_primary):
            tok_clean = re.sub(r"['’]s$", "", tok)
            tok_low = fold_text(tok_clean)
            if len(tok_low) < 3:
                continue
            if tok_low in EXTENDED_BLOODBORNE_STOPWORDS:
                continue
            raw_single_candidates[cid].add(tok_clean)
            token_owners[tok_low].add(cid)

    # Demote ANY single-word token claimed by 2 or more distinct characters (e.g. "Iosefka", "Madaras")!
    moniker_map: dict[str, dict[str, Any]] = {}
    for ch in characters:
        cid = ch["id"]
        unique_singles: set[str] = set()
        for tok in raw_single_candidates[cid]:
            tok_low = fold_text(tok)
            if (
                len(token_owners[tok_low]) == 1
                or cid == tok_low
                or (cid == "mother_kos" and tok_low == "kos")
            ) and tok_low not in EXTENDED_BLOODBORNE_STOPWORDS:
                unique_singles.add(tok)

        # Filter out any phrase moniker whose words are 100% generic stopwords (unless exact character name)
        valid_phrases: set[str] = set()
        exact_name_fold = fold_text(ch.get("name") or "")
        for ph in phrase_monikers[cid]:
            ph_fold = fold_text(ph)
            words = [w for w in re.findall(r"[a-z0-9]+", ph_fold)]
            if ph_fold == exact_name_fold or any(w not in REQUIRED_BLOODBORNE_STOPWORDS for w in words):
                if len(ph_fold) >= 5:
                    valid_phrases.add(ph)

        # Compile word-boundary regexes
        patterns: list[re.Pattern[str]] = []
        for ph in sorted(valid_phrases, key=len, reverse=True):
            esc = re.escape(ph)
            esc = esc.replace(r"\ ", r"\s+")
            patterns.append(re.compile(rf"(?<![A-Za-z0-9]){esc}(?![A-Za-z0-9])", re.IGNORECASE))
        for sg in sorted(unique_singles, key=len, reverse=True):
            esc = re.escape(sg)
            # Negative lookbehind for "of " when token is "Kos" on mother_kos? Wait:
            # Guard against matching "<Other>'s" or "Orphan of Kos" when linking mother_kos vs orphan_of_kos
            if fold_text(sg) == "kos" and cid == "mother_kos":
                patterns.append(
                    re.compile(r"(?<!Orphan of )(?<![A-Za-z0-9])Kos(?:m)?(?![A-Za-z0-9])", re.IGNORECASE)
                )
            elif fold_text(sg) == "mergo" and cid == "mergo":
                patterns.append(
                    re.compile(r"(?<![A-Za-z0-9])Mergo(?!['’]s\s+Wet\s+Nurse)(?![A-Za-z0-9])", re.IGNORECASE)
                )
            else:
                patterns.append(re.compile(rf"(?<![A-Za-z0-9]){esc}(?![A-Za-z0-9])", re.IGNORECASE))

        moniker_map[cid] = {
            "phrases": sorted(valid_phrases),
            "unique_singles": sorted(unique_singles),
            "patterns": patterns,
        }
    return moniker_map


def derive_duplicate_item_variant_label(item: dict[str, Any], rank_idx: int) -> str:
    """
    Create a crisp, primary-source disambiguator badge for distinct items that
    share an identical FMG name (e.g., the 4 'One Third of Umbilical Cord'
    records or the 3 'Brain Fluid' stages) without altering the verbatim name.
    """
    name_low = fold_text(item.get("name") or "")
    cap_low = fold_text(item.get("caption") or "")
    info_low = fold_text(item.get("info") or "")
    fmg_id = item.get("fmg_id")
    fmg_tag = f"FMG #{fmg_id}" if fmg_id is not None else f"Entry #{rank_idx}"

    if "umbilical cord" in name_low or "third cord" in name_low:
        if "mergo" in cap_low or "mensis" in cap_low or "stillbirth" in cap_low:
            return f"Mergo's Wet Nurse / Mensis Stillbirth ({fmg_tag})"
        if "willem" in cap_low or "provost" in cap_low:
            return f"Impostor Iosefka's Clinic / Provost Willem ({fmg_tag})"
        if "corrupted blood" in cap_low or "oedon" in cap_low or "arianna" in cap_low or "vileblood" in cap_low:
            return f"Arianna's Child / Formless Oedon ({fmg_tag})"
        if "pale moon" in cap_low or "hunter's dream" in cap_low or "laurence" in cap_low or "paleblood" in cap_low or "abandoned" in cap_low:
            return f"Abandoned Old Workshop / Pale Moon ({fmg_tag})"
        return f"Cord Variant {rank_idx} ({fmg_tag})"

    if "brain fluid" in name_low:
        if "older brother" in cap_low or "become a doctor" in cap_low or fmg_id == 4340:
            return f"Stage I • Adeline & Her Doctor Brother ({fmg_tag})"
        if "howl of the sea" in cap_low or "linked to the ocean" in cap_low or fmg_id == 4341:
            return f"Stage II • Howl of the Sea & Internal Eyes ({fmg_tag})"
        if "sweetness" in cap_low or "latent potential" in cap_low or fmg_id == 4342:
            return f"Stage III • Saint Adeline's Final Insight ({fmg_tag})"
        return f"Stage {rank_idx} ({fmg_tag})"

    if "blooming coldblood flower" in name_low:
        if "inside the old labyrinth" in cap_low or fmg_id == 7016:
            return f"Old Labyrinth Variant ({fmg_tag})"
        return f"Abandoned Surface Variant ({fmg_tag})"

    if name_low.startswith("petrified "):
        combined = f"{info_low} {cap_low}"
        if "radial" in combined:
            return f"Radial Gem Shape ({fmg_tag})"
        if "triangular" in combined or "triangle" in combined:
            return f"Triangular Gem Shape ({fmg_tag})"
        if "waning" in combined:
            return f"Waning Gem Shape ({fmg_tag})"
        if "circular" in combined:
            return f"Circular Firearm Gem Shape ({fmg_tag})"
        if "droplet" in combined:
            return f"Droplet Adaptable Gem Shape ({fmg_tag})"

    # Caryll Rune or Attire multi-tier disambiguation using info effect if present
    raw_info = str(item.get("info") or "").strip()
    sub = str(item.get("subcategory") or "").strip()
    if raw_info and ("+" in raw_info or "%" in raw_info or "tier" in sub.lower()):
        short_info = raw_info.splitlines()[0].strip()[:48]
        return f"{short_info} ({fmg_tag})"
    if sub and fold_text(sub) != fold_text(item.get("category") or ""):
        return f"{sub} ({fmg_tag})"
    # First distinctive sentence snippet
    raw_cap = str(item.get("caption") or info_low or "").strip()
    lines = [ln.strip() for ln in raw_cap.splitlines() if ln.strip()]
    if lines:
        tail = lines[-1] if len(lines) > 1 else lines[0]
        snippet = tail[:44].rstrip(" .,;:") + ("…" if len(tail) > 44 else "")
        return f"{snippet} ({fmg_tag})"
    return f"Variant {rank_idx} ({fmg_tag})"


def load_json_required(path: Path, errors: list[str]) -> Any:
    if not path.exists():
        errors.append(f"Missing required dataset: {path}")
        return None
    try:
        with path.open("r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception as exc:
        errors.append(f"Invalid JSON in {path}: {exc}")
        return None


def normalize_story(raw_story: dict[str, Any], errors: list[str]) -> dict[str, Any]:
    overview = raw_story.get("overview") or {}
    # Preserve optional epigraph_quote / epigraph_attribution if separated in Pass 2
    epigraph_quote = str(overview.get("epigraph_quote") or "")
    epigraph_attribution = str(overview.get("epigraph_attribution") or "")
    mysteries = []
    for idx, m in enumerate(raw_story.get("mysteries_resolved") or [], start=1):
        mid = str(m.get("id") or f"mystery_{idx:02d}")
        mysteries.append({
            "id": mid,
            "number": idx,
            "title": str(m.get("title") or f"Mystery {idx}"),
            "answer_short": str(m.get("answer_short") or ""),
            "evidence": str(m.get("evidence") or ""),
            "lead_citation": int(m.get("lead_citation") or 0),
            "reason": str(m.get("reason") or ""),
            "counterpoint": str(m.get("counterpoint") or ""),
            "question": str(m.get("question") or ""),
            "answer": str(m.get("answer") or m.get("body") or m.get("analysis") or ""),
            "dlc": normalize_dlc(m.get("dlc") or "Both"),
            "key_figures": list(m.get("key_figures") or m.get("related_characters") or []),
            "citations": list(m.get("citations") or []),
        })

    romans = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]
    eras = []
    total_chapters = 0
    for e_idx, era in enumerate(raw_story.get("eras") or [], start=1):
        eid = str(era.get("id") or era.get("era_id") or f"era_{e_idx}")
        roman = str(era.get("roman") or (romans[e_idx - 1] if e_idx <= len(romans) else str(e_idx)))
        raw_milestones = era.get("milestones") or era.get("key_events") or era.get("timeline_events") or []
        milestones = []
        for ms in raw_milestones:
            if isinstance(ms, dict):
                milestones.append({
                    "title": str(ms.get("title") or ms.get("event") or ms.get("name") or ""),
                    "summary": str(ms.get("summary") or ms.get("description") or ms.get("detail") or ""),
                })
            elif isinstance(ms, str):
                if " — " in ms:
                    t, s = ms.split(" — ", 1)
                    milestones.append({"title": t.strip(), "summary": s.strip()})
                else:
                    milestones.append({"title": "", "summary": ms.strip()})

        chapters = []
        for c_idx, ch in enumerate(era.get("chapters") or [], start=1):
            total_chapters += 1
            cid = str(ch.get("id") or ch.get("chapter_id") or f"era_{e_idx}_ch_{c_idx}")
            # Support body string, paragraphs array, narrative string, or sections array
            body = ch.get("body") or ch.get("narrative") or ch.get("content") or ch.get("text") or ""
            if isinstance(body, list):
                body = "\n\n".join(str(p) for p in body if p)
            if not body and isinstance(ch.get("paragraphs"), list):
                body = "\n\n".join(str(p) for p in ch["paragraphs"] if p)
            if not body and isinstance(ch.get("sections"), list):
                parts = []
                for sec in ch["sections"]:
                    if isinstance(sec, dict):
                        h = sec.get("heading") or sec.get("title") or ""
                        b = sec.get("body") or sec.get("content") or ""
                        parts.append(f"**{h}**\n\n{b}" if h else str(b))
                    else:
                        parts.append(str(sec))
                body = "\n\n".join(parts)

            chapters.append({
                "id": cid,
                "number": str(ch.get("number") or f"{roman}.{c_idx}"),
                "title": str(ch.get("title") or ch.get("name") or f"Chapter {roman}.{c_idx}"),
                "subtitle": str(ch.get("subtitle") or ""),
                "dlc": normalize_dlc(ch.get("dlc") or era.get("dlc") or "Base Game"),
                "summary": str(ch.get("summary") or ""),
                "body": str(body),
                "key_figures": list(ch.get("key_figures") or ch.get("figures") or ch.get("related_characters") or []),
                "citations": list(ch.get("citations") or ch.get("sources") or []),
            })

        eras.append({
            "id": eid,
            "index": e_idx,
            "roman": roman,
            "label": f"ERA {roman}",
            "title": str(era.get("title") or era.get("name") or f"Era {roman}"),
            "subtitle": str(era.get("subtitle") or era.get("timeframe") or ""),
            "dlc": normalize_dlc(era.get("dlc") or "Base Game"),
            "summary": str(era.get("summary") or era.get("overview") or era.get("introduction") or ""),
            "milestones": milestones,
            "chapters": chapters,
        })

    if not eras:
        errors.append("story_chronicle.json contains 0 eras")

    return {
        "meta": {
            "era_count": len(eras),
            "chapter_count": total_chapters,
            "mystery_count": len(mysteries),
        },
        "overview": {
            "title": str(overview.get("title") or "The Paleblood Codex: Complete History of Bloodborne & The Old Hunters"),
            "epigraph": str(overview.get("epigraph") or epigraph_quote or "Fear the old blood."),
            "epigraph_quote": epigraph_quote,
            "epigraph_attribution": epigraph_attribution,
            "introduction": str(overview.get("introduction") or ""),
            "dlc_scope_note": str(overview.get("dlc_scope_note") or ""),
        },
        "eras": eras,
        "mysteries_resolved": mysteries,
    }


def normalize_characters(
    raw_cosmic: dict[str, Any],
    raw_hunters: dict[str, Any],
    errors: list[str],
) -> dict[str, Any]:
    merged: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    sources = [
        ("cosmic_dlc", raw_cosmic.get("group_title") or "Great Ones, Byrgenwerth, Healing Church & The Old Hunters", raw_cosmic.get("characters") or []),
        ("hunters_yharnam", raw_hunters.get("group_title") or "Hunters of Yharnam, Covenants & Survivors", raw_hunters.get("characters") or []),
    ]

    for group_key, group_title, char_list in sources:
        for ch in char_list:
            cid = str(ch.get("id") or "").strip()
            if not cid:
                errors.append(f"Character missing id in {group_key}: {ch.get('name')}")
                continue
            if cid in seen_ids:
                errors.append(f"Duplicate character id across character files: '{cid}'")
                continue
            seen_ids.add(cid)

            bio_sections = []
            for sec in ch.get("biography") or []:
                if isinstance(sec, dict):
                    bio_sections.append({
                        "heading": str(sec.get("heading") or sec.get("title") or "Lore Analysis"),
                        "body": str(sec.get("body") or sec.get("content") or ""),
                    })
                elif isinstance(sec, str):
                    bio_sections.append({"heading": "Biography", "body": sec})

            quotes = []
            for q in ch.get("iconic_quotes") or []:
                if isinstance(q, dict):
                    quotes.append({
                        "speaker": str(q.get("speaker") or ch.get("name") or ""),
                        "quote": str(q.get("quote") or q.get("line") or q.get("text") or ""),
                        "context": str(q.get("context") or ""),
                    })
                elif isinstance(q, str):
                    quotes.append({"speaker": str(ch.get("name") or ""), "quote": q, "context": ""})

            merged.append({
                "id": cid,
                "name": str(ch.get("name") or cid),
                "aliases": [str(a) for a in (ch.get("aliases") or []) if a],
                "category": str(ch.get("category") or group_title),
                "group_key": group_key,
                "group_title": group_title,
                "dlc": normalize_dlc(ch.get("dlc") or "Base Game"),
                "affiliations": [str(a) for a in (ch.get("affiliations") or []) if a],
                "locations": [str(loc) for loc in (ch.get("locations") or []) if loc],
                "lineage": str(ch.get("lineage") or ""),
                "summary": str(ch.get("summary") or ""),
                "biography": bio_sections,
                "quest_or_encounter": str(ch.get("quest_or_encounter") or ""),
                "associated_items": [str(it) for it in (ch.get("associated_items") or []) if it],
                "iconic_quotes": quotes,
            })

    dlc_counts = Counter(c["dlc"] for c in merged)
    cat_counts = Counter(c["category"] for c in merged)
    return {
        "meta": {
            "total_characters": len(merged),
            "base_count": dlc_counts.get("Base Game", 0),
            "dlc_count": dlc_counts.get("The Old Hunters", 0),
            "both_count": dlc_counts.get("Both", 0),
            "categories": dict(cat_counts),
        },
        "characters": merged,
    }


def normalize_endings(raw_endings: dict[str, Any], errors: list[str]) -> dict[str, Any]:
    endings_list = raw_endings.get("endings") if isinstance(raw_endings, dict) else raw_endings
    normalized = []
    for idx, end in enumerate(endings_list or [], start=1):
        eid = str(end.get("id") or slugify(end.get("name") or f"ending_{idx}"))
        transcript = []
        for tr in end.get("verbatim_transcript") or []:
            if isinstance(tr, dict):
                transcript.append({
                    "speaker": str(tr.get("speaker") or ""),
                    "line": str(tr.get("line") or tr.get("text") or tr.get("quote") or ""),
                    "context": str(tr.get("context") or ""),
                })
            elif isinstance(tr, str):
                transcript.append({"speaker": "", "line": tr, "context": ""})

        normalized.append({
            "id": eid,
            "number": idx,
            "name": str(end.get("name") or end.get("title") or f"Ending {idx}"),
            "type": str(end.get("type") or "Canonical Ending"),
            "dlc": normalize_dlc(end.get("dlc") or "Base Game"),
            "patron_or_architect": str(end.get("patron_or_architect") or ""),
            "mending_item": str(
                end.get("mending_item")
                or end.get("sacred_catalyst")
                or end.get("catalyst")
                or end.get("umbilical_requirement")
                or "None"
            ),
            "summary": str(end.get("summary") or ""),
            "unlock_steps": [str(s) for s in (end.get("unlock_steps") or []) if s],
            "point_of_no_return": str(end.get("point_of_no_return") or ""),
            "verbatim_transcript": transcript,
            "translation_and_lore_analysis": str(end.get("translation_and_lore_analysis") or ""),
            "citations": list(end.get("citations") or []),
        })

    if not normalized:
        errors.append("endings.json contains 0 endings")
    return {
        "meta": {"total_endings": len(normalized)},
        "endings": normalized,
    }


def normalize_world(
    raw_cosmo: dict[str, Any],
    raw_npcs_places: dict[str, Any] | None,
    char_by_id: dict[str, dict[str, Any]],
    errors: list[str],
) -> dict[str, Any]:
    raw_gods = (
        raw_cosmo.get("outer_gods_and_divine_forces")
        or raw_cosmo.get("great_ones_and_divine_forces")
        or raw_cosmo.get("great_ones")
        or []
    )
    gods = []
    god_by_id: dict[str, dict[str, Any]] = {}
    for g in raw_gods:
        gid = str(g.get("id") or slugify(g.get("name") or "great_one"))
        champions = g.get("champions_and_vassals") or g.get("surrogates_and_vassals") or []
        if isinstance(champions, str):
            champions = [s.strip() for s in champions.split(",") if s.strip()]
        relics = g.get("sacred_relics") or []
        if isinstance(relics, str):
            relics = [s.strip() for s in relics.split(",") if s.strip()]
        entry = {
            "id": gid,
            "name": str(g.get("name") or gid),
            "dlc": normalize_dlc(g.get("dlc") or (char_by_id[gid]["dlc"] if gid in char_by_id else "Both")),
            "domain": str(g.get("domain") or ""),
            "champions_and_vassals": list(champions),
            "sacred_relics": list(relics),
            "deep_lore": str(g.get("deep_lore") or g.get("lore") or g.get("summary") or ""),
            "citations": list(g.get("citations") or []),
        }
        gods.append(entry)
        god_by_id[gid] = entry

    factions = []
    for f in raw_cosmo.get("factions_and_orders") or []:
        fid = str(f.get("id") or slugify(f.get("name") or "faction"))
        leaders = f.get("leaders") or []
        if isinstance(leaders, str):
            leaders = [s.strip() for s in leaders.split(",") if s.strip()]
        factions.append({
            "id": fid,
            "name": str(f.get("name") or fid),
            "dlc": normalize_dlc(f.get("dlc") or "Base Game"),
            "era": str(f.get("era") or ""),
            "leaders": list(leaders),
            "headquarters": str(f.get("headquarters") or ""),
            "ideology": str(f.get("ideology") or ""),
            "history": str(f.get("history") or f.get("deep_lore") or ""),
            "citations": list(f.get("citations") or []),
        })

    regions = []
    total_subregions = 0
    for r in raw_cosmo.get("regions") or []:
        rid = str(r.get("id") or slugify(r.get("name") or "region"))
        subs = []
        for sr in r.get("subregions") or []:
            if isinstance(sr, dict):
                subs.append({
                    "name": str(sr.get("name") or ""),
                    "lore": str(sr.get("lore") or sr.get("description") or ""),
                })
            elif isinstance(sr, str):
                subs.append({"name": sr, "lore": ""})
        total_subregions += len(subs)
        bosses = r.get("key_bosses_and_npcs") or []
        if isinstance(bosses, str):
            bosses = [s.strip() for s in bosses.split(",") if s.strip()]
        regions.append({
            "id": rid,
            "name": str(r.get("name") or rid),
            "dlc": normalize_dlc(r.get("dlc") or "Base Game"),
            "overview": str(r.get("overview") or ""),
            "subregions": subs,
            "key_bosses_and_npcs": list(bosses),
            "citations": list(r.get("citations") or []),
        })

    raw_graph = raw_cosmo.get("lineage_graph") or {}
    nodes = []
    node_ids: set[str] = set()
    for n in raw_graph.get("nodes") or []:
        nid = str(n.get("id") or "").strip()
        if not nid:
            errors.append(f"Lineage node missing id: {n}")
            continue
        if nid in node_ids:
            errors.append(f"Duplicate lineage node id: {nid}")
            continue
        node_ids.add(nid)
        in_char = nid in char_by_id
        in_god = nid in god_by_id
        if not in_char and not in_god:
            errors.append(
                f"Lineage node '{nid}' ({n.get('name')}) does not match any character.id or outer_gods_and_divine_forces.id"
            )
        resolved_type = "character" if in_char else ("great_one" if in_god else "unlinked")
        dlc = (
            char_by_id[nid]["dlc"]
            if in_char
            else (god_by_id[nid]["dlc"] if in_god else "Base Game")
        )
        nodes.append({
            "id": nid,
            "name": str(n.get("name") or (char_by_id[nid]["name"] if in_char else nid)),
            "group": str(n.get("group") or "Yharnam & Byrgenwerth"),
            "title": str(n.get("title") or ""),
            "tier": n.get("tier"),
            "resolved_type": resolved_type,
            "has_character": in_char,
            "has_great_one": in_god,
            "dlc": dlc,
        })

    edges = []
    for e in raw_graph.get("edges") or []:
        src = str(e.get("from") or e.get("source") or "").strip()
        dst = str(e.get("to") or e.get("target") or "").strip()
        rel = str(e.get("relation") or e.get("label") or "").strip()
        if src not in node_ids or dst not in node_ids:
            errors.append(f"Dangling lineage edge: {src} -> {dst} ({rel})")
            continue
        edges.append({
            "from": src,
            "to": dst,
            "relation": rel,
            "type": str(e.get("type") or ""),
            "evidence": str(e.get("evidence") or e.get("type") or ""),
        })

    # Normalize npcs_places.json
    npcs_out = []
    places_out = []
    lamp_subregions_out = []
    if isinstance(raw_npcs_places, dict):
        raw_npcs = (
            raw_npcs_places.get("npcs")
            or raw_npcs_places.get("npc_names")
            or raw_npcs_places.get("NpcName")
            or []
        )
        if isinstance(raw_npcs, dict):
            raw_npcs = [{"fmg_id": k, "name": v} for k, v in raw_npcs.items()]
        for idx, entry in enumerate(raw_npcs):
            if isinstance(entry, dict):
                nm = str(entry.get("name") or entry.get("text") or "").strip()
                if nm:
                    npcs_out.append({
                        "fmg_id": entry.get("fmg_id", entry.get("id", idx)),
                        "name": nm,
                        "jpn_name": str(entry.get("jpn_name") or ""),
                        "category": str(entry.get("category") or ""),
                        "dlc": normalize_dlc(entry.get("dlc") or "Base Game"),
                    })
            elif isinstance(entry, str) and entry.strip():
                npcs_out.append({"fmg_id": idx, "name": entry.strip(), "jpn_name": "", "category": "", "dlc": "Base Game"})

        raw_places = (
            raw_npcs_places.get("places")
            or raw_npcs_places.get("place_names")
            or raw_npcs_places.get("PlaceName")
            or []
        )
        if isinstance(raw_places, dict):
            raw_places = [{"fmg_id": k, "name": v} for k, v in raw_places.items()]
        for idx, entry in enumerate(raw_places):
            if isinstance(entry, dict):
                nm = str(entry.get("name") or entry.get("text") or "").strip()
                if nm:
                    places_out.append({
                        "fmg_id": entry.get("fmg_id", entry.get("id", idx)),
                        "name": nm,
                        "jpn_name": str(entry.get("jpn_name") or ""),
                        "category": str(entry.get("category") or ""),
                        "dlc": normalize_dlc(entry.get("dlc") or "Base Game"),
                    })
            elif isinstance(entry, str) and entry.strip():
                places_out.append({"fmg_id": idx, "name": entry.strip(), "jpn_name": "", "category": "", "dlc": "Base Game"})

        for idx, entry in enumerate(raw_npcs_places.get("lamp_subregions") or []):
            if isinstance(entry, dict):
                nm = str(entry.get("name") or "").strip()
                if nm:
                    lamp_subregions_out.append({
                        "fmg_id": entry.get("fmg_id", idx),
                        "name": nm,
                        "jpn_name": str(entry.get("jpn_name") or ""),
                        "dlc": normalize_dlc(entry.get("dlc") or "Base Game"),
                    })

    return {
        "meta": {
            "great_ones_count": len(gods),
            "factions_count": len(factions),
            "regions_count": len(regions),
            "subregions_count": total_subregions,
            "lineage_nodes_count": len(nodes),
            "lineage_edges_count": len(edges),
            "npc_names_count": len(npcs_out),
            "place_names_count": len(places_out),
            "lamp_subregions_count": len(lamp_subregions_out),
        },
        "outer_gods_and_divine_forces": gods,
        "factions_and_orders": factions,
        "regions": regions,
        "lineage_graph": {
            "nodes": nodes,
            "edges": edges,
        },
        "npcs": npcs_out,
        "places": places_out,
        "lamp_subregions": lamp_subregions_out,
    }


def normalize_items(raw_items: dict[str, Any], errors: list[str]) -> dict[str, Any]:
    raw_list = raw_items.get("items") or []
    name_counts = Counter(fold_text(it.get("name") or "") for it in raw_list)
    seen_ids: set[str] = set()
    rank_by_name: dict[str, int] = defaultdict(int)

    items_out = []
    for idx, it in enumerate(raw_list, start=1):
        base_id = str(it.get("id") or f"item_{it.get('fmg_id', idx)}").strip()
        iid = base_id
        if iid in seen_ids:
            iid = f"{base_id}_{it.get('fmg_id', idx)}_{idx}"
        seen_ids.add(iid)

        nm = str(it.get("name") or "").strip()
        nm_fold = fold_text(nm)
        rank_by_name[nm_fold] += 1

        variant_label = ""
        if name_counts[nm_fold] > 1:
            variant_label = str(it.get("variant_label") or derive_duplicate_item_variant_label(it, rank_by_name[nm_fold]))

        items_out.append({
            "id": iid,
            "fmg_id": it.get("fmg_id"),
            "name": nm,
            "variant_label": variant_label,
            "category": str(it.get("category") or "Miscellaneous"),
            "subcategory": str(it.get("subcategory") or ""),
            "source_table": str(it.get("source_table") or ""),
            "dlc": normalize_dlc(it.get("dlc") or "Base Game"),
            "info": str(it.get("info") or ""),
            "caption": str(it.get("caption") or ""),
            "related_entities": [str(e) for e in (it.get("related_entities") or []) if e],
        })

    loading_out = []
    for idx, ls in enumerate(raw_items.get("loading_screens") or [], start=1):
        if isinstance(ls, dict):
            lid = str(ls.get("id") or f"menu_lore_{ls.get('fmg_id', idx)}")
            loading_out.append({
                "id": lid,
                "fmg_id": ls.get("fmg_id", idx),
                "name": str(ls.get("title") or ls.get("name") or f"Archive Entry #{idx}"),
                "jpn_name": str(ls.get("jpn_name") or ""),
                "category": str(ls.get("category") or "Hunter Creation Origin & Menu Lore"),
                "info": str(ls.get("info") or ""),
                "caption": str(ls.get("text") or ls.get("caption") or ""),
                "dlc": normalize_dlc(ls.get("dlc") or "Base Game"),
            })

    dlc_counts = Counter(it["dlc"] for it in items_out)
    cat_counts = Counter(it["category"] for it in items_out)
    if not items_out:
        errors.append("items_master.json contains 0 items")

    return {
        "meta": {
            "total_items": len(items_out),
            "loading_screens_count": len(loading_out),
            "total_records": len(items_out) + len(loading_out),
            "base_count": dlc_counts.get("Base Game", 0),
            "dlc_count": dlc_counts.get("The Old Hunters", 0),
            "categories": dict(cat_counts),
            "sources": list((raw_items.get("meta") or {}).get("sources") or []),
        },
        "items": items_out,
        "loading_screens": loading_out,
    }


def normalize_dialogue(raw_dialogue: dict[str, Any], errors: list[str]) -> dict[str, Any]:
    speakers_out = []
    seen_sp: set[str] = set()
    total_lines = 0
    base_lines = 0
    dlc_lines = 0
    lore_note_lines = 0

    for idx, sp in enumerate(raw_dialogue.get("speakers") or [], start=1):
        sp_id = str(sp.get("speaker_id") or sp.get("id") or slugify(sp.get("name") or f"speaker_{idx}"))
        if sp_id in seen_sp:
            sp_id = f"{sp_id}_{idx}"
        seen_sp.add(sp_id)

        sp_name = str(sp.get("name") or sp_id)
        sp_dlc = normalize_dlc(sp.get("dlc") or "Base Game")
        sp_id_low = sp_id.lower()
        sp_name_low = sp_name.lower()
        is_lore_notes = any(
            kw in sp_id_low or kw in sp_name_low
            for kw in ("lore note", "lore_note", "handwritten", "world note", "world_note", "inscriptions")
        )

        sections_out = []
        sp_line_count = 0
        for s_idx, sec in enumerate(sp.get("sections") or [], start=1):
            sec_id = str(sec.get("section_id") or sec.get("id") or f"{sp_id}_{s_idx:02d}")
            lines_out = []
            for ln in sec.get("lines") or []:
                if isinstance(ln, dict):
                    txt = str(ln.get("text") or ln.get("line") or "").strip()
                    if not txt:
                        continue
                    lines_out.append({
                        "fmg_id": ln.get("fmg_id", ln.get("id")),
                        "text": txt,
                        "notes": str(ln.get("notes") or ln.get("location") or ""),
                    })
                elif isinstance(ln, str) and ln.strip():
                    lines_out.append({"fmg_id": None, "text": ln.strip(), "notes": ""})
            if lines_out:
                sp_line_count += len(lines_out)
                sections_out.append({
                    "section_id": sec_id,
                    "context": str(sec.get("context") or sec.get("title") or f"Encounter {s_idx}"),
                    "lines": lines_out,
                })

        total_lines += sp_line_count
        if sp_dlc == "The Old Hunters":
            dlc_lines += sp_line_count
        else:
            base_lines += sp_line_count
        if is_lore_notes:
            lore_note_lines += sp_line_count

        speakers_out.append({
            "speaker_id": sp_id,
            "name": sp_name,
            "title": str(sp.get("title") or ""),
            "dlc": sp_dlc,
            "region": str(sp.get("region") or ""),
            "is_lore_notes": is_lore_notes,
            "line_count": sp_line_count,
            "sections": sections_out,
        })

    if not speakers_out:
        errors.append("dialogue_master.json contains 0 speakers")

    return {
        "meta": {
            "total_lines": total_lines,
            "base_lines": base_lines,
            "dlc_lines": dlc_lines,
            "lore_note_lines": lore_note_lines,
            "total_speakers": len(speakers_out),
            "sources": list((raw_dialogue.get("meta") or {}).get("sources") or []),
        },
        "speakers": speakers_out,
    }


def build_xref(
    characters: list[dict[str, Any]],
    items: list[dict[str, Any]],
    speakers: list[dict[str, Any]],
    story: dict[str, Any],
    endings: list[dict[str, Any]],
    errors: list[str],
    strict_items: bool = True,
) -> dict[str, Any]:
    """
    Build zero-bleed bidirectional cross-references connecting Characters <-> Items,
    Characters <-> Speakers, and Characters <-> Story Chapters / Mysteries / Endings.
    """
    char_by_id = {c["id"]: c for c in characters}
    monikers = build_character_monikers(characters)

    # Index items by folded name -> list[item] (preserves all 4 Umbilical Cords & 3 Brain Fluids!)
    items_by_name_fold: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for it in items:
        items_by_name_fold[fold_text(it["name"])].append(it)

    char_to_items: dict[str, list[str]] = {c["id"]: [] for c in characters}
    item_to_chars: dict[str, list[str]] = {it["id"]: [] for it in items}

    def add_item_link(cid: str, iid: str) -> None:
        if iid not in char_to_items[cid]:
            char_to_items[cid].append(iid)
        if cid not in item_to_chars[iid]:
            item_to_chars[iid].append(cid)

    # 1. Explicit associated_items on characters (with smart multi-variant disambiguation)
    for ch in characters:
        cid = ch["id"]
        ch_patterns = monikers[cid]["patterns"]
        for assoc_name in ch.get("associated_items") or []:
            afold = fold_text(assoc_name)
            candidates = items_by_name_fold.get(afold)
            if not candidates:
                # Fallback: strip trailing parenthetical note in associated_items if author wrote one
                stripped = fold_text(re.sub(r"\([^)]*\)", "", assoc_name))
                candidates = items_by_name_fold.get(stripped)
            if not candidates:
                if strict_items:
                    errors.append(
                        f"Character '{cid}' lists associated_item '{assoc_name}' not found in items_master.json"
                    )
                continue

            if len(candidates) == 1:
                add_item_link(cid, candidates[0]["id"])
            else:
                # Multiple items share this name (e.g., 4 One Third of Umbilical Cords, 3 Brain Fluids)!
                # Prefer exact variant(s) whose caption or related_entities explicitly mention this character.
                specific_hits = []
                for cand in candidates:
                    rel_folds = {fold_text(r) for r in (cand.get("related_entities") or [])}
                    if cid in rel_folds or fold_text(ch["name"]) in rel_folds:
                        specific_hits.append(cand["id"])
                        continue
                    hay = f"{cand.get('caption', '')}\n{cand.get('variant_label', '')}"
                    if any(p.search(hay) for p in ch_patterns):
                        specific_hits.append(cand["id"])
                if specific_hits:
                    for iid in specific_hits:
                        add_item_link(cid, iid)
                else:
                    # Protagonist / Moon Presence / general cosmic entity associated with all variants
                    for cand in candidates:
                        add_item_link(cid, cand["id"])

    # 2. Item related_entities + strict unique moniker word-boundary match in item name & caption
    char_by_name_fold: dict[str, str] = {}
    for ch in characters:
        char_by_name_fold[fold_text(ch["name"])] = ch["id"]
        stripped_nm = fold_text(strip_relational_clauses(ch["name"], ch["id"]))
        if stripped_nm and not all(w in EXTENDED_BLOODBORNE_STOPWORDS for w in stripped_nm.split()):
            # Only bind if unique
            if stripped_nm not in char_by_name_fold:
                char_by_name_fold[stripped_nm] = ch["id"]

    for it in items:
        iid = it["id"]
        # Explicit related_entities
        for ent in it.get("related_entities") or []:
            efold = fold_text(ent)
            if efold in char_by_id:
                add_item_link(efold, iid)
            elif efold in char_by_name_fold:
                add_item_link(char_by_name_fold[efold], iid)

        # Strict moniker match against item name + caption
        haystack = f"{it['name']}\n{it.get('caption', '')}"
        for ch in characters:
            cid = ch["id"]
            if iid in char_to_items[cid]:
                continue
            for pat in monikers[cid]["patterns"]:
                if pat.search(haystack):
                    add_item_link(cid, iid)
                    break

    # 3. Surgical Character <-> Dialogue Speaker linking (ZERO Bleed!)
    char_to_speakers: dict[str, list[str]] = {c["id"]: [] for c in characters}
    speaker_to_chars: dict[str, list[str]] = {sp["speaker_id"]: [] for sp in speakers}

    def add_speaker_link(cid: str, sp_id: str) -> None:
        if cid not in char_by_id:
            return
        if sp_id not in char_to_speakers[cid]:
            char_to_speakers[cid].append(sp_id)
        if cid not in speaker_to_chars[sp_id]:
            speaker_to_chars[sp_id].append(cid)

    # Precompute stripped core names for characters
    char_core_names: dict[str, list[str]] = {}
    for ch in characters:
        cid = ch["id"]
        cores = {fold_text(ch["name"])}
        c_strip = fold_text(strip_relational_clauses(ch["name"], cid))
        if c_strip and not all(w in EXTENDED_BLOODBORNE_STOPWORDS for w in c_strip.split()):
            cores.add(c_strip)
        for ph in monikers[cid]["phrases"]:
            p_fold = fold_text(ph)
            if p_fold and not all(w in EXTENDED_BLOODBORNE_STOPWORDS for w in p_fold.split()):
                cores.add(p_fold)
        char_core_names[cid] = sorted(cores)

    for sp in speakers:
        sp_id = sp["speaker_id"]
        sp_id_low = sp_id.lower()
        if sp.get("is_lore_notes") or any(pat in sp_id_low for pat in SYSTEM_OR_NOTE_SPEAKER_PATTERNS):
            continue

        # A. Explicit override table
        if sp_id_low in SPEAKER_TO_CHAR_OVERRIDES:
            for target_cid in SPEAKER_TO_CHAR_OVERRIDES[sp_id_low]:
                add_speaker_link(target_cid, sp_id)
            if speaker_to_chars[sp_id]:
                continue

        # B. Exact ID match
        if sp_id in char_by_id:
            add_speaker_link(sp_id, sp_id)
            continue

        # C. Strict speaker.name (never speaker.title or lines!) equivalence
        sp_name_fold = fold_text(sp["name"])
        sp_core_fold = fold_text(strip_relational_clauses(sp["name"], sp_id))

        # Guard True Iosefka vs Impostor Iosefka explicitly
        if "iosefka" in sp_name_fold or "iosefka" in sp_id_low:
            if "impostor" in sp_name_fold or "impostor" in sp_id_low or "false" in sp_name_fold or "clinic_blood_moon" in sp_id_low:
                add_speaker_link("impostor_iosefka", sp_id)
            elif "true" in sp_name_fold or "true" in sp_id_low or "clinic_door" in sp_id_low:
                add_speaker_link("true_iosefka", sp_id)
            else:
                add_speaker_link("true_iosefka", sp_id)
            continue

        matched_cids: list[str] = []
        for ch in characters:
            cid = ch["id"]
            if sp_name_fold in char_core_names[cid] or (
                sp_core_fold and len(sp_core_fold) >= 4 and sp_core_fold in char_core_names[cid]
            ):
                matched_cids.append(cid)
            else:
                # Check unique single-word personal moniker ONLY against sp_core_fold (speaker's own stripped name!)
                for sg in monikers[cid]["unique_singles"]:
                    if re.search(rf"(?<![A-Za-z0-9]){re.escape(sg)}(?![A-Za-z0-9])", sp_core_fold, re.IGNORECASE):
                        matched_cids.append(cid)
                        break

        for cid in matched_cids:
            add_speaker_link(cid, sp_id)

    # 4. Character <-> Story Chapters, Mysteries & Endings
    char_to_story: dict[str, list[dict[str, str]]] = {c["id"]: [] for c in characters}
    char_to_mysteries: dict[str, list[str]] = {c["id"]: [] for c in characters}
    char_to_endings: dict[str, list[str]] = {c["id"]: [] for c in characters}

    def match_chars_in_text_and_figures(figures: list[str], prose: str) -> list[str]:
        hits: list[str] = []
        fig_folds = [fold_text(f) for f in figures]
        for ch in characters:
            cid = ch["id"]
            ch_nm_fold = fold_text(ch["name"])
            if cid in fig_folds or ch_nm_fold in fig_folds:
                hits.append(cid)
                continue
            if any(
                any(pat.search(fig) for pat in monikers[cid]["patterns"])
                for fig in figures
            ):
                hits.append(cid)
                continue
            if any(pat.search(prose) for pat in monikers[cid]["patterns"]):
                hits.append(cid)
        return hits

    for era in story.get("eras") or []:
        for ch_doc in era.get("chapters") or []:
            prose = f"{ch_doc.get('title', '')}\n{ch_doc.get('summary', '')}\n{ch_doc.get('body', '')}"
            for cid in match_chars_in_text_and_figures(ch_doc.get("key_figures") or [], prose):
                char_to_story[cid].append({
                    "era_id": era["id"],
                    "era_label": era["label"],
                    "chapter_id": ch_doc["id"],
                    "chapter_number": ch_doc["number"],
                    "chapter_title": ch_doc["title"],
                })

    for myst in story.get("mysteries_resolved") or []:
        prose = f"{myst.get('title', '')}\n{myst.get('question', '')}\n{myst.get('answer', '')}"
        for cid in match_chars_in_text_and_figures(myst.get("key_figures") or [], prose):
            if myst["id"] not in char_to_mysteries[cid]:
                char_to_mysteries[cid].append(myst["id"])

    for end in endings:
        transcript_txt = "\n".join(f"{t.get('speaker', '')}: {t.get('line', '')}" for t in end.get("verbatim_transcript") or [])
        prose = f"{end.get('name', '')}\n{end.get('patron_or_architect', '')}\n{end.get('summary', '')}\n{transcript_txt}\n{end.get('translation_and_lore_analysis', '')}"
        for cid in match_chars_in_text_and_figures([], prose):
            if end["id"] not in char_to_endings[cid]:
                char_to_endings[cid].append(end["id"])

    item_linked_chars = sum(1 for v in char_to_items.values() if v)
    speaker_linked_chars = sum(1 for v in char_to_speakers.values() if v)

    return {
        "meta": {
            "total_characters": len(characters),
            "item_linked_characters": item_linked_chars,
            "speaker_linked_characters": speaker_linked_chars,
        },
        "char_to_items": char_to_items,
        "item_to_chars": item_to_chars,
        "char_to_speakers": char_to_speakers,
        "speaker_to_chars": speaker_to_chars,
        "char_to_story": char_to_story,
        "char_to_mysteries": char_to_mysteries,
        "char_to_endings": char_to_endings,
    }


def write_js_bundle(out_path: Path, global_var: str, payload: Any) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    json_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    content = (
        f"/* Auto-generated by scripts/build_site.py — 100% Offline Static Bundle */\n"
        f"window.{global_var} = {json_str};\n"
    )
    out_path.write_text(content, encoding="utf-8")
    return out_path.stat().st_size


def compile_site(data_dir: Path, out_dir: Path, strict: bool = False, dry_run: bool = False) -> int:
    errors: list[str] = []

    p_story = data_dir / "lore" / "story_chronicle.json"
    p_endings = data_dir / "lore" / "endings.json"
    p_cosmo = data_dir / "lore" / "cosmology_factions.json"
    p_cosmic = data_dir / "lore" / "characters_cosmic_dlc.json"
    p_hunters = data_dir / "lore" / "characters_hunters_yharnam.json"
    p_items = data_dir / "items" / "items_master.json"
    p_dialogue = data_dir / "dialogue" / "dialogue_master.json"
    p_npcs_places = data_dir / "dialogue" / "npcs_places.json"

    raw_story = load_json_required(p_story, errors)
    raw_endings = load_json_required(p_endings, errors)
    raw_cosmo = load_json_required(p_cosmo, errors)
    raw_cosmic = load_json_required(p_cosmic, errors)
    raw_hunters = load_json_required(p_hunters, errors)
    raw_items = load_json_required(p_items, errors)
    raw_dialogue = load_json_required(p_dialogue, errors)
    raw_npcs_places = load_json_required(p_npcs_places, errors) if p_npcs_places.exists() else {"npcs": [], "places": []}

    if any(x is None for x in (raw_story, raw_endings, raw_cosmo, raw_cosmic, raw_hunters, raw_items, raw_dialogue)):
        for err in errors:
            print(f"[ERROR] {err}", file=sys.stderr)
        return 1

    story_bundle = normalize_story(raw_story, errors)
    chars_bundle = normalize_characters(raw_cosmic, raw_hunters, errors)
    endings_bundle = normalize_endings(raw_endings, errors)
    char_by_id = {c["id"]: c for c in chars_bundle["characters"]}
    world_bundle = normalize_world(raw_cosmo, raw_npcs_places, char_by_id, errors)
    items_bundle = normalize_items(raw_items, errors)
    dialogue_bundle = normalize_dialogue(raw_dialogue, errors)

    prepare_evidence(story_bundle, world_bundle, endings_bundle, items_bundle,
                     dialogue_bundle, chars_bundle, errors)
    xref_bundle = build_xref(
        characters=chars_bundle["characters"],
        items=items_bundle["items"],
        speakers=dialogue_bundle["speakers"],
        story=story_bundle,
        endings=endings_bundle["endings"],
        errors=errors,
        strict_items=strict,
    )

    repo_root = data_dir.parent
    media_dir = data_dir / "media"
    media_valid_ids = {
        "places": {r["id"] for r in world_bundle["regions"]},
        "characters": {c["id"] for c in chars_bundle["characters"]},
        "items": {i["id"] for i in items_bundle["items"]} | {l["id"] for l in items_bundle.get("loading_screens", [])},
    }
    media_bundle = {
        "places": {},
        "characters": {},
        "items": {},
        "meta": {"places": 0, "characters": 0, "items": 0, "total_images": 0},
    }
    for section, valid_set in media_valid_ids.items():
        manifest_paths = sorted(media_dir.glob(f"{section}*.json")) if media_dir.exists() else []
        compiled_section = {}
        for manifest_path in manifest_paths:
            raw_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            entries = raw_manifest.get("entries", {})
            if not isinstance(entries, dict):
                errors.append(f"media/{manifest_path.name}: 'entries' must be an object")
                continue
            for entity_id, rec in entries.items():
                if entity_id not in valid_set:
                    errors.append(f"media/{manifest_path.name}: unknown entity id '{entity_id}'")
                    continue
                raw_imgs = rec.get("images", []) if isinstance(rec, dict) else rec
                if not isinstance(raw_imgs, list) or not raw_imgs:
                    continue
                norm_imgs = []
                for idx_img, img in enumerate(raw_imgs):
                    rel_file = str(img.get("file", "")).replace("\\", "/").strip()
                    alt = str(img.get("alt", "")).strip()
                    source_url = str(img.get("source_url", "")).strip()
                    if not rel_file:
                        errors.append(f"media/{manifest_path.name}:{entity_id}[{idx_img}]: missing 'file'")
                        continue
                    disk_path = repo_root / rel_file
                    if not disk_path.exists() or disk_path.stat().st_size == 0:
                        errors.append(f"media/{manifest_path.name}:{entity_id}[{idx_img}]: missing/empty file '{rel_file}'")
                        continue
                    if not alt:
                        errors.append(f"media/{manifest_path.name}:{entity_id}[{idx_img}]: missing 'alt'")
                    if not source_url:
                        errors.append(f"media/{manifest_path.name}:{entity_id}[{idx_img}]: missing 'source_url'")
                    entry_obj = {
                        "file": rel_file,
                        "alt": alt,
                        "caption": str(img.get("caption", "")).strip(),
                        "game": str(img.get("game", "Bloodborne")).strip(),
                        "source_name": str(img.get("source_name", "")).strip(),
                        "source_url": source_url,
                        "kind": str(img.get("kind", "screenshot")).strip(),
                    }
                    if img.get("label"):
                        entry_obj["label"] = str(img["label"]).strip()
                    if img.get("position"):
                        entry_obj["position"] = str(img["position"]).strip()
                    if img.get("width") and img.get("height"):
                        entry_obj["width"] = int(img["width"])
                        entry_obj["height"] = int(img["height"])
                    norm_imgs.append(entry_obj)
                if norm_imgs:
                    if entity_id in compiled_section:
                        errors.append(f"media/{manifest_path.name}: duplicate entity id '{entity_id}'")
                        continue
                    compiled_section[entity_id] = norm_imgs
                    media_bundle["meta"]["total_images"] += len(norm_imgs)
        media_bundle[section] = compiled_section
        media_bundle["meta"][section] = len(compiled_section)

    if strict and errors:
        print(f"[STRICT FAIL] {len(errors)} validation error(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    elif errors:
        for err in errors:
            print(f"[WARN] {err}", file=sys.stderr)

    if dry_run:
        print(
            f"[DRY-RUN OK] {chars_bundle['meta']['total_characters']} Characters | "
            f"{items_bundle['meta']['total_items']} Items | "
            f"{len(world_bundle['regions'])} Regions | "
            f"Media: {media_bundle['meta']}"
        )
        return 0

    bundles = [
        ("bb_media.js", "BB_MEDIA", media_bundle),
        ("bb_story.js", "BB_STORY", story_bundle),
        ("bb_characters.js", "BB_CHARACTERS", chars_bundle),
        ("bb_endings.js", "BB_ENDINGS", endings_bundle),
        ("bb_world.js", "BB_WORLD", world_bundle),
        ("bb_items.js", "BB_ITEMS", items_bundle),
        ("bb_dialogue.js", "BB_DIALOGUE", dialogue_bundle),
        ("bb_xref.js", "BB_XREF", xref_bundle),
    ]

    total_bytes = 0
    print("Compiled The Paleblood Codex offline bundles:")
    for fname, gvar, payload in bundles:
        sz = write_js_bundle(out_dir / fname, gvar, payload)
        total_bytes += sz
        print(f"  - {fname:<18} ({sz / 1024:7.1f} KB) -> window.{gvar}")

    print(
        f"Summary: {story_bundle['meta']['era_count']} Eras / {story_bundle['meta']['chapter_count']} Chapters / "
        f"{story_bundle['meta']['mystery_count']} Mysteries | "
        f"{chars_bundle['meta']['total_characters']} Characters | "
        f"{endings_bundle['meta']['total_endings']} Endings | "
        f"{items_bundle['meta']['total_items']} Items (+{items_bundle['meta']['loading_screens_count']} Loading) | "
        f"{dialogue_bundle['meta']['total_lines']} Dialogue Lines ({dialogue_bundle['meta']['total_speakers']} Speakers) | "
        f"{world_bundle['meta']['lineage_nodes_count']} Lineage Nodes / {world_bundle['meta']['lineage_edges_count']} Edges | "
        f"Total JS: {total_bytes / (1024 * 1024):.2f} MB"
    )
    return 0


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    root_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Compile The Paleblood Codex static JS bundles.")
    parser.add_argument("--data-dir", type=Path, default=root_dir / "data", help="Input data directory")
    parser.add_argument("--out-dir", type=Path, default=root_dir / "assets" / "data", help="Output JS bundle directory")
    parser.add_argument("--strict", action="store_true", help="Fail on any broken reference or schema violation")
    parser.add_argument("--dry-run", action="store_true", help="Validate without writing output JS bundles")
    args = parser.parse_args()
    return compile_site(args.data_dir, args.out_dir, strict=args.strict, dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
