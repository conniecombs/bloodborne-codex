/* ==========================================================================
   THE PALEBLOOD CODEX — Offline Interactive Encyclopedia & Search Engine
   100% Static Bundle Architecture (Zero fetch(), Zero External Requests)
   ========================================================================== */
(function () {
  "use strict";

  // -------------------------------------------------------------------------
  // 1. Offline Data Bundles (Loaded synchronously via local <script> tags)
  // -------------------------------------------------------------------------
  const STORY = window.BB_STORY || { meta: {}, overview: {}, eras: [], mysteries_resolved: [] };
  const CHARS = window.BB_CHARACTERS || { meta: {}, characters: [] };
  const ENDINGS = window.BB_ENDINGS || { meta: {}, endings: [] };
  const WORLD = window.BB_WORLD || {
    meta: {},
    outer_gods_and_divine_forces: [],
    factions_and_orders: [],
    regions: [],
    lineage_graph: { nodes: [], edges: [] },
    npcs: [],
    places: [],
  };
  const ITEMS = window.BB_ITEMS || { meta: {}, items: [], loading_screens: [] };
  const DIALOGUE = window.BB_DIALOGUE || { meta: {}, speakers: [] };
  const XREF = window.BB_XREF || {
    meta: {},
    char_to_items: {},
    item_to_chars: {},
    char_to_speakers: {},
    speaker_to_chars: {},
    char_to_story: {},
    char_to_mysteries: {},
    char_to_endings: {},
  };

  // -------------------------------------------------------------------------
  // 2. Application State
  // -------------------------------------------------------------------------
  const state = {
    globalDlc: "All", // "All" | "Base Game" | "The Old Hunters"
    lastNonSearchHash: "#overview",
    storyEraId: null,
    charFilter: { dlc: "All", category: "All", sort: "canonical", q: "", limit: 72 },
    charDossierTab: "bio",
    lineageGroup: "All",
    dialogueFilter: { scope: "All", sort: "lines", speakerSearch: "", quoteSearch: "", speakerId: null },
    itemFilter: { scope: "All", category: "All", subcategory: "All", q: "", limit: 60 },
    worldFilter: { tab: "gods", dlc: "All", q: "" },
    searchFilter: { q: "", type: "All", dlc: "All", sub: "All", limit: 60 },
  };

  const BENCHMARK_QUERIES = [
    "Paleblood",
    "Lady Maria",
    "Gehrman",
    "Laurence",
    "Ludwig",
    "Kos",
    "Oedon",
    "Byrgenwerth",
    "Rakuyo",
    "Umbilical Cord",
    "Eileen",
    "Fear the old blood",
  ];

  // -------------------------------------------------------------------------
  // 3. String Folding, HTML Escaping & Inline Markdown Parser (0 Raw Asterisks)
  // -------------------------------------------------------------------------
  function fold(str) {
    if (!str) return "";
    return String(str)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[—–]/g, " ")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function foldNoPunct(str) {
    return fold(str)
      .replace(/[^a-z0-9'\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escMd(str) {
    if (!str) return "";
    let out = esc(str);
    // Convert Markdown line-leading unordered bullet '* ' into typographic bullet '• '
    out = out.replace(/(^|\n)(\s*)\*\s+/g, "$1$2• ");
    // Inline code `...`
    out = out.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
    // Bold-italic ***...***
    out = out.replace(/\*\*\*(?!\s)([^\n]+?)(?<!\s)\*\*\*/g, "<strong><em>$1</em></strong>");
    // Bold **...** (supports nested single *italics* or quotes inside bold!)
    out = out.replace(/\*\*(?!\s)([^\n]+?)(?<!\s)\*\*/g, "<strong>$1</strong>");
    // Italics *...* (CommonMark: opening/closing * never adjacent to whitespace)
    out = out.replace(/(^|[^*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, "$1<em>$2</em>");
    return out;
  }

  function stripMd(str) {
    if (!str) return "";
    return String(str)
      .replace(/(^|\n)(\s*)\*\s+/g, "$1$2• ")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/\*\*\*(?!\s)([^\n]+?)(?<!\s)\*\*\*/g, "$1")
      .replace(/\*\*(?!\s)([^\n]+?)(?<!\s)\*\*/g, "$1")
      .replace(/(^|[^*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, "$1$2");
  }

  function renderParagraphs(text) {
    if (!text) return "";
    const blocks = String(text)
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    return blocks
      .map((block) => {
        const lines = block.split(/\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length > 0 && lines.every((l) => /^[\*-]\s+/.test(l))) {
          const items = lines
            .map((l) => `<li>${escMd(l.replace(/^[\*-]\s+/, ""))}</li>`)
            .join("");
          return `<ul class="prose-list">${items}</ul>`;
        }
        if (lines.length === 1 && /^#{2,4}\s+/.test(lines[0])) {
          return `<h4 class="prose-subhead">${escMd(lines[0].replace(/^#{2,4}\s+/, ""))}</h4>`;
        }
        return `<p>${escMd(block).replace(/\n/g, "<br />")}</p>`;
      })
      .join("");
  }

  function stripOuterQuotesIfWhole(str) {
    const t = String(str || "").trim();
    if (t.length < 2) return t;
    if (t.startsWith('"') && t.endsWith('"')) {
      const inner = t.slice(1, -1);
      if (!inner.includes('"')) return inner.trim();
    }
    if (t.startsWith("“") && t.endsWith("”")) {
      const inner = t.slice(1, -1);
      let depth = 0;
      let closedEarly = false;
      for (let i = 0; i < inner.length; i++) {
        if (inner[i] === "“") depth++;
        else if (inner[i] === "”") {
          if (depth === 0) {
            closedEarly = true;
            break;
          }
          depth--;
        }
      }
      if (!closedEarly && depth === 0) return inner.trim();
    }
    return t;
  }

  function formatQuoteHtml(rawQuote) {
    const cleaned = stripOuterQuotesIfWhole(rawQuote);
    if (!cleaned) return "";
    if (/^[“"]/.test(cleaned) || /[”"]$/.test(cleaned)) {
      return escMd(cleaned);
    }
    return `“${escMd(cleaned)}”`;
  }

  function renderEpigraphHtml(ov) {
    if (!ov) return "";
    let speech = String(ov.epigraph_quote || "").trim();
    let attr = String(ov.epigraph_attribution || "").trim();
    const raw = String(ov.epigraph || "").trim();
    if (!speech && raw) {
      const dashMatch = raw.match(/^([\s\S]+?)\s+[—–]\s+([^"“”]+)$/);
      if (dashMatch) {
        speech = dashMatch[1].trim();
        if (!attr) attr = dashMatch[2].trim();
      } else {
        speech = raw;
      }
    }
    if (!speech) return "";
    return `<blockquote class="hero-epigraph">${formatQuoteHtml(speech)}${
      attr ? `<cite class="epigraph-cite">— ${escMd(attr.replace(/^[—–-]\s*/, ""))}</cite>` : ""
    }</blockquote>`;
  }

  const FMG_KEY_LABELS = {
    KG_R1: "R1",
    KG_R2: "R2",
    KG_R3: "R3",
    KG_L1: "L1",
    KG_L2: "L2",
    KG_L3: "L3",
    KG_LS: "L-Stick",
    KG_RS: "R-Stick",
    KG_L_U: "D-Pad ↑",
    KG_L_D: "D-Pad ↓",
    KG_L_L: "D-Pad ←",
    KG_L_R: "D-Pad →",
    KG_L_LR: "D-Pad ←/→",
    KG_R_U: "△",
    KG_R_D: "×",
    KG_R_L: "□",
    KG_R_R: "○",
    KG_TP_L: "Touchpad L",
    KG_TP_R: "Touchpad R",
  };

  const FMG_NET_ROLES = {
    hostName: "Beckoner",
    joinName: "Cooperator",
    leaveName: "Departing Hunter",
    deadName: "Fallen Hunter",
  };

  function formatFmgDialogueHtml(rawText) {
    if (!rawText) return "";
    const badges = [];
    const putBadge = (html) => {
      const token = `@@FMGBADGE${badges.length}@@`;
      badges.push(html);
      return token;
    };

    let tokenized = String(rawText)
      .replace(/<img\s+src=["']([^"']+)["'][^>]*>/gi, (_, code) => {
        const label = FMG_KEY_LABELS[code] || code.replace(/^KG_/, "");
        return putBadge(`<kbd class="fmg-keycap">${esc(label)}</kbd>`);
      })
      .replace(/<\?CancelIcon\?>/gi, () => putBadge(`<kbd class="fmg-keycap">○</kbd>`))
      .replace(/<\?(hostName|joinName|leaveName|deadName)\?>/g, (_, role) =>
        putBadge(`<span class="fmg-token">[${esc(FMG_NET_ROLES[role] || role)}]</span>`)
      )
      .replace(/<\?npcNameId@(\d+)\?>/g, (_, numStr) => {
        const npcName = idx.npcNameByFmgId.get(Number(numStr));
        const label = npcName ? `${npcName}` : `NPC #${numStr}`;
        return putBadge(`<span class="fmg-token" title="FMG NpcName #${esc(numStr)}">[${esc(label)}]</span>`);
      })
      .replace(/<\?gdsparam@(\d+)\?>/g, (_, numStr) => {
        const it = idx.itemByFmgId.get(Number(numStr));
        const label = it ? it.name : `Relic #${numStr}`;
        return putBadge(`<span class="fmg-token" title="FMG Goods #${esc(numStr)}">[${esc(label)}]</span>`);
      })
      .replace(/<\?([A-Za-z0-9_@]+)\?>/g, (_, other) =>
        putBadge(`<span class="fmg-token">[${esc(other)}]</span>`)
      );

    let safe = escMd(tokenized);
    for (let i = 0; i < badges.length; i++) {
      safe = safe.split(`@@FMGBADGE${i}@@`).join(badges[i]);
    }
    return safe;
  }

  function stripFmgTagsToPlainText(rawText) {
    if (!rawText) return "";
    return String(rawText)
      .replace(/<img\s+src=["']([^"']+)["'][^>]*>/gi, (_, code) => `[${FMG_KEY_LABELS[code] || code.replace(/^KG_/, "")}]`)
      .replace(/<\?CancelIcon\?>/gi, "[○]")
      .replace(/<\?(hostName|joinName|leaveName|deadName)\?>/g, (_, r) => `[${FMG_NET_ROLES[r] || r}]`)
      .replace(/<\?npcNameId@(\d+)\?>/g, (_, numStr) => `[${idx.npcNameByFmgId.get(Number(numStr)) || "NPC #" + numStr}]`)
      .replace(/<\?gdsparam@(\d+)\?>/g, (_, numStr) => {
        const it = idx.itemByFmgId.get(Number(numStr));
        return `[${it ? it.name : "Relic #" + numStr}]`;
      })
      .replace(/<\?([A-Za-z0-9_@]+)\?>/g, "[$1]");
  }

  function dlcMatches(entryDlc, filterDlc) {
    if (!filterDlc || filterDlc === "All") return true;
    const d = entryDlc || "Base Game";
    if (d === "Both") return true;
    return d === filterDlc;
  }

  function renderDlcBadge(dlc) {
    const d = dlc || "Base Game";
    if (d === "The Old Hunters") {
      return `<span class="badge badge-dlc">The Old Hunters</span>`;
    }
    if (d === "Both") {
      return `<span class="badge badge-both">Base &amp; The Old Hunters</span>`;
    }
    return `<span class="badge badge-base">Base Game</span>`;
  }

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {
      // Ignore storage quota / file:/// sandbox restrictions
    }
  }

  function copyTextToClipboard(text, btnEl) {
    const done = () => {
      if (!btnEl) return;
      const orig = btnEl.dataset.origLabel || btnEl.textContent;
      btnEl.dataset.origLabel = orig;
      btnEl.textContent = "Copied!";
      setTimeout(() => {
        btnEl.textContent = orig;
      }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      if (cb) cb();
    } catch (_) {}
  }

  // -------------------------------------------------------------------------
  // 4. In-Memory Lookup Maps & Primary-Title Search Index
  // -------------------------------------------------------------------------
  const idx = {
    charById: new Map(),
    charByNameFold: new Map(),
    itemById: new Map(),
    itemByFmgId: new Map(),
    itemsByNameFold: new Map(), // Map<string, Item[]> — preserves all 4 Umbilical Cords & 3 Brain Fluids!
    loadingById: new Map(),
    speakerById: new Map(),
    godById: new Map(),
    factionById: new Map(),
    factionByNameFold: new Map(),
    regionById: new Map(),
    npcNameByFmgId: new Map(),
    mysteryById: new Map(),
    endingById: new Map(),
    eraById: new Map(),
    chapterById: new Map(),
    searchDocs: [],
  };

  const RELATIONAL_ALIAS_RE =
    /\b(?:child|children|son|daughter|daughters|mother|father|wife|sister|brother|relative|mimic|guardian|cornerstone|leader|captain|apprentice|disciple|mentor|founder|host|victim|ally|companion|servant|courier|escort|admirer)\s+(?:of|to)\b/i;

  const CHIP_SYNONYM_TO_CHAR_ID = {
    "queen yharnam": "queen_yharnam",
    "labyrinth watchers": "merciless_watchers",
    "kos parasites & phantasms": "phantasms",
    "phantasms": "phantasms",
    "gascoigne's daughters": "young_yharnam_girl",
    "oedon chapel dweller": "chapel_dweller",
    "adella the nun": "adella",
    "edgar, choir intelligencer": "edgar_choir_intelligencer",
    "choir intelligencer yurie": "yurie_last_scholar",
    "dores, graveguard of the woods": "dores_graveguard",
    "queen annalise of castle cainhurst": "queen_annalise",
    "damian of mensis": "damian_of_mensis",
    "forbidden woods gatekeeper": "forbidden_woods_gatekeeper",
    "yahar'gul unseen trio": "yahargul_unseen_trio",
    "lifeless plain doll": "abandoned_workshop_doll",
    "djura's powder keg ally": "djuras_ally",
    "djura's youngest companion": "djuras_ally",
    "djura's youngest gatling companion": "djuras_ally",
    "djura's three companions": "djuras_ally",
    "artisans of the oto workshop": "oto_workshop_founders",
    "oto workshop artisans": "oto_workshop_founders",
    "the byrgenwerth traitor": "byrgenwerth_forbidden_blood_traitor",
    "byrgenwerth traitor": "byrgenwerth_forbidden_blood_traitor",
    "the first foreign hunter of hunters": "first_hunter_of_hunters",
    "loran clerics": "loran_cleric_beastmen",
    "children of rom": "children_of_rom",
    "sinister bell-ringing women": "chime_maidens",
    "charred purge hunters": "old_yharnam_charred_hunters",
    "powder keg master smiths": "powder_keg_heretics",
    "charnel lane grave women": "hemwick_grave_women",
    "fish-mages": "fish_mages_skull_chanters",
    "giant shark-kin": "shark_giants",
    "snail women & fish-mages of the coast": "snail_women_and_shell_maidens",
    "enlarged head patients": "research_hall_patients",
    "research hall cerebral patients": "research_hall_patients",
    "white-garbed church doctors": "holy_blade_church_doctors",
    "white-robed special doctors": "holy_blade_church_doctors",
    "healing church surgeons": "holy_blade_church_doctors",
    "early healing church surgeons": "holy_blade_church_doctors",
    "black-garbed preventative hunters": "medical_church_doctors_waking",
    "black church preventative hunters": "medical_church_doctors_waking",
    "black-robed preventative hunters": "medical_church_doctors_waking",
    "cainhurst royal guards & knights": "vileblood_hunters",
    "provost laurence": "laurence",
    "defector antal": "defector_antal",
    "forgotten madman": "forgotten_madman",
  };

  const HONORIFIC_PREFIX_RE =
    /^(?:mother|formless|master|provost|father|lady|queen|saint|martyr|vicar|doctor|true\s+doctor|true|retired\s+hunter|old\s+hunter|tomb\s+prospector|prospector|defector|madman|brother|sister|the\s+plain|the\s+good|the)\s+/i;

  function extractCharacterNameForms(rawName) {
    // Remove parenthetical clarifications into separate bucket
    const noParens = String(rawName || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const firstSlash = noParens.split(/\s*\/\s*/)[0].trim();
    const beforeComma = firstSlash.split(",")[0].split(/\s+[—-]\s+/)[0].trim();
    // Strip trailing 'of the ...' or 'the ...' epithets ONLY for person Clause (never when leading word is 'Orphan', 'Shadow', 'Witch', 'Keeper', 'Watchdog', 'Garden')
    let clause = beforeComma;
    if (!/^(?:orphan|shadow|shadows|witch|keeper|watchdog|garden|brain|living|celestial|winter|bloody|three|children|servants|townsfolk)\b/i.test(clause)) {
      clause = clause
        .replace(/\s+of\s+the\s+.*$/i, "")
        .replace(/\s+,\s+.*$/i, "")
        .replace(/\s+the\s+(?:crow|spider|accursed|holy\s+blade|first\s+.*|last\s+.*|harrowed|wanderer|league|vilebloods|beast\s+eater)$/i, "")
        .trim();
    }
    const bare = clause.replace(HONORIFIC_PREFIX_RE, "").trim();
    return {
      cleanPrimary: fold(noParens),
      coreTitle: fold(beforeComma),
      personClause: fold(clause),
      personBare: fold(bare),
    };
  }

  function buildIndexes() {
    idx.charById.clear();
    idx.charByNameFold.clear();
    idx.itemById.clear();
    idx.itemByFmgId.clear();
    idx.itemsByNameFold.clear();
    idx.loadingById.clear();
    idx.speakerById.clear();
    idx.godById.clear();
    idx.factionById.clear();
    idx.factionByNameFold.clear();
    idx.regionById.clear();
    idx.npcNameByFmgId.clear();
    idx.mysteryById.clear();
    idx.endingById.clear();
    idx.eraById.clear();
    idx.chapterById.clear();
    idx.searchDocs.length = 0;

    for (const n of WORLD.npcs || []) {
      if (n.fmg_id !== null && n.fmg_id !== undefined && n.name) {
        idx.npcNameByFmgId.set(Number(n.fmg_id), n.name);
      }
    }

    // 1. Characters
    for (const ch of CHARS.characters || []) {
      idx.charById.set(ch.id, ch);
      idx.charByNameFold.set(fold(ch.name), ch);
      const forms = extractCharacterNameForms(ch.name);
      if (forms.cleanPrimary && !idx.charByNameFold.has(forms.cleanPrimary)) {
        idx.charByNameFold.set(forms.cleanPrimary, ch);
      }
      for (const slashSeg of String(ch.name || "").replace(/\([^)]*\)/g, " ").split(/\s*\/\s*/)) {
        const sf = fold(slashSeg);
        if (sf.length >= 4 && !idx.charByNameFold.has(sf)) {
          idx.charByNameFold.set(sf, ch);
        }
      }
      if (forms.coreTitle && forms.coreTitle !== "yharnam" && !idx.charByNameFold.has(forms.coreTitle)) {
        idx.charByNameFold.set(forms.coreTitle, ch);
      }
      if (forms.personClause && forms.personClause !== "yharnam" && !idx.charByNameFold.has(forms.personClause)) {
        idx.charByNameFold.set(forms.personClause, ch);
      }
      const parenMatches = (String(ch.name).match(/\(([^)]+)\)/g) || []).map((s) => s.slice(1, -1).trim());
      for (const pm of parenMatches) {
        const pmf = fold(pm);
        if (pmf.length >= 5 && !RELATIONAL_ALIAS_RE.test(pm) && !pmf.includes("npcname") && !idx.charByNameFold.has(pmf)) {
          idx.charByNameFold.set(pmf, ch);
        }
      }
      for (const al of ch.aliases || []) {
        const af = fold(al);
        if (af && !RELATIONAL_ALIAS_RE.test(al) && !idx.charByNameFold.has(af)) {
          idx.charByNameFold.set(af, ch);
        }
      }
      const aliasText = [...(ch.aliases || []), ...parenMatches].join(" • ");
      const bioText = (ch.biography || []).map((b) => `${b.heading} ${b.body}`).join(" ");
      const quoteText = (ch.iconic_quotes || []).map((q) => q.quote).join(" ");
      const subText = [ch.category, ...(ch.affiliations || []), ...(ch.locations || [])].filter(Boolean).join(" • ");
      const bodyRaw = stripMd(`${ch.summary || ""} ${ch.lineage || ""} ${bioText} ${ch.quest_or_encounter || ""} ${quoteText}`);

      idx.searchDocs.push({
        docType: "Characters",
        entityBoost: 38,
        dlc: ch.dlc || "Base Game",
        category: ch.category || "Characters",
        id: ch.id,
        idFold: fold(ch.id.replace(/_/g, " ")),
        title: ch.name,
        titleFold: forms.cleanPrimary || fold(ch.name),
        coreTitleFold: forms.coreTitle,
        personClauseFold: forms.personClause,
        personBareFold: forms.personBare,
        aliasFold: fold(aliasText),
        sub: (ch.aliases && ch.aliases.length ? ch.aliases.slice(0, 3).join(" • ") : ch.category) || "",
        subFold: fold(subText),
        body: stripMd(ch.summary || bioText),
        bodyFold: fold(bodyRaw),
        quoteCleanFold: "",
        href: `#characters?id=${encodeURIComponent(ch.id)}`,
      });
    }

    // 2. Story Eras, Chapters & Mysteries
    for (const era of STORY.eras || []) {
      idx.eraById.set(era.id, era);
      const msText = (era.milestones || []).map((m) => `${m.title} ${m.summary}`).join(" ");
      const eraCleanTitle = String(era.title || "").replace(/\([^)]*\)/g, " ").trim();
      idx.searchDocs.push({
        docType: "Story",
        entityBoost: 18,
        dlc: era.dlc || "Base Game",
        category: "Chronological Era",
        id: era.id,
        idFold: fold(era.id.replace(/_/g, " ")),
        title: `${era.label}: ${era.title}`,
        titleFold: fold(eraCleanTitle),
        coreTitleFold: fold(eraCleanTitle),
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(era.label),
        sub: era.subtitle || "Chronological Era Overview",
        subFold: fold(era.subtitle || ""),
        body: stripMd(`${era.summary || ""} ${msText}`),
        bodyFold: fold(stripMd(`${era.summary || ""} ${msText}`)),
        quoteCleanFold: "",
        href: `#story?era=${encodeURIComponent(era.id)}`,
      });

      for (const chp of era.chapters || []) {
        idx.chapterById.set(chp.id, { ...chp, eraId: era.id, eraLabel: era.label });
        const citeText = (chp.citations || []).map((c) => `${c.source} ${c.quote}`).join(" ");
        const chpClean = String(chp.title || "").replace(/\([^)]*\)/g, " ").trim();
        idx.searchDocs.push({
          docType: "Story",
          entityBoost: 16,
          dlc: chp.dlc || era.dlc || "Base Game",
          category: `${era.label} Chapter`,
          id: chp.id,
          idFold: fold(chp.id.replace(/_/g, " ")),
          title: `Chapter ${chp.number} — ${chp.title}`,
          titleFold: fold(chpClean),
          coreTitleFold: fold(chpClean),
          personClauseFold: "",
          personBareFold: "",
          aliasFold: fold((chp.key_figures || []).join(" ")),
          sub: `${era.label}: ${era.title}`,
          subFold: fold(`${era.title} ${chp.subtitle || ""}`),
          body: stripMd(`${chp.summary || ""} ${chp.body || ""}`),
          bodyFold: fold(stripMd(`${chp.summary || ""} ${chp.body || ""} ${citeText}`)),
          quoteCleanFold: "",
          href: `#story?era=${encodeURIComponent(era.id)}&chapter=${encodeURIComponent(chp.id)}`,
        });
      }
    }

    for (const myst of STORY.mysteries_resolved || []) {
      idx.mysteryById.set(myst.id, myst);
      const parenPart = (String(myst.title || "").match(/\(([^)]+)\)/g) || []).join(" ");
      const primaryNoParen = String(myst.title || "").replace(/\([^)]*\)/g, " ").trim();
      const defMatch =
        primaryNoParen.match(/^what\s+(?:is|are)\s+["'“”]?([^"'“”?]+)["'“”]?/i) ||
        primaryNoParen.match(/^["'“”]([^"'“”]+)["'“”]/);
      const definedSubject = defMatch ? fold(defMatch[1]) : "";
      const citeText = (myst.citations || []).map((c) => `${c.source} ${c.quote}`).join(" ");
      idx.searchDocs.push({
        docType: "Story",
        entityBoost: 28,
        dlc: myst.dlc || "Both",
        category: "Central Mystery Resolved",
        id: myst.id,
        idFold: fold(myst.id.replace(/_/g, " ")),
        title: myst.title,
        titleFold: fold(primaryNoParen || myst.title),
        coreTitleFold: fold(primaryNoParen || myst.title),
        definedSubjectFold: definedSubject,
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(`${parenPart} ${(myst.key_figures || []).join(" ")}`),
        sub: "Central Mystery Resolved",
        subFold: fold(myst.question || ""),
        body: stripMd(`${myst.question || ""} ${myst.answer || ""}`),
        bodyFold: fold(stripMd(`${myst.question || ""} ${myst.answer || ""} ${citeText}`)),
        quoteCleanFold: "",
        href: `#mysteries?id=${encodeURIComponent(myst.id)}`,
      });
    }

    // 3. Endings
    for (const end of ENDINGS.endings || []) {
      idx.endingById.set(end.id, end);
      const trText = (end.verbatim_transcript || []).map((t) => `${t.speaker} ${t.line}`).join(" ");
      const endNoParen = String(end.name || "").replace(/\([^)]*\)/g, " ").trim();
      idx.searchDocs.push({
        docType: "Endings",
        entityBoost: 24,
        dlc: end.dlc || "Base Game",
        category: end.type || "Canonical Ending",
        id: end.id,
        idFold: fold(end.id.replace(/_/g, " ")),
        title: end.name,
        titleFold: fold(endNoParen),
        coreTitleFold: fold(endNoParen.split(" — ")[0]),
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(`${end.patron_or_architect || ""} ${end.mending_item || ""}`),
        sub: `${end.type || "Ending"} • ${end.patron_or_architect || ""}`,
        subFold: fold(`${end.type || ""} ${end.patron_or_architect || ""}`),
        body: stripMd(`${end.summary || ""} ${end.translation_and_lore_analysis || ""}`),
        bodyFold: fold(stripMd(`${end.summary || ""} ${trText} ${end.translation_and_lore_analysis || ""}`)),
        quoteCleanFold: "",
        href: `#endings?id=${encodeURIComponent(end.id)}`,
      });
    }

    // 4. World: Great Ones, Factions & Regions
    for (const g of WORLD.outer_gods_and_divine_forces || []) {
      idx.godById.set(g.id, g);
      const gForms = extractCharacterNameForms(g.name);
      idx.searchDocs.push({
        docType: "World & Factions",
        entityBoost: 22,
        dlc: g.dlc || "Both",
        category: "Great Ones & Eldritch Forces",
        id: g.id,
        idFold: fold(g.id.replace(/_/g, " ")),
        title: g.name,
        titleFold: gForms.cleanPrimary || fold(g.name),
        coreTitleFold: gForms.coreTitle,
        personClauseFold: gForms.personClause,
        personBareFold: gForms.personBare,
        aliasFold: fold([...(g.sacred_relics || []), ...(g.champions_and_vassals || [])].join(" ")),
        sub: `Great One / Eldritch Force • ${g.domain || ""}`,
        subFold: fold(g.domain || ""),
        body: stripMd(g.deep_lore || ""),
        bodyFold: fold(stripMd(g.deep_lore || "")),
        quoteCleanFold: "",
        href: `#world?tab=gods&id=${encodeURIComponent(g.id)}`,
      });
    }

    for (const f of WORLD.factions_and_orders || []) {
      idx.factionById.set(f.id, f);
      const fNoParen = String(f.name || "").replace(/\([^)]*\)/g, " ").trim();
      const fFold = fold(fNoParen);
      if (fFold) {
        idx.factionByNameFold.set(fFold, f);
        const fBare = fFold.replace(/^the\s+/, "");
        if (fBare) idx.factionByNameFold.set(fBare, f);
      }
      idx.searchDocs.push({
        docType: "World & Factions",
        entityBoost: 24,
        dlc: f.dlc || "Base Game",
        category: "Factions & Orders",
        id: f.id,
        idFold: fold(f.id.replace(/_/g, " ")),
        title: f.name,
        titleFold: fold(fNoParen),
        coreTitleFold: fold(fNoParen.replace(/^the\s+/i, "")),
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold([...(f.leaders || []), f.headquarters || ""].join(" ")),
        sub: `Faction & Order • ${f.headquarters || f.era || ""}`,
        subFold: fold(`${f.headquarters || ""} ${f.era || ""} ${f.ideology || ""}`),
        body: stripMd(`${f.ideology || ""} ${f.history || ""}`),
        bodyFold: fold(stripMd(`${f.ideology || ""} ${f.history || ""}`)),
        quoteCleanFold: "",
        href: `#world?tab=factions&id=${encodeURIComponent(f.id)}`,
      });
    }

    for (const r of WORLD.regions || []) {
      idx.regionById.set(r.id, r);
      const rNoParen = String(r.name || "").replace(/\([^)]*\)/g, " ").trim();
      const subLore = (r.subregions || []).map((s) => `${s.name} ${s.lore}`).join(" ");
      idx.searchDocs.push({
        docType: "World & Factions",
        entityBoost: 26,
        dlc: r.dlc || "Base Game",
        category: "Geographic Regions",
        id: r.id,
        idFold: fold(r.id.replace(/_/g, " ")),
        title: r.name,
        titleFold: fold(rNoParen),
        coreTitleFold: fold(rNoParen.split(",")[0]),
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold((r.subregions || []).map((s) => s.name).join(" ")),
        sub: `Region • ${(r.subregions || []).length} Subregions`,
        subFold: fold((r.key_bosses_and_npcs || []).join(" ")),
        body: stripMd(`${r.overview || ""} ${subLore}`),
        bodyFold: fold(stripMd(`${r.overview || ""} ${subLore}`)),
        quoteCleanFold: "",
        href: `#world?tab=regions&id=${encodeURIComponent(r.id)}`,
      });
    }

    // 5. Items (preserving EVERY shared-name variant individually!)
    for (const it of ITEMS.items || []) {
      idx.itemById.set(it.id, it);
      if (it.fmg_id !== null && it.fmg_id !== undefined && !idx.itemByFmgId.has(Number(it.fmg_id))) {
        idx.itemByFmgId.set(Number(it.fmg_id), it);
      }
      const nf = fold(it.name);
      if (!idx.itemsByNameFold.has(nf)) {
        idx.itemsByNameFold.set(nf, []);
      }
      idx.itemsByNameFold.get(nf).push(it);

      const fmgLabel = it.fmg_id !== null && it.fmg_id !== undefined ? `FMG #${it.fmg_id}` : "";
      const subParts = [it.category, it.subcategory, it.variant_label, fmgLabel].filter(Boolean).join(" • ");
      idx.searchDocs.push({
        docType: "Items",
        entityBoost: 22,
        dlc: it.dlc || "Base Game",
        category: it.category || "Items",
        id: it.id,
        fmgId: it.fmg_id,
        variantLabel: it.variant_label || "",
        idFold: fold(`${it.id} ${it.fmg_id || ""}`),
        title: it.name,
        titleFold: nf,
        coreTitleFold: nf,
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(`${it.variant_label || ""} ${(it.related_entities || []).join(" ")}`),
        sub: subParts,
        subFold: fold(`${it.category || ""} ${it.subcategory || ""} ${it.info || ""}`),
        body: stripMd(it.caption || it.info || ""),
        bodyFold: fold(stripMd(`${it.info || ""} ${it.caption || ""}`)),
        quoteCleanFold: "",
        isItem: true,
        href: `#items?id=${encodeURIComponent(it.id)}`,
      });
    }

    for (const ls of ITEMS.loading_screens || []) {
      idx.loadingById.set(ls.id, ls);
      const lsCat = ls.category || "Hunter Creation Origin & Menu Lore";
      idx.searchDocs.push({
        docType: "Items",
        entityBoost: 16,
        dlc: ls.dlc || "Base Game",
        category: lsCat,
        id: ls.id,
        fmgId: ls.fmg_id,
        idFold: fold(`${ls.id} ${ls.fmg_id || ""}`),
        title: ls.name,
        titleFold: fold(ls.name),
        coreTitleFold: fold(ls.name),
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(ls.jpn_name || ""),
        sub: `${lsCat}${ls.jpn_name ? " • " + ls.jpn_name : ""}`,
        subFold: fold(`${lsCat} origin menu lore`),
        body: stripMd(ls.caption || ""),
        bodyFold: fold(stripMd(`${ls.info || ""} ${ls.caption || ""}`)),
        quoteCleanFold: "",
        isLoadingOrigin: true,
        href: `#items?scope=Loading&loading=${encodeURIComponent(ls.id)}`,
      });
    }

    // 6. Verbatim Dialogue Lines & Handwritten World Lore Notes
    for (const sp of DIALOGUE.speakers || []) {
      idx.speakerById.set(sp.speaker_id, sp);
      for (const sec of sp.sections || []) {
        for (const ln of sec.lines || []) {
          const lineText = String(ln.text || "");
          const plainLine = stripFmgTagsToPlainText(lineText);
          const fmgStr = ln.fmg_id !== null && ln.fmg_id !== undefined ? `#${ln.fmg_id}` : "";
          idx.searchDocs.push({
            docType: "Dialogue & Lore Notes",
            entityBoost: sp.is_lore_notes ? 20 : 18,
            dlc: sp.dlc || "Base Game",
            category: sp.name,
            speakerId: sp.speaker_id,
            isLoreNote: Boolean(sp.is_lore_notes),
            id: `${sp.speaker_id}_${ln.fmg_id || sec.section_id}`,
            fmgId: ln.fmg_id,
            idFold: fold(String(ln.fmg_id || "")),
            title: sp.name,
            titleFold: "", // Scored primarily on verbatim spoken quote text so speaker name never hijacks character dossiers!
            coreTitleFold: "",
            personClauseFold: "",
            personBareFold: "",
            aliasFold: fold(`${sp.name} ${sp.title || ""} ${sp.region || ""}`),
            sub: `${sec.context}${ln.notes ? " • " + ln.notes : ""}${fmgStr ? " • FMG " + fmgStr : ""}`,
            subFold: fold(`${sec.context} ${ln.notes || ""}`),
            body: stripMd(plainLine),
            bodyFold: fold(plainLine),
            quoteCleanFold: foldNoPunct(plainLine),
            isDialogue: true,
            href: `#dialogue?speaker=${encodeURIComponent(sp.speaker_id)}${ln.fmg_id ? "&line=" + encodeURIComponent(ln.fmg_id) : ""}`,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Sub-15ms Global Search Scorer (Primary-Title Ranking Architecture)
  // -------------------------------------------------------------------------
  function hasWholePhrase(haystack, phrase) {
    if (!haystack || !phrase) return false;
    const pos = haystack.indexOf(phrase);
    if (pos === -1) return false;
    const before = pos === 0 ? " " : haystack[pos - 1];
    const afterIdx = pos + phrase.length;
    const after = afterIdx >= haystack.length ? " " : haystack[afterIdx];
    const isWordChar = (c) => (c >= "a" && c <= "z") || (c >= "0" && c <= "9");
    return !isWordChar(before) && !isWordChar(after);
  }

  function runGlobalSearch(rawQuery, filters = {}) {
    const t0 = performance.now();
    const cleanPhrase = fold(rawQuery);
    const cleanNoPunct = foldNoPunct(rawQuery);
    const tokens = cleanNoPunct.split(" ").filter((t) => t.length >= 1);
    if (!cleanPhrase || tokens.length === 0) {
      return { results: [], total: 0, elapsedMs: 0, typeCounts: {} };
    }

    const filterType = filters.type || "All";
    const filterDlc = filters.dlc && filters.dlc !== "All" ? filters.dlc : state.globalDlc;
    const filterSub = filters.sub || "All";
    const wordCount = tokens.length;

    const matched = [];
    const typeCounts = {
      All: 0,
      Story: 0,
      Characters: 0,
      Endings: 0,
      Items: 0,
      "Dialogue & Lore Notes": 0,
      "World & Factions": 0,
    };

    for (let i = 0; i < idx.searchDocs.length; i++) {
      const doc = idx.searchDocs[i];
      if (!dlcMatches(doc.dlc, filterDlc)) continue;

      // Fast token gate: every query token must appear somewhere in the record
      let allTokensPresent = true;
      for (let t = 0; t < tokens.length; t++) {
        const tk = tokens[t];
        if (
          !doc.titleFold.includes(tk) &&
          !doc.bodyFold.includes(tk) &&
          !doc.aliasFold.includes(tk) &&
          !doc.subFold.includes(tk) &&
          !doc.idFold.includes(tk)
        ) {
          allTokensPresent = false;
          break;
        }
      }
      if (!allTokensPresent) continue;

      // Compute primary-title-dominant ranking score:
      // Primary Title matches: 1350..2620  >>  max(alias + sub + body) <= 470
      let score = 0;

      if (doc.isDialogue) {
        // Dialogue & World Lore Notes: score verbatim spoken quote text directly!
        if (doc.quoteCleanFold === cleanNoPunct && cleanNoPunct.length >= 4) {
          score = 2620;
        } else if (wordCount >= 3 && hasWholePhrase(doc.quoteCleanFold, cleanNoPunct)) {
          score = 2240;
        } else if (hasWholePhrase(doc.bodyFold, cleanPhrase)) {
          score = wordCount >= 2 ? 430 : 280;
        } else {
          score = 150;
        }
        if (doc.aliasFold && hasWholePhrase(doc.aliasFold, cleanPhrase)) {
          score = Math.max(score, 260);
        }
      } else {
        const tf = doc.titleFold;
        const cf = doc.coreTitleFold;

        if (tf === cleanPhrase || cf === cleanPhrase || doc.idFold === cleanPhrase) {
          score = 2600;
        } else if (doc.definedSubjectFold && doc.definedSubjectFold === cleanPhrase) {
          score = 2580;
        } else if (
          doc.docType === "Characters" &&
          (doc.personClauseFold === cleanPhrase || doc.personBareFold === cleanPhrase)
        ) {
          // Canonical eponymous character match (e.g. "Lady Maria", "Kos", "Oedon", "Eileen")
          score = 2560;
        } else if (
          doc.docType === "World & Factions" &&
          (doc.personClauseFold === cleanPhrase || doc.personBareFold === cleanPhrase)
        ) {
          score = 2520;
        } else if (tf.startsWith(cleanPhrase + " ") || tf.startsWith(cleanPhrase + "'") || tf.startsWith(cleanPhrase + ":")) {
          score = 2120;
        } else if (tf.startsWith(cleanPhrase)) {
          score = 1920;
        } else if (hasWholePhrase(tf, cleanPhrase) || hasWholePhrase(foldNoPunct(tf), cleanNoPunct)) {
          score = 1680;
          if (tf.endsWith(cleanPhrase)) {
            score += 95; // e.g., "One Third of Umbilical Cord" for "Umbilical Cord"
          }
        } else if (tf.includes(cleanPhrase)) {
          score = 1380;
        } else {
          // Check all query tokens inside primary title vs secondary fields (strictly <= 470!)
          let titleTokenHits = 0;
          for (let t = 0; t < tokens.length; t++) {
            if (tf.includes(tokens[t])) titleTokenHits++;
          }
          if (titleTokenHits === tokens.length && tokens.length > 1) {
            score = 1420;
          } else {
            let secScore = 0;
            if (doc.aliasFold) {
              if (doc.aliasFold === cleanPhrase) secScore += 240;
              else if (hasWholePhrase(doc.aliasFold, cleanPhrase)) secScore += 200;
              else if (doc.aliasFold.includes(cleanPhrase)) secScore += 140;
              else {
                for (let t = 0; t < tokens.length; t++) {
                  if (doc.aliasFold.includes(tokens[t])) secScore += 35;
                }
              }
            }
            if (doc.subFold) {
              if (hasWholePhrase(doc.subFold, cleanPhrase)) secScore += 110;
              else if (doc.subFold.includes(cleanPhrase)) secScore += 75;
            }
            if (doc.bodyFold) {
              if (hasWholePhrase(doc.bodyFold, cleanPhrase)) secScore += 120;
              else if (doc.bodyFold.includes(cleanPhrase)) secScore += 80;
              else secScore += 45;
            }
            if (titleTokenHits > 0) {
              secScore += Math.min(80, titleTokenHits * 40);
            }
            score = Math.min(465, secScore);
          }
        }
        score += doc.entityBoost || 0;
      }

      typeCounts.All++;
      typeCounts[doc.docType] = (typeCounts[doc.docType] || 0) + 1;

      if (filterType !== "All" && doc.docType !== filterType) continue;
      if (filterSub !== "All" && doc.category !== filterSub) continue;

      matched.push({ doc, score });
    }

    matched.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.doc.title.localeCompare(b.doc.title);
    });

    const elapsedMs = performance.now() - t0;
    return {
      results: matched,
      total: matched.length,
      elapsedMs,
      typeCounts,
      tokens,
    };
  }

  function buildHighlightedText(rawText, tokens, maxLen = 240) {
    const clean = stripMd(rawText || "");
    if (!clean) return "";
    let snippet = clean;
    if (clean.length > maxLen && tokens && tokens.length) {
      const low = fold(clean);
      let firstPos = -1;
      for (const tk of tokens) {
        const p = low.indexOf(tk);
        if (p !== -1 && (firstPos === -1 || p < firstPos)) firstPos = p;
      }
      const start = Math.max(0, (firstPos > 40 ? firstPos - 55 : 0));
      snippet = (start > 0 ? "…" : "") + clean.slice(start, start + maxLen).trim() + (start + maxLen < clean.length ? "…" : "");
    } else if (clean.length > maxLen) {
      snippet = clean.slice(0, maxLen).trim() + "…";
    }

    let safe = esc(snippet);
    if (tokens && tokens.length) {
      const uniq = Array.from(new Set(tokens.filter((t) => t.length >= 2))).sort((a, b) => b.length - a.length);
      if (uniq.length) {
        const pattern = uniq.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
        const re = new RegExp(`(${pattern})`, "gi");
        safe = safe.replace(re, "<mark>$1</mark>");
      }
    }
    return safe;
  }

  // -------------------------------------------------------------------------
  // 6. Entity Resolution Helpers & Primary-Source Slide-Over Drawers
  // -------------------------------------------------------------------------
  function resolveFactionByName(name) {
    if (!name) return null;
    const noParen = String(name).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const nf = fold(noParen);
    if (!nf) return null;
    const slug = nf.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (idx.factionById.has(nf)) return idx.factionById.get(nf);
    if (idx.factionById.has(slug)) return idx.factionById.get(slug);
    if (idx.factionByNameFold.has(nf)) return idx.factionByNameFold.get(nf);
    const bare = nf.replace(/^the\s+/, "");
    const bareSlug = bare.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (bare && idx.factionById.has(bareSlug)) return idx.factionById.get(bareSlug);
    if (bare && idx.factionByNameFold.has(bare)) return idx.factionByNameFold.get(bare);
    return null;
  }

  function resolveCharacterByName(name) {
    if (!name) return null;
    const raw = String(name).trim();
    if (idx.charById.has(raw)) return idx.charById.get(raw);
    const rawFold = fold(raw);
    if (idx.charById.has(rawFold)) return idx.charById.get(rawFold);
    if (idx.charByNameFold.has(rawFold)) return idx.charByNameFold.get(rawFold);

    // Strip parenthetical commentary FIRST (never substring-match inside parenthetical commentary!)
    const noParen = raw.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const npFold = fold(noParen);
    if (!npFold) return null;

    if (CHIP_SYNONYM_TO_CHAR_ID[npFold] && idx.charById.has(CHIP_SYNONYM_TO_CHAR_ID[npFold])) {
      return idx.charById.get(CHIP_SYNONYM_TO_CHAR_ID[npFold]);
    }
    if (idx.charById.has(npFold.replace(/\s+/g, "_"))) {
      return idx.charById.get(npFold.replace(/\s+/g, "_"));
    }
    if (idx.charByNameFold.has(npFold)) return idx.charByNameFold.get(npFold);

    // Check before-comma head AFTER checking full parenthetical-stripped string
    const beforeComma = fold(noParen.split(",")[0].split(/\s+[—-]\s+/)[0].trim());
    if (beforeComma && beforeComma.length >= 4 && beforeComma !== "yharnam") {
      if (CHIP_SYNONYM_TO_CHAR_ID[beforeComma] && idx.charById.has(CHIP_SYNONYM_TO_CHAR_ID[beforeComma])) {
        return idx.charById.get(CHIP_SYNONYM_TO_CHAR_ID[beforeComma]);
      }
      if (idx.charByNameFold.has(beforeComma)) return idx.charByNameFold.get(beforeComma);
    }

    // Safe whole-phrase fallback (>= 5 chars, non-faction, non-relational aliases ONLY)
    if (resolveFactionByName(noParen)) return null;
    if (npFold.length >= 5) {
      for (const ch of CHARS.characters || []) {
        const chNoParen = fold(String(ch.name || "").replace(/\([^)]*\)/g, " "));
        if (
          chNoParen.length >= 5 &&
          (hasWholePhrase(chNoParen, npFold) || hasWholePhrase(npFold, chNoParen))
        ) {
          return ch;
        }
        for (const al of ch.aliases || []) {
          if (RELATIONAL_ALIAS_RE.test(al)) continue;
          const af = fold(al);
          if (af.length >= 5 && (hasWholePhrase(af, npFold) || hasWholePhrase(npFold, af))) {
            return ch;
          }
        }
      }
    }
    return null;
  }

  function resolveItemCandidates(sourceName, quoteHint = "") {
    if (!sourceName) return { active: null, siblings: [] };
    const raw = String(sourceName).trim();
    if (idx.itemById.has(raw)) {
      const it = idx.itemById.get(raw);
      const sibs = idx.itemsByNameFold.get(fold(it.name)) || [it];
      return { active: it, siblings: sibs };
    }
    const sf = fold(raw.replace(/\([^)]*\)/g, "").trim()) || fold(raw);
    let candidates = idx.itemsByNameFold.get(sf) || idx.itemsByNameFold.get(fold(raw)) || [];

    if (!candidates.length) {
      // Substring fallback on item names
      for (const [k, arr] of idx.itemsByNameFold.entries()) {
        if (k.includes(sf) || sf.includes(k)) {
          candidates = arr;
          break;
        }
      }
    }
    if (!candidates.length) return { active: null, siblings: [] };
    if (candidates.length === 1 || !quoteHint) {
      return { active: candidates[0], siblings: candidates };
    }

    // Disambiguate shared-name items (e.g. 4 Umbilical Cords or 3 Brain Fluids) by matching quoteHint!
    const qFold = foldNoPunct(quoteHint);
    const clauses = String(quoteHint)
      .split(/[.?!;—…]+/)
      .map((s) => foldNoPunct(s))
      .filter((s) => s.length >= 10);

    for (const cand of candidates) {
      const capFold = foldNoPunct(cand.caption || "");
      if (qFold && capFold.includes(qFold)) {
        return { active: cand, siblings: candidates };
      }
      if (clauses.some((cl) => capFold.includes(cl))) {
        return { active: cand, siblings: candidates };
      }
    }
    return { active: candidates[0], siblings: candidates };
  }

  function openDrawerShell(kickerText, innerHtml) {
    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("source-drawer");
    const kicker = document.getElementById("drawer-kicker");
    const body = document.getElementById("drawer-body");
    kicker.textContent = kickerText;
    body.innerHTML = innerHtml;
    backdrop.hidden = false;
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    body.scrollTop = 0;
  }

  function closeDrawer() {
    const backdrop = document.getElementById("drawer-backdrop");
    const drawer = document.getElementById("source-drawer");
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    backdrop.hidden = true;
  }

  function openItemDrawer(itemOrId, quoteHint = "") {
    const item = typeof itemOrId === "string" ? idx.itemById.get(itemOrId) : itemOrId;
    if (!item) return;

    const siblings = idx.itemsByNameFold.get(fold(item.name)) || [item];
    const linkedCharIds = (XREF.item_to_chars && XREF.item_to_chars[item.id]) || [];
    const linkedChars = linkedCharIds.map((cid) => idx.charById.get(cid)).filter(Boolean);

    let switcherHtml = "";
    if (siblings.length > 1) {
      switcherHtml = `
        <div class="variant-switcher">
          <div class="variant-switcher-label">Distinct FMG Archive Records Named "${esc(item.name)}" (${siblings.length})</div>
          <div class="badge-row">
            ${siblings
              .map(
                (sib, i) => `
              <button type="button" class="pill-btn ${sib.id === item.id ? "active" : ""}" data-open-item-id="${esc(sib.id)}">
                #${i + 1}: ${esc(sib.variant_label || "FMG #" + sib.fmg_id)}
              </button>`
              )
              .join("")}
          </div>
        </div>
      `;
    }

    const citationString = `${item.name}${item.variant_label ? " [" + item.variant_label + "]" : ""} (Bloodborne FMG #${item.fmg_id ?? "N/A"}):\n"${stripMd(item.caption || item.info || "")}"`;

    const html = `
      <div class="badge-row">
        ${renderDlcBadge(item.dlc)}
        <span class="badge">${esc(item.category)}</span>
        ${item.subcategory ? `<span class="badge">${esc(item.subcategory)}</span>` : ""}
        ${item.fmg_id !== null && item.fmg_id !== undefined ? `<span class="badge badge-fmg">FMG #${esc(item.fmg_id)}</span>` : ""}
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(item.name)}</h2>
      ${item.variant_label ? `<div class="drawer-info-line">${esc(item.variant_label)}</div>` : ""}
      ${item.info && fold(item.info) !== fold(item.caption) ? `<div class="drawer-info-line">${escMd(item.info)}</div>` : ""}
      ${switcherHtml}
      <div class="verbatim-box">
        ${renderParagraphs(item.caption || item.info || "No additional FMG caption text.")}
      </div>
      <div class="badge-row" style="margin-bottom:18px">
        <button type="button" class="btn" id="drawer-copy-citation-btn">
          <svg width="15" height="15"><use href="#icon-copy"></use></svg>
          <span>Copy Formatted Citation</span>
        </button>
        <a href="#items?id=${encodeURIComponent(item.id)}" class="btn" data-close-drawer="1">View in Item Compendium →</a>
      </div>
      ${
        linkedChars.length
          ? `
        <div style="border-top:1px solid var(--border-subtle); padding-top:16px">
          <div class="meta-col-label" style="margin-bottom:10px">LINKED CHARACTER DOSSIERS (${linkedChars.length})</div>
          <div class="chip-group" style="margin-top:0">
            ${linkedChars
              .map(
                (ch) =>
                  `<a href="#characters?id=${encodeURIComponent(ch.id)}" class="figure-chip" data-close-drawer="1">${esc(ch.name)}</a>`
              )
              .join("")}
          </div>
        </div>`
          : ""
      }
    `;

    openDrawerShell(`VERBATIM ITEM RECORD • ${(item.category || "ITEM").toUpperCase()}`, html);

    const bodyEl = document.getElementById("drawer-body");
    const copyBtn = document.getElementById("drawer-copy-citation-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyTextToClipboard(citationString, copyBtn));
    }
    bodyEl.querySelectorAll("[data-open-item-id]").forEach((btn) => {
      btn.addEventListener("click", () => openItemDrawer(btn.dataset.openItemId, quoteHint));
    });
    bodyEl.querySelectorAll("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", () => closeDrawer());
    });
  }

  function openLoadingOriginDrawer(lsOrId) {
    const ls = typeof lsOrId === "string" ? idx.loadingById.get(lsOrId) : lsOrId;
    if (!ls) return;
    const citationString = `${ls.name}${ls.jpn_name ? " (" + ls.jpn_name + ")" : ""} (Bloodborne Menu FMG #${ls.fmg_id ?? "N/A"}):\n"${stripMd(ls.caption || "")}"`;
    const html = `
      <div class="badge-row">
        ${renderDlcBadge(ls.dlc)}
        <span class="badge">${esc(ls.category || "Hunter Creation Origin & Menu Lore")}</span>
        ${ls.fmg_id !== null && ls.fmg_id !== undefined ? `<span class="badge badge-fmg">FMG #${esc(ls.fmg_id)}</span>` : ""}
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(ls.name)}</h2>
      ${ls.jpn_name ? `<div class="drawer-info-line">${esc(ls.jpn_name)}</div>` : ""}
      ${ls.info ? `<div class="drawer-info-line">${escMd(ls.info)}</div>` : ""}
      <div class="verbatim-box">
        ${renderParagraphs(ls.caption || "")}
      </div>
      <div class="badge-row">
        <button type="button" class="btn" id="drawer-copy-origin-btn">
          <svg width="15" height="15"><use href="#icon-copy"></use></svg>
          <span>Copy Formatted Citation</span>
        </button>
      </div>
    `;
    openDrawerShell("VERBATIM MENU & HUNTER ORIGIN RECORD", html);
    const copyBtn = document.getElementById("drawer-copy-origin-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyTextToClipboard(citationString, copyBtn));
    }
  }

  function openSpeakerExcerptDrawer(speaker, quoteHint = "") {
    if (!speaker) return;
    // Match full quote OR individual multi-line clauses split on [.?!;—…]+ (#42 hardening!)
    const fullFold = foldNoPunct(quoteHint);
    const clauses = String(quoteHint || "")
      .split(/[.?!;—…]+/)
      .map((s) => foldNoPunct(s))
      .filter((s) => s.length >= 10);

    const matchedLines = [];
    for (const sec of speaker.sections || []) {
      for (const ln of sec.lines || []) {
        const lf = foldNoPunct(ln.text);
        const isHit =
          (fullFold && (lf.includes(fullFold) || fullFold.includes(lf))) ||
          clauses.some((cl) => lf.includes(cl));
        if (isHit) {
          matchedLines.push({ context: sec.context, line: ln });
        }
      }
    }

    const displayLines =
      matchedLines.length > 0
        ? matchedLines.slice(0, 14)
        : (speaker.sections || [])
            .slice(0, 2)
            .flatMap((sec) => (sec.lines || []).slice(0, 6).map((ln) => ({ context: sec.context, line: ln })));

    const linkedCharIds = (XREF.speaker_to_chars && XREF.speaker_to_chars[speaker.speaker_id]) || [];
    const linkedChars = linkedCharIds.map((cid) => idx.charById.get(cid)).filter(Boolean);

    const html = `
      <div class="badge-row">
        ${renderDlcBadge(speaker.dlc)}
        <span class="badge">${speaker.is_lore_notes ? "Handwritten World Lore Note" : "Verbatim TalkMsg / Subtitle"}</span>
        <span class="badge badge-fmg">${speaker.line_count} Lines</span>
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(speaker.name)}</h2>
      ${speaker.title ? `<div class="drawer-info-line">${esc(speaker.title)}</div>` : ""}
      ${
        quoteHint
          ? `<div class="quote-callout"><div class="quote-callout-text">${formatQuoteHtml(quoteHint)}</div><div class="quote-callout-meta">Cited Primary-Source Passage</div></div>`
          : ""
      }
      <div class="verbatim-box" style="font-family:var(--font-sans); font-size:14.2px">
        ${displayLines
          .map(
            (m) => `
          <div style="padding:8px 0; border-bottom:1px solid var(--border-subtle)">
            <div style="font-size:11px; color:var(--brass); margin-bottom:2px">
              ${esc(m.context)} ${m.line.fmg_id ? `• <span style="font-family:var(--font-mono)">FMG #${esc(m.line.fmg_id)}</span>` : ""}
            </div>
            <div style="color:var(--ivory-bright)">${formatFmgDialogueHtml(m.line.text)}</div>
            ${m.line.notes ? `<div style="font-size:11.5px; color:var(--eldritch-teal); margin-top:2px">${esc(m.line.notes)}</div>` : ""}
          </div>`
          )
          .join("")}
      </div>
      <div class="badge-row" style="margin-bottom:18px">
        <a href="#dialogue?speaker=${encodeURIComponent(speaker.speaker_id)}" class="btn btn-primary" data-close-drawer="1">
          Open Full Speaker Transcript (${speaker.line_count} Lines) →
        </a>
      </div>
      ${
        linkedChars.length
          ? `
        <div style="border-top:1px solid var(--border-subtle); padding-top:16px">
          <div class="meta-col-label" style="margin-bottom:10px">LINKED CHARACTER DOSSIER</div>
          <div class="chip-group" style="margin-top:0">
            ${linkedChars
              .map(
                (ch) =>
                  `<a href="#characters?id=${encodeURIComponent(ch.id)}" class="figure-chip" data-close-drawer="1">${esc(ch.name)}</a>`
              )
              .join("")}
          </div>
        </div>`
          : ""
      }
    `;

    openDrawerShell("VERBATIM DIALOGUE & LORE NOTE ARCHIVE", html);
    document.getElementById("drawer-body").querySelectorAll("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", () => closeDrawer());
    });
  }

  function openGreatOneDrawer(god) {
    if (!god) return;
    const matchingChar = idx.charById.get(god.id) || resolveCharacterByName(god.name);
    const html = `
      <div class="badge-row">
        ${renderDlcBadge(god.dlc)}
        <span class="badge badge-both">Great One / Eldritch Force</span>
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(god.name)}</h2>
      ${god.domain ? `<div class="drawer-info-line">Domain: ${esc(god.domain)}</div>` : ""}
      <div class="verbatim-box prose">
        ${renderParagraphs(god.deep_lore || "")}
      </div>
      <div class="badge-row">
        ${
          matchingChar
            ? `<a href="#characters?id=${encodeURIComponent(matchingChar.id)}" class="btn btn-primary" data-close-drawer="1">Open Full Character Dossier →</a>`
            : ""
        }
        <a href="#world?tab=gods&id=${encodeURIComponent(god.id)}" class="btn" data-close-drawer="1">View in World &amp; Cosmology →</a>
      </div>
    `;
    openDrawerShell("ELDRITCH COSMOLOGY • GREAT ONE", html);
    document.getElementById("drawer-body").querySelectorAll("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", () => closeDrawer());
    });
  }

  function openCitationDrawer(cite) {
    if (!cite) return;
    const cType = fold(cite.type || "");
    const source = String(cite.source || "").trim();
    const quote = String(cite.quote || "").trim();

    // 1. Try item resolution first if type === "item" or matches item name
    if (cType === "item" || (!cType.includes("dialogue") && !cType.includes("note"))) {
      const { active } = resolveItemCandidates(source, quote);
      if (active) {
        openItemDrawer(active, quote);
        return;
      }
    }

    // 2. Try speaker / Handwritten World Lore Note resolution
    const sf = fold(source);
    let bestSpeaker = null;
    for (const sp of DIALOGUE.speakers || []) {
      const spf = fold(sp.name);
      if (sp.speaker_id === sf || spf === sf || spf.includes(sf) || sf.includes(spf)) {
        bestSpeaker = sp;
        break;
      }
      if ((sf.includes("note") || cType.includes("note")) && sp.is_lore_notes) {
        bestSpeaker = sp;
      }
    }

    // Scan speakers by verbatim quote clause if speaker name was descriptive (e.g. "Lecture Building Lore Note")
    if (quote) {
      const clauses = quote
        .split(/[.?!;—…]+/)
        .map((s) => foldNoPunct(s))
        .filter((s) => s.length >= 10);
      const qf = foldNoPunct(quote);
      for (const sp of DIALOGUE.speakers || []) {
        let hit = false;
        for (const sec of sp.sections || []) {
          for (const ln of sec.lines || []) {
            const lf = foldNoPunct(ln.text);
            if ((qf && lf.includes(qf)) || clauses.some((cl) => lf.includes(cl))) {
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
        if (hit) {
          bestSpeaker = sp;
          break;
        }
      }
    }

    if (bestSpeaker) {
      openSpeakerExcerptDrawer(bestSpeaker, quote);
      return;
    }

    // 3. Fallback: try item match even if labeled dialogue/note, or render standalone verbatim citation card
    const { active: fallbackItem } = resolveItemCandidates(source, quote);
    if (fallbackItem) {
      openItemDrawer(fallbackItem, quote);
      return;
    }

    const fallbackHtml = `
      <div class="badge-row">
        <span class="badge badge-crimson">${esc((cite.type || "Primary Source").toUpperCase())}</span>
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(source || "Primary Source Citation")}</h2>
      <div class="verbatim-box">
        ${renderParagraphs(quote || "Verbatim source reference.")}
      </div>
    `;
    openDrawerShell("VERBATIM PRIMARY CITATION", fallbackHtml);
  }

  // Shared chip HTML builders
  function renderCitationChips(citations) {
    if (!citations || !citations.length) return "";
    return `
      <div class="chip-group">
        <span class="chip-group-label">Primary Citations:</span>
        ${citations
          .map((c, i) => {
            const tLabel = (c.type || "SOURCE").toUpperCase();
            return `<button type="button" class="cite-chip" data-cite-idx="${i}" data-cite-type="${esc(c.type || "")}" data-cite-source="${esc(c.source || "")}" data-cite-quote="${esc(c.quote || "")}">
              <span class="cite-chip-type">${esc(tLabel)}</span>
              <span>${esc(c.source || "Source")}</span>
            </button>`;
          })
          .join("")}
      </div>
    `;
  }

  function renderFigureChips(figures, label = "Key Figures:") {
    if (!figures || !figures.length) return "";
    return `
      <div class="chip-group">
        <span class="chip-group-label">${esc(label)}</span>
        ${figures
          .map((f) => {
            const fFold = fold(f);
            const noParen = String(f || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
            const exactFac = resolveFactionByName(f) || resolveFactionByName(noParen);
            const hasExactPrimaryChar = (CHARS.characters || []).some((c) => fold(c.name) === fFold);
            if (exactFac && !hasExactPrimaryChar) {
              return `<a href="#world?tab=factions&id=${encodeURIComponent(exactFac.id)}" class="figure-chip">${esc(f)}</a>`;
            }
            const ch = resolveCharacterByName(f);
            if (ch) {
              return `<a href="#characters?id=${encodeURIComponent(ch.id)}" class="figure-chip">${esc(f)}</a>`;
            }
            if (exactFac) {
              return `<a href="#world?tab=factions&id=${encodeURIComponent(exactFac.id)}" class="figure-chip">${esc(f)}</a>`;
            }
            return `<button type="button" class="figure-chip" data-search-jump="${esc(f)}">${esc(f)}</button>`;
          })
          .join("")}
      </div>
    `;
  }

  function bindInteractiveChips(container) {
    container.querySelectorAll(".cite-chip").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCitationDrawer({
          type: btn.dataset.citeType,
          source: btn.dataset.citeSource,
          quote: btn.dataset.citeQuote,
        });
      });
    });
    container.querySelectorAll("[data-search-jump]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        window.location.hash = `#search?q=${encodeURIComponent(btn.dataset.searchJump)}`;
      });
    });
    container.querySelectorAll("[data-open-item]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const { active } = resolveItemCandidates(btn.dataset.openItem);
        if (active) openItemDrawer(active);
        else window.location.hash = `#search?q=${encodeURIComponent(btn.dataset.openItem)}`;
      });
    });
  }

  // -------------------------------------------------------------------------
  // 7. View Renderers (All 10 Canonical Hash-Routed Views)
  // -------------------------------------------------------------------------

  // VIEW 1: #overview
  function renderOverview(container) {
    const ov = STORY.overview || {};
    const totalChars = (CHARS.characters || []).length;
    const totalItems = (ITEMS.items || []).length;
    const totalLoad = (ITEMS.loading_screens || []).length;
    const totalLines = (DIALOGUE.meta && DIALOGUE.meta.total_lines) || 0;
    const totalSpeakers = (DIALOGUE.speakers || []).length;
    const totalEras = (STORY.eras || []).length;
    const totalChapters = (STORY.meta && STORY.meta.chapter_count) || 0;
    const totalMysteries = (STORY.mysteries_resolved || []).length;
    const totalEndings = (ENDINGS.endings || []).length;
    const lineageNodes = ((WORLD.lineage_graph && WORLD.lineage_graph.nodes) || []).length;
    const lineageEdges = ((WORLD.lineage_graph && WORLD.lineage_graph.edges) || []).length;

    const introParagraphs = String(ov.introduction || "")
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const introPreview = introParagraphs[0] || "Assemble every scattered Caryll rune, Trick Weapon inscription, Handwritten World Lore Note, and nightmare whisper across Yharnam, Byrgenwerth, the Pthumerian Labyrinth, and The Old Hunters.";

    // Gather the 4 distinct One Third of Umbilical Cords for immediate museum showcase
    const umbilicalCords =
      idx.itemsByNameFold.get("one third of umbilical cord") ||
      (ITEMS.items || []).filter((it) => fold(it.name).includes("umbilical cord"));

    // Featured Spotlight Characters
    const spotlightIds = ["gehrman", "lady_maria", "laurence", "master_willem", "ludwig", "mother_kos"];
    const spotlightChars = spotlightIds.map((id) => idx.charById.get(id)).filter(Boolean);

    container.innerHTML = `
      <section class="hero-card">
        <svg class="hero-watermark" aria-hidden="true"><use href="#icon-blood-moon-eclipse"></use></svg>
        <div class="hero-content">
          <div class="section-kicker">COMPLETE PRIMARY-SOURCE ARCHIVE • BASE GAME &amp; THE OLD HUNTERS</div>
          <h1 class="hero-title">${escMd(ov.title || "The Paleblood Codex: Complete History of Yharnam, Byrgenwerth & The Old Hunters")}</h1>
          ${renderEpigraphHtml(ov)}
          <div class="hero-intro">${escMd(introPreview)}</div>
          <div class="hero-actions">
            <a href="#story" class="btn btn-primary">
              <svg width="15" height="15"><use href="#icon-story"></use></svg>
              <span>Begin Chronological Story</span>
            </a>
            <a href="#characters" class="btn">
              <svg width="15" height="15"><use href="#icon-characters"></use></svg>
              <span>Explore ${totalChars} Character Dossiers</span>
            </a>
            <a href="#lineage" class="btn">
              <svg width="15" height="15"><use href="#icon-lineage"></use></svg>
              <span>Interactive Lineage Graph</span>
            </a>
            <a href="#search" class="btn btn-crimson">
              <svg width="15" height="15"><use href="#icon-search"></use></svg>
              <span>Search Full Corpus (Ctrl+K)</span>
            </a>
          </div>
        </div>
      </section>

      <section class="metrics-grid" aria-label="Archive Corpus Metrics">
        <div class="metric-card" data-nav="#story">
          <div class="metric-value">${totalEras} Eras</div>
          <div class="metric-label">Chronological History</div>
          <div class="metric-sub">${totalChapters} Chapters • ${totalMysteries} Mysteries Solved</div>
        </div>
        <div class="metric-card" data-nav="#characters">
          <div class="metric-value">${totalChars.toLocaleString()}</div>
          <div class="metric-label">Character Dossiers</div>
          <div class="metric-sub">Great Ones, Byrgenwerth, Hunters &amp; DLC</div>
        </div>
        <div class="metric-card" data-nav="#items">
          <div class="metric-value">${(totalItems + totalLoad).toLocaleString()}</div>
          <div class="metric-label">Verbatim Item Records</div>
          <div class="metric-sub">${(ITEMS.meta && ITEMS.meta.base_count) || 0} Base • ${(ITEMS.meta && ITEMS.meta.dlc_count) || 0} Old Hunters${totalLoad ? " • " + totalLoad + " Load" : ""}</div>
        </div>
        <div class="metric-card" data-nav="#dialogue">
          <div class="metric-value">${totalLines.toLocaleString()}</div>
          <div class="metric-label">Dialogue &amp; Lore Notes</div>
          <div class="metric-sub">${totalSpeakers} Speakers &amp; Handwritten Note Archives</div>
        </div>
        <div class="metric-card" data-nav="#endings">
          <div class="metric-value">${totalEndings}</div>
          <div class="metric-label">Endings &amp; Conclusions</div>
          <div class="metric-sub">Sunrise, Wishes, Childhood &amp; Kos Finale</div>
        </div>
        <div class="metric-card" data-nav="#lineage">
          <div class="metric-value">${lineageNodes}</div>
          <div class="metric-label">Lineage Nodes Mapped</div>
          <div class="metric-sub">${lineageEdges} Institutional, Blood &amp; Eldritch Bonds</div>
        </div>
      </section>

      ${
        introParagraphs.length > 1
          ? `
        <details class="essay-accordion">
          <summary>Read Full Historiographical Introduction &amp; Methodological Essay</summary>
          <div class="essay-accordion-body prose" style="padding-top:16px">
            ${renderParagraphs(ov.introduction)}
          </div>
        </details>`
          : ""
      }

      ${
        ov.dlc_scope_note
          ? `
        <section class="scope-callout">
          <div class="section-kicker" style="color:var(--crimson-bright)">CANONICAL SCOPE &amp; CONTINUITY NOTE</div>
          <div class="prose">${renderParagraphs(ov.dlc_scope_note)}</div>
        </section>`
          : ""
      }

      ${
        umbilicalCords.length > 0
          ? `
        <section style="margin-bottom:28px">
          <div class="section-kicker">PRIMARY-SOURCE ARTIFACT SHOWCASE • FOUR DISTINCT FMG RECORDS</div>
          <h2 class="page-title" style="font-size:23px">The Four One Third of Umbilical Cords</h2>
          <p class="page-lead" style="margin-bottom:14px">Every distinct <em>One Third of Umbilical Cord</em> in Bloodborne's <code>GoodsCaption.fmg</code> carries its own unique lore inscription documenting a separate Great One surrogate tragedy. Click any cord to inspect its unabridged verbatim FMG record.</p>
          <div class="card-grid" style="grid-template-columns: repeat(${Math.min(4, umbilicalCords.length)}, minmax(0, 1fr))">
            ${umbilicalCords
              .map(
                (cord) => `
              <article class="entity-card" data-inspect-item-id="${esc(cord.id)}">
                <div>
                  <div class="badge-row">
                    <span class="badge badge-crimson">Third Cord</span>
                    ${cord.fmg_id ? `<span class="badge badge-fmg">#${esc(cord.fmg_id)}</span>` : ""}
                  </div>
                  <h3 class="entity-card-title" style="font-size:16.5px">${esc(cord.name)}</h3>
                  <div class="entity-card-sub">${esc(cord.variant_label || "Unique FMG Variant")}</div>
                  <div class="entity-card-excerpt">${escMd(cord.caption || "")}</div>
                </div>
                <div class="entity-card-footer">
                  <span>GoodsCaption.fmg</span>
                  <span style="color:var(--brass)">Inspect Record →</span>
                </div>
              </article>`
              )
              .join("")}
          </div>
        </section>`
          : ""
      }

      ${
        spotlightChars.length > 0
          ? `
        <section>
          <div class="section-kicker">FEATURED DRAMATIS PERSONAE</div>
          <h2 class="page-title" style="font-size:23px">Architects of Byrgenwerth, the Healing Church &amp; the Nightmare</h2>
          <div class="card-grid" style="margin-top:14px">
            ${spotlightChars.map((ch) => renderCharacterDirectoryCard(ch)).join("")}
          </div>
        </section>`
          : ""
      }
    `;

    container.querySelectorAll("[data-nav]").forEach((el) => {
      el.addEventListener("click", () => {
        window.location.hash = el.dataset.nav;
      });
    });
    container.querySelectorAll("[data-inspect-item-id]").forEach((el) => {
      el.addEventListener("click", () => openItemDrawer(el.dataset.inspectItemId));
    });
    container.querySelectorAll("[data-char-id]").forEach((el) => {
      el.addEventListener("click", () => {
        window.location.hash = `#characters?id=${encodeURIComponent(el.dataset.charId)}`;
      });
    });
  }

  // VIEW 2: #story
  function renderStory(container, params) {
    const allEras = (STORY.eras || []).filter((e) => dlcMatches(e.dlc, state.globalDlc));
    const eras = allEras.length ? allEras : STORY.eras || [];
    if (!eras.length) {
      container.innerHTML = `<div class="empty-state-card"><h2>No Chronicle Eras Loaded</h2></div>`;
      return;
    }

    const reqEra = params.get("era") || state.storyEraId;
    const activeEra = eras.find((e) => e.id === reqEra) || eras[0];
    state.storyEraId = activeEra.id;
    const activeIdx = eras.indexOf(activeEra);
    const prevEra = activeIdx > 0 ? eras[activeIdx - 1] : null;
    const nextEra = activeIdx < eras.length - 1 ? eras[activeIdx + 1] : null;

    container.innerHTML = `
      <div class="section-kicker">CHRONOLOGICAL MASTER CHRONICLE</div>
      <h1 class="page-title">The Complete Story of Bloodborne &amp; The Old Hunters</h1>
      <p class="page-lead">Select any Era along the timeline rail below. Click any antique-brass citation chip or figure pill to inspect the exact verbatim FMG item description, spoken dialogue line, Handwritten World Lore Note, or character dossier.</p>

      <div class="era-rail" role="tablist">
        ${eras
          .map(
            (e) => `
          <button type="button" class="era-tab ${e.id === activeEra.id ? "active" : ""}" data-era-select="${esc(e.id)}">
            <div class="era-tab-kicker">${esc(e.label)}</div>
            <div class="era-tab-title">${esc(e.title)}</div>
          </button>`
          )
          .join("")}
      </div>

      <div class="story-grid">
        <div>
          <article class="era-header-card">
            <div class="badge-row" style="margin-bottom:8px">
              <span class="section-kicker" style="margin:0">${esc(activeEra.label)} OF ${eras.length}</span>
              ${renderDlcBadge(activeEra.dlc)}
            </div>
            <h2 class="page-title" style="font-size:28px; margin-bottom:6px">${escMd(activeEra.title)}</h2>
            ${activeEra.subtitle ? `<div class="era-subtitle">${escMd(activeEra.subtitle)}</div>` : ""}
            <div class="prose">${renderParagraphs(activeEra.summary)}</div>
            ${
              activeEra.milestones && activeEra.milestones.length
                ? `
              <div class="milestones-box">
                <h4>MILESTONE EVENTS OF ${esc(activeEra.label)}</h4>
                ${activeEra.milestones
                  .map(
                    (m) =>
                      `<div class="milestone-item">${m.title ? `<strong>${escMd(m.title)}</strong> — ` : ""}${escMd(m.summary)}</div>`
                  )
                  .join("")}
              </div>`
                : ""
            }
          </article>

          ${(activeEra.chapters || [])
            .filter((chp) => dlcMatches(chp.dlc, state.globalDlc))
            .map(
              (chp, idxNum) => `
            <article class="chapter-card" id="chapter-${esc(chp.id)}">
              <div class="badge-row">
                <span class="badge badge-crimson">Chapter ${esc(chp.number || idxNum + 1)}</span>
                ${renderDlcBadge(chp.dlc)}
              </div>
              <h3 class="chapter-title">${escMd(chp.title)}</h3>
              ${chp.subtitle ? `<div class="era-subtitle" style="font-size:14.5px">${escMd(chp.subtitle)}</div>` : ""}
              ${chp.summary ? `<div class="quote-callout"><div class="quote-callout-text" style="font-size:14.3px">${escMd(chp.summary)}</div></div>` : ""}
              <div class="prose">${renderParagraphs(chp.body)}</div>
              ${renderFigureChips(chp.key_figures)}
              ${renderCitationChips(chp.citations)}
            </article>`
            )
            .join("")}

          <div style="display:flex; justify-content:space-between; gap:12px; margin-top:16px">
            ${
              prevEra
                ? `<button type="button" class="btn" data-era-select="${esc(prevEra.id)}">← ${esc(prevEra.label)}: ${esc(prevEra.title)}</button>`
                : `<span></span>`
            }
            ${
              nextEra
                ? `<button type="button" class="btn btn-primary" data-era-select="${esc(nextEra.id)}">${esc(nextEra.label)}: ${esc(nextEra.title)} →</button>`
                : `<a href="#mysteries" class="btn btn-primary">Explore Central Mysteries Resolved →</a>`
            }
          </div>
        </div>

        <aside class="story-toc">
          <div class="story-toc-title">${esc(activeEra.label)} CHAPTERS</div>
          ${(activeEra.chapters || [])
            .map(
              (chp, i) => `
            <a class="toc-link" data-scroll-chapter="chapter-${esc(chp.id)}">
              ${i + 1}. Chapter ${esc(chp.number)} — ${esc(chp.title)}
            </a>`
            )
            .join("")}
          <div style="border-top:1px solid var(--border-subtle); margin-top:14px; padding-top:14px">
            <a href="#mysteries" class="btn" style="width:100%; justify-content:center">
              Central Mysteries (${(STORY.mysteries_resolved || []).length})
            </a>
          </div>
        </aside>
      </div>
    `;

    bindInteractiveChips(container);

    container.querySelectorAll("[data-era-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.storyEraId = btn.dataset.eraSelect;
        window.location.hash = `#story?era=${encodeURIComponent(btn.dataset.eraSelect)}`;
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    container.querySelectorAll("[data-scroll-chapter]").forEach((link) => {
      link.addEventListener("click", () => {
        const target = document.getElementById(link.dataset.scrollChapter);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    const targetChapter = params.get("chapter");
    if (targetChapter) {
      setTimeout(() => {
        const el = document.getElementById(`chapter-${targetChapter}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  }

  // VIEW 3: #mysteries
  function renderMysteries(container, params) {
    const mysteries = (STORY.mysteries_resolved || []).filter((m) => dlcMatches(m.dlc, state.globalDlc));
    container.innerHTML = `
      <div class="section-kicker">INVESTIGATIVE HISTORIOGRAPHY • PRIMARY-SOURCE PROOFS</div>
      <h1 class="page-title">Ten Central Mysteries of Bloodborne Resolved</h1>
      <p class="page-lead">Scholarly syntheses uniting English and Japanese FMG item descriptions, Lecture Building &amp; Byrgenwerth Handwritten World Lore Notes, and nightmare dialogue to resolve Bloodborne's deepest cosmological questions.</p>

      <div class="filter-toolbar">
        ${mysteries
          .map(
            (m) =>
              `<button type="button" class="pill-btn" data-scroll-mystery="mystery-${esc(m.id)}">#${m.number}: ${esc(m.title.split(":")[0].split("(")[0].trim())}</button>`
          )
          .join("")}
      </div>

      ${mysteries
        .map(
          (m) => `
        <article class="mystery-card" id="mystery-${esc(m.id)}">
          <div class="badge-row">
            <span class="badge badge-crimson">Mystery #${esc(m.number)}</span>
            ${renderDlcBadge(m.dlc)}
          </div>
          <h2 class="chapter-title" style="font-size:25px">${escMd(m.title)}</h2>
          ${
            m.question
              ? `<div class="quote-callout"><div class="quote-callout-meta" style="margin:0 0 4px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em">Central Question</div><div class="quote-callout-text">${escMd(m.question)}</div></div>`
              : ""
          }
          <div class="prose">${renderParagraphs(m.answer)}</div>
          ${renderFigureChips(m.key_figures)}
          ${renderCitationChips(m.citations)}
        </article>`
        )
        .join("")}
    `;

    bindInteractiveChips(container);
    container.querySelectorAll("[data-scroll-mystery]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const el = document.getElementById(btn.dataset.scrollMystery);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    const targetId = params.get("id");
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(`mystery-${targetId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  }

  // VIEW 4: #characters (Directory & Standalone Dossier)
  function renderCharacterDirectoryCard(ch) {
    const itemCount = ((XREF.char_to_items && XREF.char_to_items[ch.id]) || []).length;
    const spIds = (XREF.char_to_speakers && XREF.char_to_speakers[ch.id]) || [];
    let lineCount = 0;
    for (const sid of spIds) {
      const sp = idx.speakerById.get(sid);
      if (sp) lineCount += sp.line_count || 0;
    }
    return `
      <article class="entity-card" data-char-id="${esc(ch.id)}">
        <div>
          <div class="badge-row">
            ${renderDlcBadge(ch.dlc)}
            <span class="badge">${esc(ch.category)}</span>
          </div>
          <h3 class="entity-card-title">${esc(ch.name)}</h3>
          <div class="entity-card-sub">${esc((ch.affiliations && ch.affiliations[0]) || (ch.aliases && ch.aliases[0]) || "")}</div>
          <div class="entity-card-excerpt">${escMd(ch.summary || "")}</div>
        </div>
        <div class="entity-card-footer">
          <span>${itemCount} Items${lineCount ? " • " + lineCount + " Lines" : ""}</span>
          <span style="color:var(--brass)">Open Dossier →</span>
        </div>
      </article>
    `;
  }

  function renderCharacterDossier(container, ch, initialTab) {
    let activeTab = initialTab || state.charDossierTab || "bio";
    const linkedItemIds = (XREF.char_to_items && XREF.char_to_items[ch.id]) || [];
    const linkedItems = linkedItemIds.map((id) => idx.itemById.get(id)).filter(Boolean);
    const linkedSpeakerIds = (XREF.char_to_speakers && XREF.char_to_speakers[ch.id]) || [];
    const linkedSpeakers = linkedSpeakerIds.map((id) => idx.speakerById.get(id)).filter(Boolean);
    const totalDialogueLines = linkedSpeakers.reduce((acc, s) => acc + (s.line_count || 0), 0);

    const storyRefs = (XREF.char_to_story && XREF.char_to_story[ch.id]) || [];
    const mysteryRefs = ((XREF.char_to_mysteries && XREF.char_to_mysteries[ch.id]) || [])
      .map((id) => idx.mysteryById.get(id))
      .filter(Boolean);
    const endingRefs = ((XREF.char_to_endings && XREF.char_to_endings[ch.id]) || [])
      .map((id) => idx.endingById.get(id))
      .filter(Boolean);
    const totalStoryRefs = storyRefs.length + mysteryRefs.length + endingRefs.length;

    const inLineage = ((WORLD.lineage_graph && WORLD.lineage_graph.nodes) || []).some((n) => n.id === ch.id);

    const draw = () => {
      let tabBody = "";
      if (activeTab === "bio") {
        tabBody = `
          ${(ch.biography || [])
            .map(
              (sec, i) => `
            <article class="dossier-card">
              <div class="section-kicker">SECTION ${i + 1}</div>
              <h3 class="chapter-title">${escMd(sec.heading)}</h3>
              <div class="prose">${renderParagraphs(sec.body)}</div>
            </article>`
            )
            .join("")}
          ${
            ch.iconic_quotes && ch.iconic_quotes.length
              ? `
            <article class="dossier-card">
              <div class="section-kicker">VERBATIM PRIMARY QUOTATIONS</div>
              ${ch.iconic_quotes
                .map(
                  (q) => `
                <div class="quote-callout">
                  <div class="quote-callout-text">${formatQuoteHtml(q.quote)}</div>
                  <div class="quote-callout-meta">— ${esc(q.speaker || ch.name)}${q.context ? ` (${esc(q.context)})` : ""}</div>
                </div>`
                )
                .join("")}
            </article>`
              : ""
          }
        `;
      } else if (activeTab === "quest") {
        tabBody = `
          <article class="dossier-card">
            <div class="section-kicker">ENCOUNTER, QUESTLINE &amp; NARRATIVE RESOLUTION</div>
            <h3 class="chapter-title">In-Game Encounter &amp; Quest Chronicle</h3>
            <div class="prose">${renderParagraphs(ch.quest_or_encounter || "Detailed in biography sections.")}</div>
            ${
              ch.associated_items && ch.associated_items.length
                ? `
              <div class="chip-group" style="margin-top:18px">
                <span class="chip-group-label">Canonical Relics &amp; Drops:</span>
                ${ch.associated_items
                  .map((nm) => `<button type="button" class="cite-chip" data-open-assoc-item="${esc(nm)}"><span class="cite-chip-type">ITEM</span><span>${esc(nm)}</span></button>`)
                  .join("")}
              </div>`
                : ""
            }
          </article>
        `;
      } else if (activeTab === "dialogue") {
        if (!linkedSpeakers.length) {
          tabBody = `
            <div class="empty-state-card">
              <h3>No Direct Spoken TalkMsg Block Attributed</h3>
              <p>${esc(ch.name)} is witnessed primarily through verbatim item inscriptions, Handwritten World Lore Notes, and silent in-game encounters rather than spoken NPC dialogue.</p>
            </div>`;
        } else {
          tabBody = linkedSpeakers
            .map(
              (sp) => `
            <article class="dossier-card">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px">
                <div>
                  <div class="badge-row">${renderDlcBadge(sp.dlc)} <span class="badge badge-fmg">${sp.line_count} Verbatim Lines</span></div>
                  <h3 class="chapter-title" style="margin-bottom:4px">${esc(sp.name)}</h3>
                  ${sp.title ? `<div style="color:var(--brass); font-size:13px">${esc(sp.title)}</div>` : ""}
                </div>
                <a href="#dialogue?speaker=${encodeURIComponent(sp.speaker_id)}" class="btn">Open in Dialogue Archive →</a>
              </div>
              ${(sp.sections || [])
                .map(
                  (sec) => `
                <div class="dialogue-section-card">
                  <div class="dialogue-section-head">
                    <span>${esc(sec.context)}</span>
                    <span class="badge badge-fmg">${(sec.lines || []).length} lines</span>
                  </div>
                  ${(sec.lines || [])
                    .map(
                      (ln) => `
                    <div class="dialogue-line-row">
                      <span class="dialogue-line-id">${ln.fmg_id ? "#" + esc(ln.fmg_id) : "—"}</span>
                      <div class="dialogue-line-text">${formatFmgDialogueHtml(ln.text)}${ln.notes ? `<span class="dialogue-line-notes">${esc(ln.notes)}</span>` : ""}</div>
                      <button type="button" class="copy-mini-btn" data-copy-text="${esc(`${sp.name} (#${ln.fmg_id || ""}): "${ln.text}"`)}">Copy</button>
                    </div>`
                    )
                    .join("")}
                </div>`
                )
                .join("")}
            </article>`
            )
            .join("");
        }
      } else if (activeTab === "items") {
        if (!linkedItems.length) {
          tabBody = `<div class="empty-state-card"><h3>No Linked Item Records</h3></div>`;
        } else {
          tabBody = `
            <div class="card-grid">
              ${linkedItems.map((it) => renderItemCard(it)).join("")}
            </div>`;
        }
      } else if (activeTab === "story") {
        tabBody = `
          <article class="dossier-card">
            <div class="section-kicker">CHRONICLE &amp; ENDING APPEARANCES</div>
            <h3 class="chapter-title">Historical Eras, Central Mysteries &amp; Endings</h3>
            ${
              storyRefs.length
                ? `<div style="margin-bottom:18px"><div class="meta-col-label" style="margin-bottom:8px">CHRONOLOGICAL CHAPTERS (${storyRefs.length})</div>
                  <div class="chip-group" style="margin-top:0">
                    ${storyRefs
                      .map(
                        (sr) =>
                          `<a href="#story?era=${encodeURIComponent(sr.era_id)}&chapter=${encodeURIComponent(sr.chapter_id)}" class="figure-chip">${esc(sr.era_label)} • Ch. ${esc(sr.chapter_number)}: ${esc(sr.chapter_title)}</a>`
                      )
                      .join("")}
                  </div></div>`
                : ""
            }
            ${
              mysteryRefs.length
                ? `<div style="margin-bottom:18px"><div class="meta-col-label" style="margin-bottom:8px">CENTRAL MYSTERIES RESOLVED (${mysteryRefs.length})</div>
                  <div class="chip-group" style="margin-top:0">
                    ${mysteryRefs
                      .map((m) => `<a href="#mysteries?id=${encodeURIComponent(m.id)}" class="cite-chip"><span class="cite-chip-type">MYSTERY</span><span>${esc(m.title)}</span></a>`)
                      .join("")}
                  </div></div>`
                : ""
            }
            ${
              endingRefs.length
                ? `<div><div class="meta-col-label" style="margin-bottom:8px">ENDINGS &amp; CONCLUSIONS (${endingRefs.length})</div>
                  <div class="chip-group" style="margin-top:0">
                    ${endingRefs
                      .map((e) => `<a href="#endings?id=${encodeURIComponent(e.id)}" class="cite-chip"><span class="cite-chip-type">ENDING</span><span>${esc(e.name)}</span></a>`)
                      .join("")}
                  </div></div>`
                : ""
            }
            ${!totalStoryRefs ? `<p style="color:var(--silver-muted)">Browse the chronological story for overarching era context.</p>` : ""}
          </article>`;
      }

      container.innerHTML = `
        <div class="dossier-topbar">
          <a href="#characters" class="btn">← All Characters</a>
          ${
            inLineage
              ? `<a href="#lineage?focus=${encodeURIComponent(ch.id)}" class="btn">
                  <svg width="15" height="15"><use href="#icon-lineage"></use></svg>
                  <span>Locate in Lineage Graph</span>
                </a>`
              : ""
          }
        </div>

        <section class="dossier-card">
          <div class="badge-row">
            ${renderDlcBadge(ch.dlc)}
            <span class="badge">${esc(ch.category)}</span>
          </div>
          <h1 class="page-title" style="margin-top:10px; margin-bottom:4px">${esc(ch.name)}</h1>
          ${
            ch.aliases && ch.aliases.length
              ? `<div class="dossier-aliases">Also known as: ${esc(ch.aliases.join(" • "))}</div>`
              : ""
          }
          <div class="prose">${renderParagraphs(ch.summary)}</div>

          <div class="dossier-meta-grid">
            <div>
              <div class="meta-col-label">LINEAGE &amp; NATURE</div>
              <div class="meta-col-val">${escMd(ch.lineage || "Recorded in historical dossier")}</div>
            </div>
            <div>
              <div class="meta-col-label">AFFILIATIONS &amp; ORDERS</div>
              <div class="meta-col-val">${esc((ch.affiliations || []).join(", ") || "Independent")}</div>
            </div>
            <div>
              <div class="meta-col-label">KEY LOCATIONS</div>
              <div class="meta-col-val">${esc((ch.locations || []).join(", ") || "Yharnam / Nightmare")}</div>
            </div>
          </div>
        </section>

        <div class="subtab-bar" role="tablist">
          <button type="button" class="subtab-btn ${activeTab === "bio" ? "active" : ""}" data-dossier-tab="bio">
            Lore Biography (${(ch.biography || []).length})
          </button>
          <button type="button" class="subtab-btn ${activeTab === "quest" ? "active" : ""}" data-dossier-tab="quest">
            Questline &amp; Encounter
          </button>
          <button type="button" class="subtab-btn ${activeTab === "dialogue" ? "active" : ""}" data-dossier-tab="dialogue">
            Verbatim Dialogue (${totalDialogueLines})
          </button>
          <button type="button" class="subtab-btn ${activeTab === "items" ? "active" : ""}" data-dossier-tab="items">
            Linked Items (${linkedItems.length})
          </button>
          <button type="button" class="subtab-btn ${activeTab === "story" ? "active" : ""}" data-dossier-tab="story">
            Story &amp; Endings (${totalStoryRefs})
          </button>
        </div>

        <div id="dossier-tab-panel">${tabBody}</div>
      `;

      container.querySelectorAll("[data-dossier-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeTab = btn.dataset.dossierTab;
          state.charDossierTab = activeTab;
          draw();
        });
      });
      container.querySelectorAll("[data-inspect-item-id]").forEach((card) => {
        card.addEventListener("click", () => openItemDrawer(card.dataset.inspectItemId));
      });
      container.querySelectorAll("[data-open-assoc-item]").forEach((btn) => {
        btn.addEventListener("click", () => {
          // Prefer specific linked variant for this character when multiple items share a name!
          const targetFold = fold(btn.dataset.openAssocItem);
          const specific = linkedItems.find((it) => fold(it.name) === targetFold);
          if (specific) openItemDrawer(specific);
          else {
            const { active } = resolveItemCandidates(btn.dataset.openAssocItem);
            if (active) openItemDrawer(active);
          }
        });
      });
      container.querySelectorAll("[data-copy-text]").forEach((btn) => {
        btn.addEventListener("click", () => copyTextToClipboard(btn.dataset.copyText, btn));
      });
    };

    draw();
  }

  function renderCharacters(container, params) {
    const charId = params.get("id");
    if (charId && idx.charById.has(charId)) {
      const ch = idx.charById.get(charId);
      setBreadcrumb(`Characters / ${ch.name}`);
      renderCharacterDossier(container, ch, params.get("tab") || "bio");
      return;
    }

    const allChars = CHARS.characters || [];
    const categories = Array.from(new Set(allChars.map((c) => c.category).filter(Boolean)));
    const effectiveDlc = state.charFilter.dlc !== "All" ? state.charFilter.dlc : state.globalDlc;

    container.innerHTML = `
      <div class="section-kicker">DRAMATIS PERSONAE • GREAT ONES, BYRGENWERTH, HEALING CHURCH &amp; HUNTERS</div>
      <h1 class="page-title">Complete Character &amp; Entity Encyclopedia</h1>
      <p class="page-lead">Exhaustive primary-source biographies, encounter chronicles, linked FMG item descriptions, and attributed verbatim dialogue across every Great One, Byrgenwerth scholar, Healing Church patriarch, Hunter, survivor, summon, and boss.</p>

      <div class="filter-toolbar">
        <button type="button" class="pill-btn ${effectiveDlc === "All" ? "active" : ""}" data-char-dlc="All">All (${allChars.length})</button>
        <button type="button" class="pill-btn ${effectiveDlc === "Base Game" ? "active" : ""}" data-char-dlc="Base Game">Base Game</button>
        <button type="button" class="pill-btn ${effectiveDlc === "The Old Hunters" ? "active-dlc" : ""}" data-char-dlc="The Old Hunters">The Old Hunters</button>

        <select class="filter-select" id="char-cat-select" aria-label="Filter by Character Category">
          <option value="All">All Categories (${categories.length})</option>
          ${categories.map((cat) => `<option value="${esc(cat)}" ${state.charFilter.category === cat ? "selected" : ""}>${esc(cat)}</option>`).join("")}
        </select>

        <select class="filter-select" id="char-sort-select" aria-label="Sort Characters">
          <option value="canonical" ${state.charFilter.sort === "canonical" ? "selected" : ""}>Sort: Canonical Order</option>
          <option value="az" ${state.charFilter.sort === "az" ? "selected" : ""}>Sort: Alphabetical (A–Z)</option>
          <option value="items" ${state.charFilter.sort === "items" ? "selected" : ""}>Sort: Most Linked Items</option>
          <option value="dialogue" ${state.charFilter.sort === "dialogue" ? "selected" : ""}>Sort: Most Dialogue Lines</option>
        </select>

        <input type="search" class="filter-input" id="char-search-input" placeholder="Filter dossiers by name, alias, faction, or location..." value="${esc(state.charFilter.q)}" />
        <span class="filter-count" id="char-count-label"></span>
      </div>

      <div class="card-grid" id="char-grid"></div>
      <div id="char-more-wrap" style="text-align:center; margin-top:20px"></div>
    `;

    const gridEl = document.getElementById("char-grid");
    const countEl = document.getElementById("char-count-label");
    const moreWrap = document.getElementById("char-more-wrap");

    const updateGrid = () => {
      const qf = fold(state.charFilter.q);
      const effDlc = state.charFilter.dlc !== "All" ? state.charFilter.dlc : state.globalDlc;
      let list = allChars.filter((ch) => {
        if (!dlcMatches(ch.dlc, effDlc)) return false;
        if (state.charFilter.category !== "All" && ch.category !== state.charFilter.category) return false;
        if (qf) {
          const hay = fold(`${ch.name} ${(ch.aliases || []).join(" ")} ${(ch.affiliations || []).join(" ")} ${(ch.locations || []).join(" ")} ${ch.summary || ""}`);
          if (!hay.includes(qf)) return false;
        }
        return true;
      });

      if (state.charFilter.sort === "az") {
        list = [...list].sort((a, b) => a.name.localeCompare(b.name));
      } else if (state.charFilter.sort === "items") {
        list = [...list].sort(
          (a, b) =>
            (((XREF.char_to_items && XREF.char_to_items[b.id]) || []).length) -
            (((XREF.char_to_items && XREF.char_to_items[a.id]) || []).length)
        );
      } else if (state.charFilter.sort === "dialogue") {
        const linesOf = (c) =>
          ((XREF.char_to_speakers && XREF.char_to_speakers[c.id]) || []).reduce(
            (sum, sid) => sum + ((idx.speakerById.get(sid) && idx.speakerById.get(sid).line_count) || 0),
            0
          );
        list = [...list].sort((a, b) => linesOf(b) - linesOf(a));
      }

      const shown = qf ? list : list.slice(0, state.charFilter.limit);
      countEl.textContent = `Showing ${shown.length} of ${list.length} dossiers`;
      gridEl.innerHTML = shown.length
        ? shown.map((ch) => renderCharacterDirectoryCard(ch)).join("")
        : `<div class="empty-state-card" style="grid-column:1/-1"><h3>No Matching Characters</h3></div>`;

      gridEl.querySelectorAll("[data-char-id]").forEach((card) => {
        card.addEventListener("click", () => {
          window.location.hash = `#characters?id=${encodeURIComponent(card.dataset.charId)}`;
        });
      });

      if (!qf && list.length > state.charFilter.limit) {
        moreWrap.innerHTML = `<button type="button" class="btn" id="char-show-all-btn">Show All ${list.length} Character Dossiers</button>`;
        document.getElementById("char-show-all-btn").addEventListener("click", () => {
          state.charFilter.limit = 9999;
          updateGrid();
        });
      } else {
        moreWrap.innerHTML = "";
      }
    };

    container.querySelectorAll("[data-char-dlc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.charFilter.dlc = btn.dataset.charDlc;
        renderCharacters(container, params);
      });
    });
    document.getElementById("char-cat-select").addEventListener("change", (e) => {
      state.charFilter.category = e.target.value;
      updateGrid();
    });
    document.getElementById("char-sort-select").addEventListener("change", (e) => {
      state.charFilter.sort = e.target.value;
      updateGrid();
    });
    document.getElementById("char-search-input").addEventListener("input", (e) => {
      state.charFilter.q = e.target.value;
      updateGrid();
    });

    updateGrid();
  }

  // VIEW 5: #lineage (Interactive Pan/Zoom SVG Institutional, Bloodline & Eldritch Graph)
  function assignLineageTier(node) {
    if (typeof node.tier === "number") return node.tier;
    const id = node.id;
    const grp = fold(node.group || "");
    const tier0 = new Set(["formless_oedon", "moon_presence", "mother_kos", "ebrietas", "amygdala", "beastly_scourge"]);
    const tier1 = new Set(["queen_yharnam", "bloodletting_beast", "mergo", "mergos_wet_nurse", "orphan_of_kos", "rom_vacuous_spider", "brain_of_mensis", "pthumerian_descendant", "pthumerian_elder"]);
    const tier2 = new Set(["master_willem", "runesmith_caryll", "laurence", "gehrman", "plain_doll", "queen_annalise", "martyr_logarius"]);
    const tier3 = new Set(["lady_maria", "ludwig", "micolash", "vicar_amelia", "impostor_iosefka", "true_iosefka", "celestial_emissary", "living_failures", "winter_lanterns", "saint_adeline", "brador", "archibald", "irreverent_izzy"]);
    const tier4 = new Set(["good_hunter", "simon_the_harrowed", "fishing_hamlet_priest", "eileen_the_crow", "djura", "father_gascoigne", "alfred", "valtr", "arianna", "adella", "patches_the_spider", "chapel_dweller", "bloody_crow_of_cainhurst", "henryk"]);
    // Check explicit canonical Bloodborne strata BEFORE group fallback so parents always sit above offspring/creations!
    if (tier0.has(id)) return 0;
    if (tier1.has(id)) return 1;
    if (tier2.has(id)) return 2;
    if (tier3.has(id)) return 3;
    if (tier4.has(id)) return 4;
    if (grp.includes("great one") || grp.includes("cosmic") || grp.includes("eldritch")) return 0;
    if (grp.includes("pthumer") || grp.includes("surrogate") || grp.includes("ancient")) return 1;
    if (grp.includes("byrgenwerth") || grp.includes("founder")) return 2;
    if (grp.includes("church") || grp.includes("mensis") || grp.includes("choir") || grp.includes("research")) return 3;
    return 4;
  }

  function renderLineage(container, params) {
    const graph = WORLD.lineage_graph || { nodes: [], edges: [] };
    const allNodes = graph.nodes || [];
    const allEdges = graph.edges || [];
    if (!allNodes.length) {
      container.innerHTML = `<div class="empty-state-card"><h2>No Lineage Graph Loaded</h2></div>`;
      return;
    }

    const groups = Array.from(new Set(allNodes.map((n) => n.group).filter(Boolean)));
    const activeGroup = groups.includes(state.lineageGroup) ? state.lineageGroup : "All";

    // Filter nodes: if a specific group is chosen, include group members + their immediate 1-hop neighbors
    let visibleNodes = allNodes;
    let visibleEdges = allEdges;
    if (activeGroup !== "All") {
      const seedIds = new Set(allNodes.filter((n) => n.group === activeGroup).map((n) => n.id));
      const keepIds = new Set(seedIds);
      visibleEdges = allEdges.filter((e) => {
        if (seedIds.has(e.from) || seedIds.has(e.to)) {
          keepIds.add(e.from);
          keepIds.add(e.to);
          return true;
        }
        return false;
      });
      visibleNodes = allNodes.filter((n) => keepIds.has(n.id));
    }

    // Layered layout with gapY = 128 (zero edge-label clutter!)
    const tiersMap = new Map();
    for (const n of visibleNodes) {
      const t = assignLineageTier(n);
      if (!tiersMap.has(t)) tiersMap.set(t, []);
      tiersMap.get(t).push(n);
    }
    const sortedTierKeys = Array.from(tiersMap.keys()).sort((a, b) => a - b);

    // Split overly wide tiers (> 9 nodes) cleanly into sub-rows so horizontal spacing remains airy
    const rows = [];
    for (const tk of sortedTierKeys) {
      const arr = tiersMap.get(tk);
      const maxPerRow = 8;
      for (let i = 0; i < arr.length; i += maxPerRow) {
        rows.push(arr.slice(i, i + maxPerRow));
      }
    }

    const nodeW = 188;
    const nodeH = 54;
    const gapX = 216;
    const gapY = 128; // Required >= 128 vertical spacing
    const maxCols = Math.max(...rows.map((r) => r.length), 1);
    const canvasW = Math.max(1280, maxCols * gapX + 180);
    const canvasH = Math.max(700, rows.length * gapY + 140);

    const posById = new Map();
    rows.forEach((rowNodes, rIdx) => {
      const rowWidth = (rowNodes.length - 1) * gapX;
      const startX = canvasW / 2 - rowWidth / 2;
      const y = 76 + rIdx * gapY;
      rowNodes.forEach((n, cIdx) => {
        posById.set(n.id, { x: startX + cIdx * gapX, y });
      });
    });

    const showLabelsByDefault = visibleEdges.length <= 12;

    container.innerHTML = `
      <div class="section-kicker">GENEALOGY OF GREAT ONES, BYRGENWERTH, CAINHURST, HEALING CHURCH &amp; HUNTERS</div>
      <h1 class="page-title">Interactive Institutional, Bloodline &amp; Eldritch Lineage Graph</h1>
      <p class="page-lead">Drag to pan, scroll to zoom, hover any figure to illuminate their bloodline, mentorship, and eldritch bonds, or click any node to open their complete Character Dossier.</p>

      <div class="filter-toolbar" style="margin-bottom:12px">
        <button type="button" class="pill-btn ${activeGroup === "All" ? "active" : ""}" data-lineage-grp="All">All Lineages (${allNodes.length})</button>
        ${groups
          .map(
            (g) =>
              `<button type="button" class="pill-btn ${activeGroup === g ? "active" : ""}" data-lineage-grp="${esc(g)}">${esc(g)}</button>`
          )
          .join("")}
      </div>

      <div id="lineage-inspector">
        <strong style="color:var(--brass)">Lineage Inspector:</strong>
        <span id="lineage-inspector-text">Hover any figure or bond to reveal relationship labels • Click any node to open Dossier</span>
      </div>

      <div class="lineage-stage-wrap" id="lineage-stage-wrap">
        <div class="lineage-controls">
          <button type="button" class="lineage-ctrl-btn" id="lineage-zoom-in" title="Zoom In">+</button>
          <button type="button" class="lineage-ctrl-btn" id="lineage-zoom-out" title="Zoom Out">−</button>
          <button type="button" class="lineage-ctrl-btn" id="lineage-zoom-fit">Fit Graph</button>
        </div>

        <svg class="lineage-svg" id="lineage-svg" viewBox="0 0 ${canvasW} ${canvasH}" aria-label="Bloodborne Lineage Graph">
          <defs>
            <marker id="arrow-brass" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#cbb489" fill-opacity="0.65" />
            </marker>
          </defs>
          <g id="lineage-viewport">
            <g id="lineage-edges-layer">
              ${visibleEdges
                .map((e, i) => {
                  const p1 = posById.get(e.from);
                  const p2 = posById.get(e.to);
                  if (!p1 || !p2) return "";
                  const sameRow = Math.abs(p1.y - p2.y) < 10;
                  const y1 = sameRow ? p1.y : p1.y < p2.y ? p1.y + nodeH / 2 : p1.y - nodeH / 2;
                  const y2 = sameRow ? p2.y : p1.y < p2.y ? p2.y - nodeH / 2 - 4 : p2.y + nodeH / 2 + 4;
                  const midY = sameRow ? p1.y - 46 : (y1 + y2) / 2;
                  const d = sameRow
                    ? `M ${p1.x} ${p1.y - nodeH / 2} Q ${(p1.x + p2.x) / 2} ${p1.y - 68} ${p2.x} ${p2.y - nodeH / 2}`
                    : `M ${p1.x} ${y1} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${y2}`;
                  const lx = (p1.x + p2.x) / 2;
                  const ly = sameRow ? p1.y - 48 : midY - 4;
                  return `
                    <g class="lineage-edge-wrap" data-edge-idx="${i}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" data-rel="${esc(e.relation)}">
                      <path class="lineage-edge-path" d="${d}" marker-end="url(#arrow-brass)" />
                      <text class="lineage-edge-label" x="${lx}" y="${ly}" text-anchor="middle" opacity="${showLabelsByDefault ? "0.92" : "0"}">${esc(e.relation)}</text>
                    </g>`;
                })
                .join("")}
            </g>

            <g id="lineage-nodes-layer">
              ${visibleNodes
                .map((n) => {
                  const p = posById.get(n.id);
                  if (!p) return "";
                  const gFold = fold(n.group || "");
                  let grpClass = "";
                  if (n.has_great_one || gFold.includes("great one") || gFold.includes("cosmic") || gFold.includes("eldritch")) {
                    grpClass = "group-great-one";
                  } else if (n.dlc === "The Old Hunters" || gFold.includes("old hunter") || gFold.includes("nightmare")) {
                    grpClass = "group-dlc";
                  } else if (gFold.includes("cainhurst") || gFold.includes("vileblood")) {
                    grpClass = "group-vileblood";
                  }
                  const truncName = n.name.length > 25 ? n.name.slice(0, 24) + "…" : n.name;
                  const subLabel = n.title || n.group || "";
                  const truncSub = subLabel.length > 30 ? subLabel.slice(0, 29) + "…" : subLabel;
                  return `
                    <g class="lineage-node-group ${grpClass}" tabindex="0" role="button" data-node-id="${esc(n.id)}" data-node-name="${esc(n.name)}" data-node-group="${esc(n.group || "")}" transform="translate(${p.x - nodeW / 2}, ${p.y - nodeH / 2})">
                      <rect class="lineage-node-rect" width="${nodeW}" height="${nodeH}" rx="8" ry="8" />
                      <text class="lineage-node-name" x="${nodeW / 2}" y="23" text-anchor="middle">${esc(truncName)}</text>
                      <text class="lineage-node-sub" x="${nodeW / 2}" y="40" text-anchor="middle">${esc(truncSub)}</text>
                    </g>`;
                })
                .join("")}
            </g>
          </g>
        </svg>
      </div>
    `;

    // Filter group buttons
    container.querySelectorAll("[data-lineage-grp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.lineageGroup = btn.dataset.lineageGrp;
        renderLineage(container, new URLSearchParams());
      });
    });

    // Hover & zero-CLS inspector bar wiring
    const inspectorText = document.getElementById("lineage-inspector-text");
    const defaultInspectorMsg = "Hover any figure or bond to reveal relationship labels • Click any node to open Dossier";
    const nodeEls = Array.from(container.querySelectorAll(".lineage-node-group"));
    const edgeEls = Array.from(container.querySelectorAll(".lineage-edge-wrap"));
    const nodeNameById = new Map(allNodes.map((n) => [n.id, n.name]));

    function highlightNode(nid) {
      const connectedNodes = new Set([nid]);
      const bondSummaries = [];
      edgeEls.forEach((ew) => {
        const f = ew.dataset.from;
        const t = ew.dataset.to;
        const labelEl = ew.querySelector(".lineage-edge-label");
        const pathEl = ew.querySelector(".lineage-edge-path");
        if (f === nid || t === nid) {
          connectedNodes.add(f);
          connectedNodes.add(t);
          ew.classList.remove("lineage-dimmed");
          if (labelEl) labelEl.setAttribute("opacity", "1");
          if (pathEl) {
            pathEl.style.stroke = "#dfc99e";
            pathEl.style.strokeWidth = "2.2";
          }
          const other = f === nid ? nodeNameById.get(t) : nodeNameById.get(f);
          bondSummaries.push(`${other} (${ew.dataset.rel})`);
        } else {
          ew.classList.add("lineage-dimmed");
          if (labelEl) labelEl.setAttribute("opacity", "0");
          if (pathEl) {
            pathEl.style.stroke = "";
            pathEl.style.strokeWidth = "";
          }
        }
      });

      nodeEls.forEach((ne) => {
        if (connectedNodes.has(ne.dataset.nodeId)) {
          ne.classList.remove("lineage-dimmed");
          if (ne.dataset.nodeId === nid) ne.classList.add("highlighted");
          else ne.classList.remove("highlighted");
        } else {
          ne.classList.add("lineage-dimmed");
          ne.classList.remove("highlighted");
        }
      });

      const nm = nodeNameById.get(nid) || nid;
      inspectorText.textContent = `${nm} — ${bondSummaries.length} bond(s): ${bondSummaries.slice(0, 4).join(" • ")}`;
    }

    function resetHighlight() {
      nodeEls.forEach((ne) => {
        ne.classList.remove("lineage-dimmed", "highlighted");
      });
      edgeEls.forEach((ew) => {
        ew.classList.remove("lineage-dimmed");
        const labelEl = ew.querySelector(".lineage-edge-label");
        const pathEl = ew.querySelector(".lineage-edge-path");
        if (labelEl) labelEl.setAttribute("opacity", showLabelsByDefault ? "0.92" : "0");
        if (pathEl) {
          pathEl.style.stroke = "";
          pathEl.style.strokeWidth = "";
        }
      });
      inspectorText.textContent = defaultInspectorMsg;
    }

    // Pan & Zoom state with 5px drag threshold so clicks NEVER misfire!
    const svg = document.getElementById("lineage-svg");
    const vp = document.getElementById("lineage-viewport");
    let scale = 1;
    let panX = 0;
    let panY = 0;
    let isPointerDown = false;
    let didDrag = false;
    let startX = 0;
    let startY = 0;

    function applyTransform() {
      vp.setAttribute("transform", `translate(${panX}, ${panY}) scale(${scale})`);
    }

    svg.addEventListener("mousedown", (e) => {
      isPointerDown = true;
      didDrag = false;
      startX = e.clientX;
      startY = e.clientY;
    });
    window.addEventListener("mousemove", (e) => {
      if (!isPointerDown) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        didDrag = true;
        svg.classList.add("dragging");
      }
      if (didDrag) {
        const rect = svg.getBoundingClientRect();
        const ratioX = canvasW / Math.max(rect.width, 1);
        const ratioY = canvasH / Math.max(rect.height, 1);
        panX += dx * ratioX;
        panY += dy * ratioY;
        startX = e.clientX;
        startY = e.clientY;
        applyTransform();
      }
    });
    window.addEventListener("mouseup", () => {
      isPointerDown = false;
      svg.classList.remove("dragging");
    });

    svg.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        scale = Math.min(2.6, Math.max(0.45, scale * factor));
        applyTransform();
      },
      { passive: false }
    );

    document.getElementById("lineage-zoom-in").addEventListener("click", () => {
      scale = Math.min(2.6, scale * 1.18);
      applyTransform();
    });
    document.getElementById("lineage-zoom-out").addEventListener("click", () => {
      scale = Math.max(0.45, scale * 0.84);
      applyTransform();
    });
    document.getElementById("lineage-zoom-fit").addEventListener("click", () => {
      scale = 1;
      panX = 0;
      panY = 0;
      applyTransform();
    });

    // Node hover & 100% deterministic click resolution!
    nodeEls.forEach((ne) => {
      const nid = ne.dataset.nodeId;
      ne.addEventListener("mouseenter", () => highlightNode(nid));
      ne.addEventListener("mouseleave", () => resetHighlight());
      ne.addEventListener("focus", () => highlightNode(nid));
      ne.addEventListener("blur", () => resetHighlight());

      const activateNode = () => {
        if (didDrag) return;
        if (idx.charById.has(nid)) {
          window.location.hash = `#characters?id=${encodeURIComponent(nid)}`;
          return;
        }
        if (idx.godById.has(nid)) {
          openGreatOneDrawer(idx.godById.get(nid));
          return;
        }
        const fallbackChar = resolveCharacterByName(ne.dataset.nodeName);
        if (fallbackChar) {
          window.location.hash = `#characters?id=${encodeURIComponent(fallbackChar.id)}`;
          return;
        }
        window.location.hash = `#world?tab=gods`;
      };

      ne.addEventListener("click", activateNode);
      ne.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateNode();
        }
      });
    });

    edgeEls.forEach((ew) => {
      ew.addEventListener("mouseenter", () => {
        const lbl = ew.querySelector(".lineage-edge-label");
        if (lbl) lbl.setAttribute("opacity", "1");
        inspectorText.textContent = `${nodeNameById.get(ew.dataset.from) || ew.dataset.from} → ${nodeNameById.get(ew.dataset.to) || ew.dataset.to}: ${ew.dataset.rel}`;
      });
      ew.addEventListener("mouseleave", () => resetHighlight());
    });

    const focusId = params.get("focus");
    if (focusId && posById.has(focusId)) {
      highlightNode(focusId);
    }
  }

  // VIEW 6: #endings
  function renderEndings(container, params) {
    const endings = (ENDINGS.endings || []).filter((e) => dlcMatches(e.dlc, state.globalDlc));
    container.innerHTML = `
      <div class="section-kicker">FATES OF THE HUNTER'S DREAM &amp; THE FISHING HAMLET</div>
      <h1 class="page-title">All Canonical Endings &amp; Expansion Finale</h1>
      <p class="page-lead">Complete comparison matrix, interactive unlock checklists (including all four distinct <em>One Third of Umbilical Cords</em>), verbatim cutscene transcripts, and English vs. Japanese <code>TalkMsg</code> localization analyses.</p>

      <div class="matrix-table-wrap">
        <table class="matrix-table">
          <thead>
            <tr>
              <th>ENDING / CONCLUSION</th>
              <th>SCOPE</th>
              <th>PATRON / ARCHITECT</th>
              <th>SACRED CATALYST / CORD REQUIREMENT</th>
              <th>CLASSIFICATION</th>
            </tr>
          </thead>
          <tbody>
            ${endings
              .map(
                (e) => `
              <tr style="cursor:pointer" data-scroll-ending="ending-${esc(e.id)}">
                <td><strong style="color:var(--ivory-bright); font-family:var(--font-serif); font-size:15px">${esc(e.name)}</strong></td>
                <td>${renderDlcBadge(e.dlc)}</td>
                <td>${escMd(e.patron_or_architect)}</td>
                <td style="color:var(--brass)">${escMd(e.mending_item)}</td>
                <td>${esc(e.type)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>

      ${endings
        .map(
          (e) => `
        <article class="ending-card" id="ending-${esc(e.id)}">
          <div class="badge-row">
            ${renderDlcBadge(e.dlc)}
            <span class="badge">${esc(e.type)}</span>
          </div>
          <h2 class="chapter-title" style="font-size:26px">${esc(e.name)}</h2>
          <div style="color:var(--brass); font-size:13.5px; margin-bottom:14px">
            <strong>Architect / Patron:</strong> ${escMd(e.patron_or_architect)} &nbsp;•&nbsp;
            <strong>Catalyst:</strong> ${escMd(e.mending_item)}
          </div>
          <div class="prose">${renderParagraphs(e.summary)}</div>

          ${
            e.unlock_steps && e.unlock_steps.length
              ? `
            <div style="margin-top:18px">
              <div class="meta-col-label" style="margin-bottom:8px">INTERACTIVE STEP-BY-STEP UNLOCK CHECKLIST</div>
              ${e.unlock_steps
                .map((step, sIdx) => {
                  const sKey = `bb_end_${e.id}_${sIdx}`;
                  const checked = safeStorageGet(sKey) === "1" ? "checked" : "";
                  return `
                    <label class="checklist-item">
                      <input type="checkbox" data-check-key="${esc(sKey)}" ${checked} />
                      <span>${escMd(step)}</span>
                    </label>`;
                })
                .join("")}
            </div>`
              : ""
          }

          ${
            e.point_of_no_return
              ? `
            <div class="scope-callout" style="margin:18px 0 0">
              <div class="section-kicker" style="color:var(--crimson-bright)">POINT OF NO RETURN</div>
              <div style="color:var(--ivory); font-size:14px">${escMd(e.point_of_no_return)}</div>
            </div>`
              : ""
          }

          ${
            e.verbatim_transcript && e.verbatim_transcript.length
              ? `
            <div class="dialogue-section-card" style="margin-top:18px">
              <div class="dialogue-section-head"><span>VERBATIM ENDING DIALOGUE &amp; CUTSCENE TRANSCRIPT</span></div>
              ${e.verbatim_transcript
                .map(
                  (tr) => `
                <div class="dialogue-line-row" style="grid-template-columns:170px minmax(0,1fr)">
                  <span style="color:var(--brass); font-weight:600; font-size:13px">${esc(tr.speaker || "Narrator")}</span>
                  <div class="dialogue-line-text">${formatQuoteHtml(tr.line)}</div>
                </div>`
                )
                .join("")}
            </div>`
              : ""
          }

          ${
            e.translation_and_lore_analysis
              ? `
            <div style="margin-top:20px; padding-top:18px; border-top:1px solid var(--border-subtle)">
              <div class="section-kicker">ENGLISH VS. JAPANESE (TALKMSG) LOCALIZATION &amp; LORE ANALYSIS</div>
              <div class="prose">${renderParagraphs(e.translation_and_lore_analysis)}</div>
            </div>`
              : ""
          }

          ${renderCitationChips(e.citations)}
        </article>`
        )
        .join("")}
    `;

    bindInteractiveChips(container);
    container.querySelectorAll("[data-scroll-ending]").forEach((row) => {
      row.addEventListener("click", () => {
        const el = document.getElementById(row.dataset.scrollEnding);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    container.querySelectorAll("[data-check-key]").forEach((cb) => {
      cb.addEventListener("change", () => {
        safeStorageSet(cb.dataset.checkKey, cb.checked ? "1" : "0");
      });
    });

    const targetId = params.get("id");
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(`ending-${targetId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  }

  // VIEW 7: #dialogue (Complete Verbatim Dialogue & Handwritten World Lore Notes Archive)
  function renderDialogue(container, params) {
    const allSpeakers = DIALOGUE.speakers || [];
    if (!allSpeakers.length) {
      container.innerHTML = `<div class="empty-state-card"><h2>No Dialogue Speakers Loaded</h2></div>`;
      return;
    }

    if (params.get("speaker")) {
      state.dialogueFilter.speakerId = params.get("speaker");
    }
    if (params.get("scope")) {
      state.dialogueFilter.scope = params.get("scope");
    }

    const effScope =
      state.dialogueFilter.scope !== "All"
        ? state.dialogueFilter.scope
        : state.globalDlc !== "All"
        ? state.globalDlc
        : "All";

    container.innerHTML = `
      <div class="section-kicker">100% VERBATIM TALKMSG, CUTSCENE SUBTITLE &amp; WORLD LORE NOTE CORPUS</div>
      <h1 class="page-title">Complete Dialogue &amp; Handwritten Lore Notes Archive</h1>
      <p class="page-lead">Browse all ${allSpeakers.length} attributed speakers and Handwritten World Lore Note collections across Bloodborne and The Old Hunters, or search exact verbatim quotes and FMG IDs across every single line.</p>

      <div class="filter-toolbar">
        <button type="button" class="pill-btn ${effScope === "All" ? "active" : ""}" data-dlg-scope="All">All</button>
        <button type="button" class="pill-btn ${effScope === "Base Game" ? "active" : ""}" data-dlg-scope="Base Game">Base Game</button>
        <button type="button" class="pill-btn ${effScope === "The Old Hunters" ? "active-dlc" : ""}" data-dlg-scope="The Old Hunters">The Old Hunters</button>
        <button type="button" class="pill-btn ${effScope === "LoreNotes" ? "active" : ""}" data-dlg-scope="LoreNotes">Handwritten Lore Notes</button>

        <select class="filter-select" id="dlg-sort-select" aria-label="Sort Speakers">
          <option value="lines" ${state.dialogueFilter.sort === "lines" ? "selected" : ""}>Sort Speakers: Most Lines</option>
          <option value="canonical" ${state.dialogueFilter.sort === "canonical" ? "selected" : ""}>Sort Speakers: Canonical</option>
          <option value="az" ${state.dialogueFilter.sort === "az" ? "selected" : ""}>Sort Speakers: A–Z</option>
        </select>

        <input type="search" class="filter-input" id="dlg-quote-input" placeholder="Search exact quotes, World Lore Notes, or FMG IDs across ALL speakers (e.g. 'Seek Paleblood', 'Fear the old blood')..." value="${esc(state.dialogueFilter.quoteSearch)}" />
      </div>

      <div class="dialogue-layout">
        <aside class="speaker-list-panel">
          <input type="search" class="filter-input" id="dlg-speaker-filter" style="width:100%; margin-bottom:10px" placeholder="Filter ${allSpeakers.length} speakers..." value="${esc(state.dialogueFilter.speakerSearch)}" />
          <div id="dlg-speaker-list"></div>
        </aside>
        <section id="dlg-transcript-pane"></section>
      </div>
    `;

    const speakerListEl = document.getElementById("dlg-speaker-list");
    const transcriptPaneEl = document.getElementById("dlg-transcript-pane");

    function updateDialogueView() {
      const spQuery = fold(state.dialogueFilter.speakerSearch);
      const quoteQuery = fold(state.dialogueFilter.quoteSearch);
      const scope =
        state.dialogueFilter.scope !== "All"
          ? state.dialogueFilter.scope
          : state.globalDlc !== "All"
          ? state.globalDlc
          : "All";

      let filteredSpeakers = allSpeakers.filter((sp) => {
        if (scope === "LoreNotes") {
          if (!sp.is_lore_notes) return false;
        } else if (!dlcMatches(sp.dlc, scope)) {
          return false;
        }
        if (spQuery) {
          const hay = fold(`${sp.name} ${sp.title || ""} ${sp.region || ""}`);
          if (!hay.includes(spQuery)) return false;
        }
        return true;
      });

      if (state.dialogueFilter.sort === "lines") {
        filteredSpeakers = [...filteredSpeakers].sort((a, b) => (b.line_count || 0) - (a.line_count || 0));
      } else if (state.dialogueFilter.sort === "az") {
        filteredSpeakers = [...filteredSpeakers].sort((a, b) => a.name.localeCompare(b.name));
      }

      if (!filteredSpeakers.length) {
        speakerListEl.innerHTML = `<div style="padding:14px; color:var(--silver-muted); font-size:13px">No matching speakers.</div>`;
        transcriptPaneEl.innerHTML = `<div class="empty-state-card"><h3>No Speakers Match Current Filter</h3></div>`;
        return;
      }

      let activeSpeaker =
        filteredSpeakers.find((s) => s.speaker_id === state.dialogueFilter.speakerId) || filteredSpeakers[0];
      state.dialogueFilter.speakerId = activeSpeaker.speaker_id;

      speakerListEl.innerHTML = filteredSpeakers
        .map(
          (sp) => `
        <div class="speaker-item ${sp.speaker_id === activeSpeaker.speaker_id && !quoteQuery ? "active" : ""}" data-select-speaker="${esc(sp.speaker_id)}">
          <div class="speaker-item-top">
            <span class="speaker-item-name">${esc(sp.name)}</span>
            <span class="nav-badge">${sp.line_count || 0}</span>
          </div>
          <div class="speaker-item-sub">
            ${sp.dlc === "The Old Hunters" ? "Old Hunters" : "Base"}${sp.region ? " • " + esc(sp.region) : ""}
          </div>
        </div>`
        )
        .join("");

      speakerListEl.querySelectorAll("[data-select-speaker]").forEach((el) => {
        el.addEventListener("click", () => {
          state.dialogueFilter.speakerId = el.dataset.selectSpeaker;
          state.dialogueFilter.quoteSearch = "";
          const qi = document.getElementById("dlg-quote-input");
          if (qi) qi.value = "";
          updateDialogueView();
        });
      });

      // Global quote search mode across all filtered speakers
      if (quoteQuery) {
        const tokens = foldNoPunct(quoteQuery).split(" ").filter(Boolean);
        const hits = [];
        for (const sp of filteredSpeakers) {
          for (const sec of sp.sections || []) {
            for (const ln of sec.lines || []) {
              const hay = fold(`${ln.fmg_id || ""} ${ln.text} ${ln.notes || ""} ${sec.context}`);
              if (hay.includes(quoteQuery)) {
                hits.push({ sp, sec, ln });
                if (hits.length >= 160) break;
              }
            }
            if (hits.length >= 160) break;
          }
          if (hits.length >= 160) break;
        }

        transcriptPaneEl.innerHTML = `
          <div class="world-card">
            <div class="section-kicker">CROSS-CORPUS VERBATIM QUOTE MATCHES (${hits.length})</div>
            <h2 class="chapter-title" style="margin-top:4px">Lines Matching “${esc(state.dialogueFilter.quoteSearch)}”</h2>
            ${
              hits.length
                ? `<div class="dialogue-section-card">
                  ${hits
                    .map(
                      (h) => `
                    <div class="dialogue-line-row">
                      <span class="dialogue-line-id">${h.ln.fmg_id ? "#" + esc(h.ln.fmg_id) : "—"}</span>
                      <div class="dialogue-line-text">
                        <div style="font-size:11.8px; color:var(--brass); font-weight:600; margin-bottom:2px; cursor:pointer" data-jump-sp="${esc(h.sp.speaker_id)}">
                          ${esc(h.sp.name)} — ${esc(h.sec.context)}
                        </div>
                        <div>${buildHighlightedText(stripFmgTagsToPlainText(h.ln.text), tokens, 500)}</div>
                        ${h.ln.notes ? `<span class="dialogue-line-notes">${esc(h.ln.notes)}</span>` : ""}
                      </div>
                      <button type="button" class="copy-mini-btn" data-copy-text="${esc(`${h.sp.name} (#${h.ln.fmg_id || ""}): "${h.ln.text}"`)}">Copy</button>
                    </div>`
                    )
                    .join("")}
                </div>`
                : `<p style="color:var(--silver-muted)">No verbatim lines matched "${esc(state.dialogueFilter.quoteSearch)}".</p>`
            }
          </div>
        `;
        transcriptPaneEl.querySelectorAll("[data-jump-sp]").forEach((el) => {
          el.addEventListener("click", () => {
            state.dialogueFilter.speakerId = el.dataset.jumpSp;
            state.dialogueFilter.quoteSearch = "";
            document.getElementById("dlg-quote-input").value = "";
            updateDialogueView();
          });
        });
        transcriptPaneEl.querySelectorAll("[data-copy-text]").forEach((btn) => {
          btn.addEventListener("click", () => copyTextToClipboard(btn.dataset.copyText, btn));
        });
        return;
      }

      // Single selected speaker full transcript
      const linkedCharIds = (XREF.speaker_to_chars && XREF.speaker_to_chars[activeSpeaker.speaker_id]) || [];
      const primaryChar = linkedCharIds.length ? idx.charById.get(linkedCharIds[0]) : null;

      transcriptPaneEl.innerHTML = `
        <article class="world-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px">
            <div>
              <div class="badge-row">
                ${renderDlcBadge(activeSpeaker.dlc)}
                <span class="badge">${activeSpeaker.line_count || 0} Verbatim Lines</span>
                <span class="badge">${(activeSpeaker.sections || []).length} Sections</span>
              </div>
              <h2 class="page-title" style="font-size:27px; margin:10px 0 4px">${esc(activeSpeaker.name)}</h2>
              ${activeSpeaker.title ? `<div style="color:var(--brass); font-size:14px">${esc(activeSpeaker.title)}</div>` : ""}
              ${activeSpeaker.region ? `<div style="color:var(--silver-muted); font-size:12.5px; margin-top:3px">Regions: ${esc(activeSpeaker.region)}</div>` : ""}
            </div>
            ${
              primaryChar
                ? `<a href="#characters?id=${encodeURIComponent(primaryChar.id)}" class="btn">View ${esc(primaryChar.name.split(",")[0])} Dossier →</a>`
                : ""
            }
          </div>

          ${(activeSpeaker.sections || [])
            .map(
              (sec) => `
            <div class="dialogue-section-card">
              <div class="dialogue-section-head">
                <span>${esc(sec.context)}</span>
                <span class="badge badge-fmg">${(sec.lines || []).length} lines</span>
              </div>
              ${(sec.lines || [])
                .map(
                  (ln) => `
                <div class="dialogue-line-row" id="fmg-line-${esc(ln.fmg_id || "")}">
                  <span class="dialogue-line-id">${ln.fmg_id !== null && ln.fmg_id !== undefined ? "#" + esc(ln.fmg_id) : "—"}</span>
                  <div class="dialogue-line-text">${formatFmgDialogueHtml(ln.text)}${ln.notes ? `<span class="dialogue-line-notes">${esc(ln.notes)}</span>` : ""}</div>
                  <button type="button" class="copy-mini-btn" data-copy-text="${esc(`${activeSpeaker.name} (#${ln.fmg_id || ""}): "${ln.text}"`)}">Copy</button>
                </div>`
                )
                .join("")}
            </div>`
            )
            .join("")}
        </article>
      `;

      transcriptPaneEl.querySelectorAll("[data-copy-text]").forEach((btn) => {
        btn.addEventListener("click", () => copyTextToClipboard(btn.dataset.copyText, btn));
      });
    }

    container.querySelectorAll("[data-dlg-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dialogueFilter.scope = btn.dataset.dlgScope;
        renderDialogue(container, new URLSearchParams());
      });
    });
    document.getElementById("dlg-sort-select").addEventListener("change", (e) => {
      state.dialogueFilter.sort = e.target.value;
      updateDialogueView();
    });
    document.getElementById("dlg-speaker-filter").addEventListener("input", (e) => {
      state.dialogueFilter.speakerSearch = e.target.value;
      updateDialogueView();
    });
    document.getElementById("dlg-quote-input").addEventListener("input", (e) => {
      state.dialogueFilter.quoteSearch = e.target.value;
      updateDialogueView();
    });

    updateDialogueView();
  }

  // VIEW 8: #items (Complete Item Compendium)
  function renderItemCard(it) {
    const linkedCount = ((XREF.item_to_chars && XREF.item_to_chars[it.id]) || []).length;
    return `
      <article class="entity-card" data-inspect-item-id="${esc(it.id)}">
        <div>
          <div class="badge-row">
            ${renderDlcBadge(it.dlc)}
            <span class="badge">${esc(it.category)}</span>
            ${it.fmg_id !== null && it.fmg_id !== undefined ? `<span class="badge badge-fmg">#${esc(it.fmg_id)}</span>` : ""}
          </div>
          <h3 class="entity-card-title">${esc(it.name)}</h3>
          ${it.variant_label ? `<div class="entity-card-sub" style="color:var(--eldritch-teal); font-weight:600">${esc(it.variant_label)}</div>` : ""}
          <div class="entity-card-excerpt">${escMd(it.caption || it.info || "")}</div>
        </div>
        <div class="entity-card-footer">
          <span>${esc(it.subcategory || it.source_table || it.category)}</span>
          <span style="color:var(--brass)">${linkedCount ? linkedCount + " Figures • " : ""}Inspect →</span>
        </div>
      </article>
    `;
  }

  function renderItems(container, params) {
    const allItems = ITEMS.items || [];
    const loadingScreens = ITEMS.loading_screens || [];
    if (params.get("cat")) state.itemFilter.category = params.get("cat");
    if (params.get("scope")) state.itemFilter.scope = params.get("scope");

    const categories = Array.from(new Set(allItems.map((i) => i.category).filter(Boolean)));
    const baseCount = allItems.filter((i) => i.dlc === "Base Game").length;
    const dlcCount = allItems.filter((i) => i.dlc === "The Old Hunters").length;
    const effScope =
      state.itemFilter.scope !== "All"
        ? state.itemFilter.scope
        : state.globalDlc !== "All"
        ? state.globalDlc
        : "All";

    container.innerHTML = `
      <div class="section-kicker">UNABRIDGED FMG ITEM, CARYLL RUNE, CHALICE &amp; KEY RELIC ARCHIVE</div>
      <h1 class="page-title">Complete Item Compendium</h1>
      <p class="page-lead">Every Trick Weapon, Firearm, Hunter Tool, Caryll &amp; Oath Rune, Hunter Attire piece, Umbilical Cord variant, Holy Chalice, Badge, Blood Gem, Ritual Material, and Consumable—verbatim across Base Game and The Old Hunters.</p>

      <div class="filter-toolbar">
        <button type="button" class="pill-btn ${effScope === "All" ? "active" : ""}" data-item-scope="All">All (${allItems.length})</button>
        <button type="button" class="pill-btn ${effScope === "Base Game" ? "active" : ""}" data-item-scope="Base Game">Base Game (${baseCount})</button>
        <button type="button" class="pill-btn ${effScope === "The Old Hunters" ? "active-dlc" : ""}" data-item-scope="The Old Hunters">The Old Hunters (${dlcCount})</button>
        ${
          loadingScreens.length
            ? `<button type="button" class="pill-btn ${effScope === "Loading" ? "active" : ""}" data-item-scope="Loading">Origins &amp; Menu Lore (${loadingScreens.length})</button>`
            : ""
        }

        <select class="filter-select" id="item-cat-select" aria-label="Filter by Item Category">
          <option value="All">All Item Categories (${allItems.length})</option>
          ${categories
            .map((cat) => {
              const cnt = allItems.filter((i) => i.category === cat).length;
              return `<option value="${esc(cat)}" ${state.itemFilter.category === cat ? "selected" : ""}>${esc(cat)} (${cnt})</option>`;
            })
            .join("")}
        </select>

        <select class="filter-select" id="item-subcat-select" aria-label="Filter by Subcategory">
          <option value="All">All Subcategories</option>
        </select>

        <input type="search" class="filter-input" id="item-search-input" placeholder="Filter items by name, variant, effect, lore caption, or FMG ID..." value="${esc(state.itemFilter.q)}" />
        <span class="filter-count" id="item-count-label"></span>
      </div>

      <div class="card-grid" id="item-grid"></div>
      <div id="item-more-wrap" style="text-align:center; margin-top:20px"></div>
    `;

    const subSelect = document.getElementById("item-subcat-select");
    const gridEl = document.getElementById("item-grid");
    const countEl = document.getElementById("item-count-label");
    const moreWrap = document.getElementById("item-more-wrap");

    function populateSubcategories() {
      const pool =
        state.itemFilter.category === "All"
          ? allItems
          : allItems.filter((i) => i.category === state.itemFilter.category);
      const subs = Array.from(new Set(pool.map((i) => i.subcategory).filter(Boolean))).sort();
      if (state.itemFilter.subcategory !== "All" && !subs.includes(state.itemFilter.subcategory)) {
        state.itemFilter.subcategory = "All";
      }
      subSelect.innerHTML =
        `<option value="All">All Subcategories</option>` +
        subs.map((s) => `<option value="${esc(s)}" ${state.itemFilter.subcategory === s ? "selected" : ""}>${esc(s)}</option>`).join("");
    }

    function updateItemsGrid() {
      const qf = fold(state.itemFilter.q);
      if (effScope === "Loading") {
        const filteredLoad = loadingScreens.filter(
          (ls) => !qf || fold(`${ls.name} ${ls.jpn_name || ""} ${ls.category || ""} ${ls.info || ""} ${ls.caption}`).includes(qf)
        );
        countEl.textContent = `Showing ${filteredLoad.length} Hunter Origins & Menu Lore entries`;
        gridEl.innerHTML = filteredLoad
          .map(
            (ls) => `
          <article class="entity-card" data-inspect-loading-id="${esc(ls.id)}">
            <div>
              <div class="badge-row">
                ${renderDlcBadge(ls.dlc)}
                <span class="badge">${esc(ls.category || "Menu Lore")}</span>
                <span class="badge badge-fmg">#${esc(ls.fmg_id)}</span>
              </div>
              <h3 class="entity-card-title">${esc(ls.name)}</h3>
              ${ls.jpn_name ? `<div class="entity-card-sub">${esc(ls.jpn_name)}</div>` : ""}
              <div class="prose" style="font-size:13.5px">${renderParagraphs(ls.caption)}</div>
            </div>
            <div class="entity-card-footer">
              <span>menu.msgbnd.dcx</span>
              <span style="color:var(--brass)">Inspect →</span>
            </div>
          </article>`
          )
          .join("");
        gridEl.querySelectorAll("[data-inspect-loading-id]").forEach((card) => {
          card.addEventListener("click", () => openLoadingOriginDrawer(card.dataset.inspectLoadingId));
        });
        moreWrap.innerHTML = "";
        return;
      }

      const list = allItems.filter((it) => {
        if (!dlcMatches(it.dlc, effScope)) return false;
        if (state.itemFilter.category !== "All" && it.category !== state.itemFilter.category) return false;
        if (state.itemFilter.subcategory !== "All" && it.subcategory !== state.itemFilter.subcategory) return false;
        if (qf) {
          const hay = fold(`${it.name} ${it.variant_label || ""} ${it.category} ${it.subcategory} ${it.info} ${it.caption} ${it.fmg_id || ""}`);
          if (!hay.includes(qf)) return false;
        }
        return true;
      });

      const shown = qf ? list.slice(0, 180) : list.slice(0, state.itemFilter.limit);
      countEl.textContent = `Showing ${shown.length} of ${list.length}`;
      gridEl.innerHTML = shown.length
        ? shown.map((it) => renderItemCard(it)).join("")
        : `<div class="empty-state-card" style="grid-column:1/-1"><h3>No Matching Items</h3></div>`;

      gridEl.querySelectorAll("[data-inspect-item-id]").forEach((card) => {
        card.addEventListener("click", () => openItemDrawer(card.dataset.inspectItemId));
      });

      if (!qf && list.length > state.itemFilter.limit) {
        moreWrap.innerHTML = `<button type="button" class="btn" id="item-load-more-btn">Load More Items (${list.length - state.itemFilter.limit} remaining)</button>`;
        document.getElementById("item-load-more-btn").addEventListener("click", () => {
          state.itemFilter.limit += 72;
          updateItemsGrid();
        });
      } else {
        moreWrap.innerHTML = "";
      }
    }

    populateSubcategories();
    updateItemsGrid();

    container.querySelectorAll("[data-item-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.itemFilter.scope = btn.dataset.itemScope;
        state.itemFilter.limit = 60;
        renderItems(container, new URLSearchParams());
      });
    });
    document.getElementById("item-cat-select").addEventListener("change", (e) => {
      state.itemFilter.category = e.target.value;
      state.itemFilter.subcategory = "All";
      state.itemFilter.limit = 60;
      populateSubcategories();
      updateItemsGrid();
    });
    subSelect.addEventListener("change", (e) => {
      state.itemFilter.subcategory = e.target.value;
      updateItemsGrid();
    });
    document.getElementById("item-search-input").addEventListener("input", (e) => {
      state.itemFilter.q = e.target.value;
      updateItemsGrid();
    });

    const openId = params.get("id");
    if (openId && idx.itemById.has(openId)) {
      setTimeout(() => openItemDrawer(openId), 30);
    }
    const openLoading = params.get("loading");
    if (openLoading && idx.loadingById.has(openLoading)) {
      setTimeout(() => openLoadingOriginDrawer(openLoading), 30);
    }
  }

  // VIEW 9: #world (Great Ones & Eldritch Forces, Factions & Orders, Regions & FMG Gazetteer)
  function renderWorld(container, params) {
    if (params.get("tab")) state.worldFilter.tab = params.get("tab");
    const gods = WORLD.outer_gods_and_divine_forces || [];
    const factions = WORLD.factions_and_orders || [];
    const regions = WORLD.regions || [];
    const npcs = WORLD.npcs || [];
    const places = WORLD.places || [];
    const activeTab = state.worldFilter.tab || "gods";
    const effDlc = state.worldFilter.dlc !== "All" ? state.worldFilter.dlc : state.globalDlc;

    container.innerHTML = `
      <div class="section-kicker">ELDRITCH COSMOLOGY, INSTITUTIONS, WORKSHOPS &amp; GEOGRAPHY</div>
      <h1 class="page-title">World, Great Ones &amp; Factions</h1>
      <p class="page-lead">Atlas of slumbering Great Ones, Byrgenwerth &amp; Healing Church schisms, Hunter Workshops, Waking Yharnam districts, Nightmare layers, and subterranean Pthumerian, Loran &amp; Isz labyrinths.</p>

      <div class="subtab-bar">
        <button type="button" class="subtab-btn ${activeTab === "gods" ? "active" : ""}" data-world-tab="gods">Great Ones &amp; Eldritch Forces (${gods.length})</button>
        <button type="button" class="subtab-btn ${activeTab === "factions" ? "active" : ""}" data-world-tab="factions">Factions &amp; Workshops (${factions.length})</button>
        <button type="button" class="subtab-btn ${activeTab === "regions" ? "active" : ""}" data-world-tab="regions">Geographic Regions (${regions.length})</button>
        ${
          npcs.length || places.length
            ? `<button type="button" class="subtab-btn ${activeTab === "gazetteer" ? "active" : ""}" data-world-tab="gazetteer">FMG Gazetteer (${npcs.length + places.length})</button>`
            : ""
        }
      </div>

      <div class="filter-toolbar">
        <button type="button" class="pill-btn ${effDlc === "All" ? "active" : ""}" data-world-dlc="All">All</button>
        <button type="button" class="pill-btn ${effDlc === "Base Game" ? "active" : ""}" data-world-dlc="Base Game">Base Game</button>
        <button type="button" class="pill-btn ${effDlc === "The Old Hunters" ? "active-dlc" : ""}" data-world-dlc="The Old Hunters">The Old Hunters</button>
        <input type="search" class="filter-input" id="world-search-input" placeholder="Filter Great Ones, factions, regions, or subregions..." value="${esc(state.worldFilter.q)}" />
      </div>

      <div id="world-panel"></div>
    `;

    const panel = document.getElementById("world-panel");

    function updateWorldPanel() {
      const qf = fold(state.worldFilter.q);
      const scope = state.worldFilter.dlc !== "All" ? state.worldFilter.dlc : state.globalDlc;

      if (activeTab === "gods") {
        const list = gods.filter(
          (g) => dlcMatches(g.dlc, scope) && (!qf || fold(`${g.name} ${g.domain} ${g.deep_lore}`).includes(qf))
        );
        panel.innerHTML = list
          .map((g) => {
            const charMatch = idx.charById.get(g.id);
            return `
              <article class="world-card" id="world-${esc(g.id)}">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px">
                  <div class="badge-row">
                    ${renderDlcBadge(g.dlc)}
                    ${g.domain ? `<span class="badge">Domain: ${esc(g.domain)}</span>` : ""}
                  </div>
                  ${
                    charMatch
                      ? `<a href="#characters?id=${encodeURIComponent(charMatch.id)}" class="btn">Open Full Character Dossier →</a>`
                      : ""
                  }
                </div>
                <h2 class="chapter-title" style="font-size:25px">${esc(g.name)}</h2>
                <div class="prose">${renderParagraphs(g.deep_lore)}</div>
                ${
                  g.sacred_relics && g.sacred_relics.length
                    ? `<div class="chip-group">
                        <span class="chip-group-label">Sacred Relics:</span>
                        ${g.sacred_relics
                          .map((r) => `<button type="button" class="cite-chip" data-open-item="${esc(r)}"><span class="cite-chip-type">RELIC</span><span>${esc(r)}</span></button>`)
                          .join("")}
                      </div>`
                    : ""
                }
                ${renderFigureChips(g.champions_and_vassals, "Surrogates & Vassals:")}
                ${renderCitationChips(g.citations)}
              </article>`;
          })
          .join("");
      } else if (activeTab === "factions") {
        const list = factions.filter(
          (f) => dlcMatches(f.dlc, scope) && (!qf || fold(`${f.name} ${f.headquarters} ${f.ideology} ${f.history}`).includes(qf))
        );
        panel.innerHTML = list
          .map(
            (f) => `
          <article class="world-card" id="world-${esc(f.id)}">
            <div class="badge-row">
              ${renderDlcBadge(f.dlc)}
              ${f.era ? `<span class="badge">${esc(f.era)}</span>` : ""}
              ${f.headquarters ? `<span class="badge">Seat: ${esc(f.headquarters)}</span>` : ""}
            </div>
            <h2 class="chapter-title" style="font-size:25px">${esc(f.name)}</h2>
            ${f.ideology ? `<div class="quote-callout"><div class="quote-callout-meta" style="margin:0 0 4px; font-weight:700">DOCTRINE &amp; CREED</div><div class="quote-callout-text">${escMd(f.ideology)}</div></div>` : ""}
            <div class="prose">${renderParagraphs(f.history)}</div>
            ${renderFigureChips(f.leaders, "Founders & Leaders:")}
            ${renderCitationChips(f.citations)}
          </article>`
          )
          .join("");
      } else if (activeTab === "regions") {
        const list = regions.filter((r) => {
          if (!dlcMatches(r.dlc, scope)) return false;
          if (!qf) return true;
          const subText = (r.subregions || []).map((s) => `${s.name} ${s.lore}`).join(" ");
          return fold(`${r.name} ${r.overview} ${subText}`).includes(qf);
        });
        panel.innerHTML = list
          .map(
            (r) => `
          <article class="world-card" id="world-${esc(r.id)}">
            <div class="badge-row">
              ${renderDlcBadge(r.dlc)}
              <span class="badge">${(r.subregions || []).length} Subregions</span>
            </div>
            <h2 class="chapter-title" style="font-size:25px">${esc(r.name)}</h2>
            <div class="prose">${renderParagraphs(r.overview)}</div>
            ${
              r.subregions && r.subregions.length
                ? `<div class="milestones-box">
                    <h4>SUBREGIONS &amp; LANDMARKS OF ${esc(r.name.toUpperCase())}</h4>
                    ${r.subregions
                      .map((sr) => `<div class="milestone-item"><strong>${escMd(sr.name)}</strong>${sr.lore ? ` — ${escMd(sr.lore)}` : ""}</div>`)
                      .join("")}
                  </div>`
                : ""
            }
            ${renderFigureChips(r.key_bosses_and_npcs, "Key Bosses & NPCs:")}
            ${renderCitationChips(r.citations)}
          </article>`
          )
          .join("");
      } else if (activeTab === "gazetteer") {
        const lamps = WORLD.lamp_subregions || [];
        const fPlaces = places.filter((p) => dlcMatches(p.dlc, scope) && (!qf || fold(`${p.name} ${p.jpn_name || ""}`).includes(qf)));
        const fLamps = lamps.filter((l) => dlcMatches(l.dlc, scope) && (!qf || fold(`${l.name} ${l.jpn_name || ""}`).includes(qf)));
        const fNpcs = npcs.filter((n) => dlcMatches(n.dlc, scope) && (!qf || fold(`${n.name} ${n.jpn_name || ""}`).includes(qf)));
        panel.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(${fLamps.length ? 3 : 2}, minmax(0, 1fr)); gap:18px">
            <div class="world-card">
              <div class="section-kicker">PLACENAME.FMG (${fPlaces.length})</div>
              <h3 class="chapter-title">Canonical FMG Place Names</h3>
              ${fPlaces
                .slice(0, 300)
                .map((p) => `<div style="padding:7px 0; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; gap:8px"><div><div>${esc(p.name)}</div>${p.jpn_name ? `<div style="font-size:11.5px; color:var(--brass)">${esc(p.jpn_name)}</div>` : ""}</div><span class="dialogue-line-id">#${esc(p.fmg_id)}</span></div>`)
                .join("")}
            </div>
            ${
              fLamps.length
                ? `<div class="world-card">
                    <div class="section-kicker">EVENTTEXT.FMG (${fLamps.length})</div>
                    <h3 class="chapter-title">Awakening Headstone Lamps</h3>
                    ${fLamps
                      .slice(0, 300)
                      .map((l) => `<div style="padding:7px 0; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; gap:8px"><div><div>${esc(l.name)}</div>${l.jpn_name ? `<div style="font-size:11.5px; color:var(--brass)">${esc(l.jpn_name)}</div>` : ""}</div><span class="dialogue-line-id">#${esc(l.fmg_id)}</span></div>`)
                      .join("")}
                  </div>`
                : ""
            }
            <div class="world-card">
              <div class="section-kicker">NPCNAME.FMG (${fNpcs.length})</div>
              <h3 class="chapter-title">Canonical FMG Entity Names</h3>
              ${fNpcs
                .slice(0, 300)
                .map((n) => `<div style="padding:7px 0; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; gap:8px"><div><div>${esc(n.name)}</div>${n.jpn_name ? `<div style="font-size:11.5px; color:var(--brass)">${esc(n.jpn_name)}</div>` : ""}</div><span class="dialogue-line-id">#${esc(n.fmg_id)}</span></div>`)
                .join("")}
            </div>
          </div>`;
      }

      bindInteractiveChips(panel);
    }

    container.querySelectorAll("[data-world-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.worldFilter.tab = btn.dataset.worldTab;
        renderWorld(container, new URLSearchParams());
      });
    });
    container.querySelectorAll("[data-world-dlc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.worldFilter.dlc = btn.dataset.worldDlc;
        renderWorld(container, new URLSearchParams());
      });
    });
    document.getElementById("world-search-input").addEventListener("input", (e) => {
      state.worldFilter.q = e.target.value;
      updateWorldPanel();
    });

    updateWorldPanel();

    const targetId = params.get("id");
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(`world-${targetId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  }

  // VIEW 10: #search (Global Sub-15ms Instant Search Console)
  function renderSearch(container, params) {
    if (params.has("q")) {
      state.searchFilter.q = params.get("q") || "";
    }
    const topInput = document.getElementById("global-search-input");
    if (topInput && topInput.value !== state.searchFilter.q) {
      topInput.value = state.searchFilter.q;
    }

    const totalRecords = idx.searchDocs.length;
    const res = runGlobalSearch(state.searchFilter.q, state.searchFilter);
    const tc = res.typeCounts || {};

    // Collect subcategories within current matches
    const subSet = new Set();
    for (const r of res.results) {
      if (r.doc.category) subSet.add(r.doc.category);
    }
    const subOptions = Array.from(subSet).sort();

    const effDlc = state.searchFilter.dlc !== "All" ? state.searchFilter.dlc : state.globalDlc;
    const shown = res.results.slice(0, state.searchFilter.limit);

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px">
        <div>
          <div class="section-kicker">INSTANT ARCHIVE SEARCH ENGINE (${res.elapsedMs.toFixed(1)} MS ACROSS ${totalRecords.toLocaleString()} RECORDS)</div>
          <h1 class="page-title">${state.searchFilter.q ? `Results for “${esc(state.searchFilter.q)}”` : "Search The Paleblood Codex"}</h1>
        </div>
        <a href="${esc(state.lastNonSearchHash || "#overview")}" class="btn">Esc • Return to Reading</a>
      </div>

      <div class="try-query-row">
        <span class="chip-group-label">TRY QUERY:</span>
        ${BENCHMARK_QUERIES.map((q) => `<button type="button" class="query-chip" data-try-query="${esc(q)}">${esc(q)}</button>`).join("")}
      </div>

      <div class="filter-toolbar" style="flex-direction:column; align-items:stretch; gap:10px">
        <div style="display:flex; flex-wrap:wrap; gap:8px">
          ${["All", "Story", "Characters", "Endings", "Items", "Dialogue & Lore Notes", "World & Factions"]
            .map((t) => {
              const cnt = tc[t] || 0;
              return `<button type="button" class="pill-btn ${state.searchFilter.type === t ? "active" : ""}" data-srch-type="${esc(t)}">${esc(t)}${state.searchFilter.q ? ` (${cnt})` : ""}</button>`;
            })
            .join("")}
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px">
          <button type="button" class="pill-btn ${effDlc === "All" ? "active" : ""}" data-srch-dlc="All">All Expansions</button>
          <button type="button" class="pill-btn ${effDlc === "Base Game" ? "active" : ""}" data-srch-dlc="Base Game">Base Game</button>
          <button type="button" class="pill-btn ${effDlc === "The Old Hunters" ? "active-dlc" : ""}" data-srch-dlc="The Old Hunters">The Old Hunters</button>

          <select class="filter-select" id="srch-sub-select" aria-label="Filter Search Results by Subcategory">
            <option value="All">All Categories &amp; Speakers (${subOptions.length})</option>
            ${subOptions.map((s) => `<option value="${esc(s)}" ${state.searchFilter.sub === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
          </select>

          <span class="filter-count">
            ${state.searchFilter.q ? `Showing ${shown.length} of ${res.total} matches (${res.elapsedMs.toFixed(1)} ms)` : `Type in the top search bar or click a query above`}
          </span>
        </div>
      </div>

      <div id="search-results-list">
        ${
          !state.searchFilter.q
            ? `<div class="empty-state-card"><h3>Instant Offline Search Ready</h3><p>Search across ${totalRecords.toLocaleString()} indexed records spanning all 7 Chronological Eras, 10 Resolved Mysteries, ${(CHARS.characters || []).length} Character Dossiers, ${(ITEMS.items || []).length} Verbatim Items, and ${((DIALOGUE.meta && DIALOGUE.meta.total_lines) || 0).toLocaleString()} Dialogue &amp; World Lore Note lines.</p></div>`
            : shown.length === 0
            ? `<div class="empty-state-card"><h3>No Matches Found for “${esc(state.searchFilter.q)}”</h3><p>Try clearing content-type or expansion filters above.</p></div>`
            : shown
                .map(({ doc }) => {
                  return `
                    <article class="search-result-card" data-srch-href="${esc(doc.href)}" ${doc.isItem ? `data-srch-item="${esc(doc.id)}"` : ""}>
                      <div class="badge-row">
                        <span class="badge">${esc(doc.docType)}</span>
                        ${renderDlcBadge(doc.dlc)}
                        ${doc.fmgId !== null && doc.fmgId !== undefined ? `<span class="badge badge-fmg">FMG #${esc(doc.fmgId)}</span>` : ""}
                        <span style="font-size:12px; color:var(--brass)">${esc(doc.sub)}</span>
                      </div>
                      <h3 class="search-result-title">${buildHighlightedText(doc.title, res.tokens, 140)}</h3>
                      <div class="search-result-snippet">${buildHighlightedText(doc.body, res.tokens, 260)}</div>
                    </article>`;
                })
                .join("")
        }
      </div>
      ${
        res.total > shown.length
          ? `<div style="text-align:center; margin-top:16px"><button type="button" class="btn" id="srch-more-btn">Show More Matches (${res.total - shown.length} remaining)</button></div>`
          : ""
      }
    `;

    container.querySelectorAll("[data-try-query]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.tryQuery;
        state.searchFilter.q = q;
        state.searchFilter.type = "All";
        state.searchFilter.sub = "All";
        state.searchFilter.limit = 60;
        if (topInput) topInput.value = q;
        window.location.hash = `#search?q=${encodeURIComponent(q)}`;
      });
    });

    container.querySelectorAll("[data-srch-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.searchFilter.type = btn.dataset.srchType;
        state.searchFilter.sub = "All";
        renderSearch(container, new URLSearchParams());
      });
    });

    container.querySelectorAll("[data-srch-dlc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.searchFilter.dlc = btn.dataset.srchDlc;
        renderSearch(container, new URLSearchParams());
      });
    });

    document.getElementById("srch-sub-select").addEventListener("change", (e) => {
      state.searchFilter.sub = e.target.value;
      renderSearch(container, new URLSearchParams());
    });

    container.querySelectorAll("[data-srch-href]").forEach((card) => {
      card.addEventListener("click", () => {
        if (card.dataset.srchItem) {
          openItemDrawer(card.dataset.srchItem);
          return;
        }
        window.location.hash = card.dataset.srchHref;
      });
    });

    const moreBtn = document.getElementById("srch-more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("click", () => {
        state.searchFilter.limit += 80;
        renderSearch(container, new URLSearchParams());
      });
    }
  }

  // -------------------------------------------------------------------------
  // 8. Hash Router, Topbar Controls & Keyboard Shortcuts
  // -------------------------------------------------------------------------
  const ROUTE_TITLES = {
    overview: "Overview Dashboard",
    story: "The Complete Story",
    mysteries: "Mysteries Resolved",
    characters: "Character Encyclopedia",
    lineage: "Lineage Graph",
    endings: "All Possible Endings",
    dialogue: "Dialogue & Lore Notes Archive",
    items: "Complete Item Compendium",
    world: "World, Great Ones & Factions",
    search: "Global Archive Search",
  };

  function setBreadcrumb(text) {
    const el = document.getElementById("topbar-crumb");
    if (el) el.textContent = text;
  }

  function parseHash() {
    const raw = (window.location.hash || "#overview").slice(1);
    const [routePart, queryPart] = raw.split("?");
    const route = ROUTE_TITLES[routePart] ? routePart : "overview";
    const params = new URLSearchParams(queryPart || "");
    return { route, params };
  }

  function navigate() {
    const { route, params } = parseHash();
    if (route !== "search") {
      state.lastNonSearchHash = window.location.hash || "#overview";
    }

    document.querySelectorAll(".nav-item").forEach((a) => {
      a.classList.toggle("active", a.dataset.route === route);
    });
    document.getElementById("sidebar").classList.remove("mobile-open");

    setBreadcrumb(ROUTE_TITLES[route] || "Overview Dashboard");
    const container = document.getElementById("app-view");

    switch (route) {
      case "overview":
        renderOverview(container);
        break;
      case "story":
        renderStory(container, params);
        break;
      case "mysteries":
        renderMysteries(container, params);
        break;
      case "characters":
        renderCharacters(container, params);
        break;
      case "lineage":
        renderLineage(container, params);
        break;
      case "endings":
        renderEndings(container, params);
        break;
      case "dialogue":
        renderDialogue(container, params);
        break;
      case "items":
        renderItems(container, params);
        break;
      case "world":
        renderWorld(container, params);
        break;
      case "search":
        renderSearch(container, params);
        break;
      default:
        renderOverview(container);
    }
  }

  function populateSidebarCounts() {
    const setBadge = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    const erasCount = (STORY.eras || []).length;
    const mystCount = (STORY.mysteries_resolved || []).length;
    const endCount = (ENDINGS.endings || []).length;
    const charCount = (CHARS.characters || []).length;
    const linCount = ((WORLD.lineage_graph && WORLD.lineage_graph.nodes) || []).length;
    const worldCount =
      ((WORLD.outer_gods_and_divine_forces || []).length) +
      ((WORLD.factions_and_orders || []).length) +
      ((WORLD.regions || []).length);
    const dlgLines = (DIALOGUE.meta && DIALOGUE.meta.total_lines) || 0;
    const itemTotal = ((ITEMS.items || []).length) + ((ITEMS.loading_screens || []).length);

    setBadge("badge-eras", `${erasCount} Eras`);
    setBadge("badge-mysteries", String(mystCount));
    setBadge("badge-endings", String(endCount));
    setBadge("badge-characters", charCount.toLocaleString());
    setBadge("badge-lineage", linCount.toLocaleString());
    setBadge("badge-world", worldCount.toLocaleString());
    setBadge("badge-dialogue", dlgLines.toLocaleString());
    setBadge("badge-items", itemTotal.toLocaleString());

    const footerStats = document.getElementById("footer-corpus-stats");
    if (footerStats) {
      footerStats.textContent = `${((ITEMS.items || []).length).toLocaleString()} Items • ${dlgLines.toLocaleString()} Verbatim Lines`;
    }
  }

  function updateGlobalScopePill() {
    const btn = document.getElementById("global-scope-toggle");
    if (!btn) return;
    if (state.globalDlc === "All") {
      btn.innerHTML = `<span class="scope-base">Base</span><span class="scope-plus">+</span><span class="scope-dlc">The Old Hunters</span>`;
    } else if (state.globalDlc === "Base Game") {
      btn.innerHTML = `<span class="scope-base">Scope: Base Game Only</span>`;
    } else {
      btn.innerHTML = `<span class="scope-dlc">Scope: The Old Hunters Only</span>`;
    }
  }

  function initShellEvents() {
    window.addEventListener("hashchange", navigate);

    document.getElementById("brand-home-link").addEventListener("click", () => {
      window.location.hash = "#overview";
    });
    document.getElementById("brand-home-link").addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        window.location.hash = "#overview";
      }
    });

    document.getElementById("mobile-menu-btn").addEventListener("click", () => {
      document.getElementById("sidebar").classList.toggle("mobile-open");
    });

    document.getElementById("drawer-close-btn").addEventListener("click", closeDrawer);
    document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);

    // Global expansion scope cycler
    document.getElementById("global-scope-toggle").addEventListener("click", () => {
      const order = ["All", "Base Game", "The Old Hunters"];
      const next = order[(order.indexOf(state.globalDlc) + 1) % order.length];
      state.globalDlc = next;
      updateGlobalScopePill();
      navigate();
    });

    // Global topbar search input
    const searchInput = document.getElementById("global-search-input");
    searchInput.addEventListener("input", () => {
      state.searchFilter.q = searchInput.value;
      state.searchFilter.limit = 60;
      const { route } = parseHash();
      if (route !== "search") {
        window.location.hash = `#search?q=${encodeURIComponent(searchInput.value)}`;
      } else {
        renderSearch(document.getElementById("app-view"), new URLSearchParams());
      }
    });
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        state.searchFilter.q = searchInput.value;
        window.location.hash = `#search?q=${encodeURIComponent(searchInput.value)}`;
      } else if (e.key === "Escape") {
        searchInput.blur();
        if (parseHash().route === "search") {
          window.location.hash = state.lastNonSearchHash || "#overview";
        }
      }
    });

    // Global Ctrl+K / '/' / Escape shortcuts
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }
      if (
        e.key === "/" &&
        document.activeElement &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }
      if (e.key === "Escape") {
        const drawer = document.getElementById("source-drawer");
        if (drawer && drawer.classList.contains("open")) {
          closeDrawer();
          return;
        }
        if (parseHash().route === "search") {
          window.location.hash = state.lastNonSearchHash || "#overview";
        }
      }
    });
  }

  // Expose lightweight read-only diagnostic hook for automated verification suites
  window.BB_CODEX_API = {
    search: (q, filters) => runGlobalSearch(q, filters),
    getRecordCount: () => idx.searchDocs.length,
    resolveCharacter: (nm) => resolveCharacterByName(nm),
    resolveFaction: (nm) => resolveFactionByName(nm),
    openItem: (id) => openItemDrawer(id),
  };

  // Boot!
  buildIndexes();
  populateSidebarCounts();
  updateGlobalScopePill();
  initShellEvents();
  navigate();
})();
