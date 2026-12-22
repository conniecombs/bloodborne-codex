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
  const MEDIA = window.BB_MEDIA || { places: {}, characters: {}, items: {} };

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
      .replace(/[^\p{L}\p{M}\p{N}'\s]+/gu, " ")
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

  // -------------------------------------------------------------------------
  // 3b. Editorial Codex Media Helpers, Native Lightbox & In-Place Switchers
  // -------------------------------------------------------------------------
  const MEDIA_KIND_LABELS = {
    screenshot: "In-Game Screenshot",
    official_art: "Official Artwork",
    icon: "In-Game Icon",
    emblem: "Emblematic Relic",
  };

  function getMedia(section, id) {
    if (!section || !id) return [];
    const store = window.BB_MEDIA || MEDIA;
    const bucket = store && store[section];
    if (!bucket || !Object.prototype.hasOwnProperty.call(bucket, id)) return [];
    const list = bucket[id];
    if (!Array.isArray(list)) return [];
    return list.filter((img) => img && typeof img.file === "string" && img.file.trim().length > 0);
  }

  function getMediaKindLabel(kind) {
    return MEDIA_KIND_LABELS[kind] || "Archival Image";
  }

  function renderMediaGameBadge(game) {
    const g = String(game || "").trim();
    if (!g) return "";
    const low = g.toLowerCase();
    if (low === "both") {
      return `<span class="badge badge-both">Base &amp; The Old Hunters</span>`;
    }
    if (low.includes("old hunter") || low === "dlc") {
      return `<span class="badge badge-dlc">${esc(g)}</span>`;
    }
    return `<span class="badge badge-base">${esc(g)}</span>`;
  }

  function safeObjectPosition(pos, fallback = "50% 20%") {
    const s = typeof pos === "string" ? pos.trim() : "";
    return /^[0-9a-zA-Z%.\s-]+$/.test(s) ? s : fallback;
  }

  function safeExternalUrl(url) {
    const s = typeof url === "string" ? url.trim() : "";
    return /^https?:\/\//i.test(s) ? s : "";
  }

  function mediaDimsAttrs(img) {
    const w = Number(img && img.width);
    const h = Number(img && img.height);
    return Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0
      ? ` width="${Math.round(w)}" height="${Math.round(h)}"`
      : "";
  }

  function getPortraitCaptionParts(img) {
    const label = (img && img.label ? String(img.label) : "").trim();
    const rawCap = (img && img.caption ? String(img.caption) : "").trim();
    const cap = rawCap && rawCap.toLowerCase() !== label.toLowerCase()
      ? rawCap
      : (!label ? (img && img.alt ? String(img.alt) : "").trim() : "");
    return { label, cap };
  }

  function getMediaEntityTitle(section, id) {
    if (section === "characters") return idx.charById.get(id)?.name || "";
    if (section === "places") return idx.regionById.get(id)?.name || "";
    if (section === "items") {
      const it = idx.itemById.get(id);
      if (it) return it.variant_label ? `${it.name} (${it.variant_label})` : it.name;
      return idx.loadingById.get(id)?.name || "";
    }
    return "";
  }

  const lightboxState = {
    section: "",
    id: "",
    images: [],
    index: 0,
    opener: null,
  };

  function ensureMediaLightbox() {
    let dlg = document.getElementById("media-lightbox");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "media-lightbox";
    dlg.className = "media-lightbox";
    dlg.setAttribute("aria-labelledby", "media-lightbox-title");
    dlg.innerHTML = `
      <div class="media-lightbox-shell">
        <div class="media-lightbox-header">
          <div class="media-lightbox-heading">
            <h2 id="media-lightbox-title" class="media-lightbox-title"></h2>
            <div id="media-lightbox-badges" class="badge-row"></div>
          </div>
          <button type="button" class="media-lightbox-close" data-lightbox-close aria-label="Close image viewer (Esc)">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><use href="#icon-close"></use></svg>
          </button>
        </div>
        <div id="media-lightbox-stage" class="media-lightbox-stage">
          <button type="button" class="media-lightbox-nav media-lightbox-prev" data-lightbox-prev aria-label="Previous image" hidden>&#8249;</button>
          <figure id="media-lightbox-figure" class="media-lightbox-figure">
            <img id="media-lightbox-img" class="media-lightbox-img" loading="eager" decoding="async" alt="" />
          </figure>
          <button type="button" class="media-lightbox-nav media-lightbox-next" data-lightbox-next aria-label="Next image" hidden>&#8250;</button>
        </div>
        <div class="media-lightbox-footer">
          <p id="media-lightbox-caption" class="media-lightbox-caption"></p>
          <div class="media-lightbox-meta">
            <a id="media-lightbox-source" class="media-lightbox-source" target="_blank" rel="noopener noreferrer" hidden></a>
            <div id="media-lightbox-thumbs" class="media-lightbox-thumbs" role="group" aria-label="Select image" hidden></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);

    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) {
        dlg.close();
        return;
      }
      if (!e.target || typeof e.target.closest !== "function") return;
      if (e.target.closest("[data-lightbox-close]")) {
        dlg.close();
        return;
      }
      if (e.target.closest("[data-lightbox-prev]")) {
        stepMediaLightbox(-1);
        return;
      }
      if (e.target.closest("[data-lightbox-next]")) {
        stepMediaLightbox(1);
        return;
      }
      const jumpBtn = e.target.closest("[data-lightbox-jump]");
      if (jumpBtn) {
        const jumpIdx = Number(jumpBtn.dataset.lightboxJump);
        if (Number.isInteger(jumpIdx)) {
          lightboxState.index = jumpIdx;
          renderMediaLightboxSlide();
        }
      }
    });

    dlg.addEventListener("keydown", (e) => {
      if (lightboxState.images.length > 1) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          e.stopPropagation();
          stepMediaLightbox(-1);
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          e.stopPropagation();
          stepMediaLightbox(1);
          return;
        }
      }
      if (e.key === "Escape" || e.key === "/" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.stopPropagation();
      }
    });

    dlg.addEventListener("close", () => {
      const imgEl = dlg.querySelector("#media-lightbox-img");
      if (imgEl) imgEl.removeAttribute("src");
      const opener = lightboxState.opener;
      lightboxState.opener = null;
      if (opener && opener.isConnected && typeof opener.focus === "function") {
        opener.focus({ preventScroll: true });
      }
    });

    return dlg;
  }

  const mediaLightboxEl = ensureMediaLightbox();

  function renderMediaLightboxSlide() {
    const dlg = ensureMediaLightbox();
    const imgs = lightboxState.images;
    if (!imgs.length) return;
    const total = imgs.length;
    const curIdx = ((lightboxState.index % total) + total) % total;
    lightboxState.index = curIdx;
    const img = imgs[curIdx];

    const entityTitle = getMediaEntityTitle(lightboxState.section, lightboxState.id);
    const titleEl = dlg.querySelector("#media-lightbox-title");
    const badgesEl = dlg.querySelector("#media-lightbox-badges");
    const stageEl = dlg.querySelector("#media-lightbox-stage");
    const figEl = dlg.querySelector("#media-lightbox-figure");
    const imgEl = dlg.querySelector("#media-lightbox-img");
    const capEl = dlg.querySelector("#media-lightbox-caption");
    const srcEl = dlg.querySelector("#media-lightbox-source");
    const prevBtn = dlg.querySelector("[data-lightbox-prev]");
    const nextBtn = dlg.querySelector("[data-lightbox-next]");
    const thumbsEl = dlg.querySelector("#media-lightbox-thumbs");

    const titleText = entityTitle
      ? (img.label && img.label.toLowerCase() !== entityTitle.toLowerCase() ? `${entityTitle} — ${img.label}` : entityTitle)
      : (img.label || img.alt || "Archival Plate");
    if (titleEl) titleEl.textContent = titleText;

    if (badgesEl) {
      const badgeParts = [];
      if (img.game) badgeParts.push(renderMediaGameBadge(img.game));
      badgeParts.push(`<span class="badge badge-media-kind">${esc(getMediaKindLabel(img.kind))}</span>`);
      if (total > 1) {
        badgeParts.push(`<span class="badge badge-fmg">${curIdx + 1} / ${total}</span>`);
      }
      badgesEl.innerHTML = badgeParts.join("");
    }

    if (stageEl) stageEl.classList.toggle("is-single", total <= 1);
    const isCompactSpecimen =
      img.kind === "icon" ||
      (img.kind === "emblem" && Number(img.width) > 0 && Number(img.height) > 0 && Number(img.width) <= 260 && Number(img.height) <= 260);
    if (figEl) figEl.classList.toggle("is-icon", Boolean(isCompactSpecimen));
    if (imgEl) {
      imgEl.src = img.file;
      imgEl.alt = img.alt || titleText;
      const w = Number(img.width);
      const h = Number(img.height);
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        imgEl.width = Math.round(w);
        imgEl.height = Math.round(h);
      } else {
        imgEl.removeAttribute("width");
        imgEl.removeAttribute("height");
      }
    }

    const capText = (img.caption || img.alt || "").trim();
    if (capEl) {
      capEl.textContent = capText;
      capEl.hidden = !capText;
    }

    const href = safeExternalUrl(img.source_url);
    if (srcEl) {
      if (href) {
        srcEl.href = href;
        srcEl.textContent = `Source: ${img.source_name || "External Archive"} \u2197`;
        srcEl.hidden = false;
      } else {
        srcEl.removeAttribute("href");
        srcEl.textContent = "";
        srcEl.hidden = true;
      }
    }

    if (prevBtn) prevBtn.hidden = total <= 1;
    if (nextBtn) nextBtn.hidden = total <= 1;

    if (thumbsEl) {
      if (total > 1) {
        thumbsEl.hidden = false;
        thumbsEl.innerHTML = imgs
          .map(
            (im, i) => `
          <button type="button" class="media-lightbox-thumb${i === curIdx ? " is-active" : ""}" data-lightbox-jump="${i}" aria-pressed="${i === curIdx ? "true" : "false"}">${esc(im.label || im.game || `View ${i + 1}`)}</button>
        `
          )
          .join("");
      } else {
        thumbsEl.hidden = true;
        thumbsEl.replaceChildren();
      }
    }
  }

  function stepMediaLightbox(delta) {
    if (lightboxState.images.length <= 1) return;
    lightboxState.index = (lightboxState.index + delta + lightboxState.images.length) % lightboxState.images.length;
    renderMediaLightboxSlide();
  }

  function openMediaLightbox(section, id, startIndex = 0, opener = document.activeElement) {
    const imgs = getMedia(section, id);
    if (!imgs.length) return;
    const dlg = ensureMediaLightbox();
    lightboxState.section = section;
    lightboxState.id = id;
    lightboxState.images = imgs;
    lightboxState.index = Math.max(0, Math.min(imgs.length - 1, Number(startIndex) || 0));
    lightboxState.opener = opener || null;
    renderMediaLightboxSlide();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector("[data-lightbox-close]")?.focus({ preventScroll: true });
  }

  function switchMediaInPlace(switcherEl, targetIdx) {
    const section = switcherEl.dataset.mediaSwitcher;
    const id = switcherEl.dataset.entityId;
    const imgs = getMedia(section, id);
    if (!imgs.length || targetIdx < 0 || targetIdx >= imgs.length) return;
    const img = imgs[targetIdx];

    if (section === "characters") {
      const trigger = switcherEl.querySelector(".dossier-portrait-trigger");
      const imgEl = switcherEl.querySelector(".dossier-portrait-img");
      const emblemPill = switcherEl.querySelector(".media-emblem-pill");
      const labelEl = switcherEl.querySelector(".dossier-portrait-label");
      const capEl = switcherEl.querySelector(".dossier-portrait-captext");
      const entityName = getMediaEntityTitle("characters", id);
      if (imgEl) {
        imgEl.src = img.file;
        imgEl.alt = img.alt || entityName;
        imgEl.style.objectPosition = safeObjectPosition(img.position, "50% 20%");
        const w = Number(img.width);
        const h = Number(img.height);
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
          imgEl.width = Math.round(w);
          imgEl.height = Math.round(h);
        } else {
          imgEl.removeAttribute("width");
          imgEl.removeAttribute("height");
        }
      }
      if (trigger) {
        trigger.dataset.lightboxIndex = String(targetIdx);
        trigger.classList.toggle("is-emblem", img.kind === "emblem");
        trigger.setAttribute("aria-label", `Inspect full image: ${img.alt || entityName}`);
      }
      if (emblemPill) emblemPill.hidden = img.kind !== "emblem";
      const { label, cap } = getPortraitCaptionParts(img);
      if (labelEl) {
        labelEl.textContent = label;
        labelEl.hidden = !label;
      }
      if (capEl) {
        capEl.textContent = cap;
        capEl.hidden = !cap;
      }
      switcherEl.querySelectorAll(".dossier-thumb-btn").forEach((btn) => {
        const isActive = Number(btn.dataset.switchMediaIndex) === targetIdx;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
      });
    } else if (section === "places") {
      const trigger = switcherEl.querySelector(".region-vista-trigger");
      const imgEl = switcherEl.querySelector(".region-vista-img");
      const capEl = switcherEl.querySelector(".region-vista-caption");
      const entityName = getMediaEntityTitle("places", id);
      if (imgEl) {
        imgEl.src = img.file;
        imgEl.alt = img.alt || entityName;
        imgEl.style.objectPosition = safeObjectPosition(img.position, "50% 45%");
        const w = Number(img.width);
        const h = Number(img.height);
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
          imgEl.width = Math.round(w);
          imgEl.height = Math.round(h);
        } else {
          imgEl.removeAttribute("width");
          imgEl.removeAttribute("height");
        }
      }
      if (trigger) {
        trigger.dataset.lightboxIndex = String(targetIdx);
        trigger.setAttribute("aria-label", `Inspect full vista: ${img.alt || entityName}`);
      }
      if (capEl) {
        capEl.textContent = img.label || img.caption || entityName;
      }
      switcherEl.querySelectorAll(".region-vista-pill").forEach((btn) => {
        const isActive = Number(btn.dataset.switchMediaIndex) === targetIdx;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-pressed", String(isActive));
      });
    }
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
      const focused = document.activeElement;
      (document.querySelector(".source-drawer.open") || document.body).appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      focused?.focus({preventScroll:true});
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
        category: "Central Mystery",
        id: myst.id,
        idFold: fold(myst.id.replace(/_/g, " ")),
        title: myst.title,
        titleFold: fold(primaryNoParen || myst.title),
        coreTitleFold: fold(primaryNoParen || myst.title),
        definedSubjectFold: definedSubject,
        personClauseFold: "",
        personBareFold: "",
        aliasFold: fold(`${parenPart} ${(myst.key_figures || []).join(" ")}`),
        sub: "Central Mystery · " + myst.evidence,
        subFold: fold(myst.question || ""),
        body: stripMd(`${myst.answer_short} ${myst.reason} ${myst.counterpoint} ${myst.question || ""} ${myst.answer || ""}`),
        bodyFold: fold(stripMd(`${myst.answer_short} ${myst.reason} ${myst.counterpoint} ${myst.question || ""} ${myst.answer || ""} ${citeText}`)),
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
            cut: ln.cut,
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
      if (!dlcMatches(doc.dlc, filterDlc) || !statusMatches(filters.status,doc.cut)) continue;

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

  // Non-citation links can offer a set of variants. Quotations always use pinned IDs.
  function resolveItemCandidates(sourceName) {
    const candidates = idx.itemsByNameFold.get(fold(sourceName)) || [];
    return { active: candidates[0], siblings: candidates };
  }

  let returnControl = null;
  let drawerOrigin = "";
  let lastTitle = "";

  function openDrawerShell(kickerText, innerHtml, record) {
    const drawer = document.getElementById("source-drawer");
    if (!drawer.classList.contains("open")) {
      returnControl = document.activeElement;
      lastTitle = document.title;
      drawerOrigin = withoutRecord();
    }
    const recordLink = record || "";
    const view = document.getElementById("drawer-body");
    document.getElementById("drawer-kicker").textContent = kickerText;
    view.innerHTML = innerHtml;
    if (recordLink) {
      const copy = document.createElement("button");
      copy.className = "btn";
      copy.type = "button";
      copy.textContent = "Copy record link";
      copy.addEventListener("click", () => copyTextToClipboard(new URL(record, location.href).href, copy));
      (view.querySelector(".badge-row:has(.btn)") || view).append(copy);
      rememberRecord(record);
    }
    document.getElementById("drawer-backdrop").hidden = false;
    drawer.classList.add("open");
    drawer.inert = false;
    drawer.setAttribute("aria-hidden", "false");

    document.title = (view.querySelector("h2")?.textContent || "Record") + " · The Paleblood Codex";
    view.scrollTop = 0;
    setDrawerFocus();
  }

  // Spoiler protection can temporarily hide a restored drawer. Keep the
  // reveal controls reachable until the reader opts in.
  function setDrawerFocus() {
    const drawer = document.getElementById("source-drawer");
    if (!drawer.classList.contains("open")) return;
    const visible = !drawer.classList.contains("ar-hidden");
    document.body.classList.toggle("bb-inspecting",visible);
    document.querySelector(".app-shell").inert = visible;
    if (visible && !drawer.contains(document.activeElement) && !document.querySelector("dialog[open]")) {
      document.getElementById("drawer-close-btn").focus({preventScroll:true});
    }
  }

  function closeDrawer(onNavigation = false) {
    const drawer = document.getElementById("source-drawer");
    if (!drawer.classList.contains("open")) return;
    document.querySelector(".app-shell").inert = false;
    const origin = returnControl?.isConnected && returnControl !== document.body ? returnControl : document.getElementById("app-view");
    origin.focus({preventScroll:true});
    drawer.classList.remove("open");
    drawer.inert = true;
    drawer.setAttribute("aria-hidden", "true");
    document.getElementById("drawer-body").replaceChildren();
    document.getElementById("drawer-backdrop").hidden = true;
    document.body.classList.remove("bb-inspecting");
    document.title = lastTitle;
    if (!onNavigation) {
      if (history.state?.bbOverlay) { suppressOverlayReturn = true; history.back(); }
      else { replaceAddress(drawerOrigin); history.replaceState({...history.state,bbDirect:false},"",location.href); pageTitle(parseHash().route,parseHash().params); }
    }
  }

  function openItemDrawer(itemOrId, quoteHint = "") {
    const item = typeof itemOrId === "string" ? idx.itemById.get(itemOrId) : itemOrId;
    if (!item) return;

    const siblings = idx.itemsByNameFold.get(fold(item.name)) || [item];
    const linkedCharIds = (XREF.item_to_chars && XREF.item_to_chars[item.id]) || [];
    const linkedChars = linkedCharIds.map((cid) => idx.charById.get(cid)).filter(Boolean);

    let switcherHtml = "";
    if (siblings.length > 1) {
      const anySibIcon = siblings.some((sib) => getMedia("items", sib.id).length > 0);
      switcherHtml = `
        <div class="variant-switcher">
          <div class="variant-switcher-label">Distinct FMG Archive Records Named "${esc(item.name)}" (${siblings.length})</div>
          ${
            anySibIcon
              ? `<div class="variant-sibling-grid">
                  ${siblings
                    .map((sib, i) => {
                      const sibIcon = getMedia("items", sib.id)[0] || null;
                      return `
                        <div class="variant-sibling-card${sib.id === item.id ? " is-active" : ""}">
                          ${
                            sibIcon
                              ? `<button type="button" class="compare-item-icon" data-lightbox-section="items" data-lightbox-id="${esc(sib.id)}" data-lightbox-index="0" aria-label="Inspect icon for ${esc(sib.name)} (#${i + 1})">
                                  <img src="${esc(sibIcon.file)}" alt="${esc(sibIcon.alt || sib.name)}" loading="lazy" decoding="async"${mediaDimsAttrs(sibIcon)} />
                                  <span class="media-expand-hint" aria-hidden="true">&#10530;</span>
                                </button>`
                              : ""
                          }
                          <button type="button" class="pill-btn variant-sibling-btn ${sib.id === item.id ? "active" : ""}" data-open-item-id="${esc(sib.id)}">
                            #${i + 1}: ${esc(sib.variant_label || "FMG #" + sib.fmg_id)}
                          </button>
                        </div>`;
                    })
                    .join("")}
                </div>`
              : `<div class="badge-row">
                  ${siblings
                    .map(
                      (sib, i) => `
                    <button type="button" class="pill-btn ${sib.id === item.id ? "active" : ""}" data-open-item-id="${esc(sib.id)}">
                      #${i + 1}: ${esc(sib.variant_label || "FMG #" + sib.fmg_id)}
                    </button>`
                    )
                    .join("")}
                </div>`
          }
        </div>
      `;
    }

    const citationString = `${item.name}${item.variant_label ? " [" + item.variant_label + "]" : ""} (Bloodborne FMG #${item.fmg_id ?? "N/A"}):\n"${stripMd(item.caption || item.info || "")}"`;
    const primaryItemIcon = getMedia("items", item.id)[0] || null;
    const itemMetaHeaderHtml = `
      <div class="badge-row">
        ${renderDlcBadge(item.dlc)}
        <span class="badge">${esc(item.category)}</span>
        ${item.subcategory ? `<span class="badge">${esc(item.subcategory)}</span>` : ""}
        ${item.fmg_id !== null && item.fmg_id !== undefined ? `<span class="badge badge-fmg">FMG #${esc(item.fmg_id)}</span>` : ""}
      </div>
      <h2 class="drawer-title" id="drawer-title" data-archive-item="${esc(item.id)}">${esc(item.name)}</h2>
      ${item.variant_label ? `<div class="drawer-info-line">${esc(item.variant_label)}</div>` : ""}
    `;

    const html = `
      ${
        primaryItemIcon
          ? `
        <div class="drawer-item-head">
          <button type="button" class="drawer-item-specimen" data-lightbox-section="items" data-lightbox-id="${esc(item.id)}" data-lightbox-index="0" aria-label="Inspect full icon: ${esc(primaryItemIcon.alt || item.name)}">
            <img src="${esc(primaryItemIcon.file)}" alt="${esc(primaryItemIcon.alt || item.name)}" loading="eager" decoding="async"${mediaDimsAttrs(primaryItemIcon)} />
            <span class="media-expand-hint" aria-hidden="true">&#10530;</span>
          </button>
          <div class="drawer-item-head-info">
            ${itemMetaHeaderHtml}
          </div>
        </div>`
          : itemMetaHeaderHtml
      }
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

    openDrawerShell(`VERBATIM ITEM RECORD • ${(item.category || "ITEM").toUpperCase()}`, html, `#items?id=${encodeURIComponent(item.id)}`);

    const bodyEl = document.getElementById("drawer-body");
    const copyBtn = document.getElementById("drawer-copy-citation-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyTextToClipboard(citationString, copyBtn));
    }
    bodyEl.querySelectorAll("[data-open-item-id]").forEach((btn) => {
      btn.addEventListener("click", () => openItemDrawer(btn.dataset.openItemId, quoteHint));
    });
    bodyEl.querySelectorAll("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", () => closeDrawer(true));
    });
  }

  function openLoadingOriginDrawer(lsOrId) {
    const ls = typeof lsOrId === "string" ? idx.loadingById.get(lsOrId) : lsOrId;
    if (!ls) return;
    const citationString = `${ls.name}${ls.jpn_name ? " (" + ls.jpn_name + ")" : ""} (Bloodborne Menu FMG #${ls.fmg_id ?? "N/A"}):\n"${stripMd(ls.caption || "")}"`;
    const ldIcon = getMedia("items", ls.id)[0] || null;
    const ldHeaderHtml = `
      <div class="badge-row">
        ${renderDlcBadge(ls.dlc)}
        <span class="badge">${esc(ls.category || "Hunter Creation Origin & Menu Lore")}</span>
        ${ls.fmg_id !== null && ls.fmg_id !== undefined ? `<span class="badge badge-fmg">FMG #${esc(ls.fmg_id)}</span>` : ""}
      </div>
      <h2 class="drawer-title" id="drawer-title" data-archive-item="${esc(ls.id)}">${esc(ls.name)}</h2>
      ${ls.jpn_name ? `<div class="drawer-info-line">${esc(ls.jpn_name)}</div>` : ""}
    `;
    const html = `
      ${
        ldIcon
          ? `
        <div class="drawer-item-head">
          <button type="button" class="drawer-item-specimen" data-lightbox-section="items" data-lightbox-id="${esc(ls.id)}" data-lightbox-index="0" aria-label="Inspect full image: ${esc(ldIcon.alt || ls.name)}">
            <img src="${esc(ldIcon.file)}" alt="${esc(ldIcon.alt || ls.name)}" loading="eager" decoding="async"${mediaDimsAttrs(ldIcon)} />
            <span class="media-expand-hint" aria-hidden="true">&#10530;</span>
          </button>
          <div class="drawer-item-head-info">
            ${ldHeaderHtml}
          </div>
        </div>`
          : ldHeaderHtml
      }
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
    openDrawerShell("VERBATIM MENU & HUNTER ORIGIN RECORD", html, `#items?scope=Loading&loading=${encodeURIComponent(ls.id)}`);
    const copyBtn = document.getElementById("drawer-copy-origin-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyTextToClipboard(citationString, copyBtn));
    }
  }

  function lineHref(speaker, start, end) {
    const p = new URLSearchParams({speaker, line:start});
    if (end && Number(end) !== Number(start)) p.set("end",end);
    return "#dialogue?" + p;
  }

  function lineCredit(speaker, section, ln) {
    return `Bloodborne · ${speaker.name} · ${section.context} · #${ln.fmg_id}${ln.cut ? " · Cut / unused" : ""}`;
  }

  function lineTools(speaker, section, ln) {
    const hash = lineHref(speaker.speaker_id, ln.fmg_id);
    const label = lineCredit(speaker, section, ln);
    return `<div class="bb-copy-tools">
      <button type="button" class="copy-mini-btn" data-copy-text="${esc(label + '\n' + ln.text)}" aria-label="Copy quote ${esc(ln.fmg_id)}">Copy</button>
      <button type="button" class="copy-mini-btn" data-copy-text="${esc(new URL(hash, location.href).href)}" aria-label="Copy link to line ${esc(ln.fmg_id)}">Link</button>
    </div>`;
  }

  function statusBadge(record) {
    return record.cut ? '<span class="badge badge-crimson">Cut / unused</span>' : "";
  }

  function openSpeakerExcerptDrawer(speaker, start, end = start) {
    if (!speaker) return;
    const lines = speaker.sections.flatMap(section =>
      section.lines.map(line => ({ section, context:section.context, line })));
    const first = lines.findIndex(r => String(r.line.fmg_id) === String(start));
    const last = lines.findIndex(r => String(r.line.fmg_id) === String(end));
    if (first < 0 || last < first) return;
    const displayLines = lines.slice(first, last + 1);
    const href = lineHref(speaker.speaker_id, start, end);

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
      <p>Selected passage · #${esc(start)}${last !== first ? "–" + esc(end) : ""}</p>
      <div class="verbatim-box" style="font-family:var(--font-sans); font-size:14.2px">
        ${displayLines
          .map(
            (m) => `
          <div style="padding:8px 0; border-bottom:1px solid var(--border-subtle)">
            <div style="font-size:11px; color:var(--brass); margin-bottom:2px">
              ${esc(m.context)} ${m.line.fmg_id ? `• <span style="font-family:var(--font-mono)">FMG #${esc(m.line.fmg_id)}</span>` : ""}
            </div>
            ${statusBadge(m.line)}
            <div data-archive-speaker="${esc(speaker.speaker_id)}" data-archive-line="${esc(m.line.fmg_id)}" style="color:var(--ivory-bright)">${formatFmgDialogueHtml(m.line.text)}</div>
            ${lineTools(speaker, m.section, m.line)}
            ${m.line.notes ? `<div style="font-size:11.5px; color:var(--eldritch-teal); margin-top:2px">${esc(m.line.notes)}</div>` : ""}
          </div>`
          )
          .join("")}
      </div>
      <div class="badge-row" style="margin-bottom:18px">
        <a href="${esc(href)}" class="btn btn-primary" data-close-drawer="1">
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

    openDrawerShell("Dialogue and lore notes", html, href);
    document.querySelectorAll("#drawer-body [data-copy-text]").forEach(button =>
      button.addEventListener("click", () => copyTextToClipboard(button.dataset.copyText, button)));
    document.getElementById("drawer-body").querySelectorAll("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", () => closeDrawer(true));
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
      el.addEventListener("click", () => closeDrawer(true));
    });
  }

  function renderCitationChips(citations, label = "Primary sources") {
    if (!citations?.length) return "";
    return `<div class="chip-group bb-sources">
      ${label ? `<span class="chip-group-label">${esc(label)}</span>` : ""}
      ${citations.map((c,i) => {
        if (!c.verified) return `<span class="badge">Source under review · ${esc(c.source)}</span>`;
        const first = c.line_ids?.[0];
        const last = c.line_ids?.at(-1);
        const locator = c.item_id ? "#" + idx.itemById.get(c.item_id).fmg_id :
          "#" + first + (last !== first ? "–" + last : "");
        return `<button type="button" class="cite-chip" data-cite-idx="${i}" data-cite-source="${esc(c.source)}"
          data-cite-type="${esc(c.type)}" data-cite-quote="${esc(c.quote)}" data-item-id="${esc(c.item_id)}" data-speaker-id="${esc(c.speaker_id)}"
          data-start="${esc(first)}" data-end="${esc(last)}" aria-haspopup="dialog">
          <span class="cite-chip-type">${esc(c.type)}</span><span>${esc(c.source)} · ${esc(locator)}</span>${statusBadge(c)}
        </button>`;
      }).join("")}
    </div>`;
  }

  // Only attach a local note where we can locate the quoted words in this paragraph.
  // The complete source list remains in its original editorial order below the essay.
  function essayHtml(body, citations) {
    const normalize = text => foldNoPunct(stripMd(text)).replaceAll("'", "");
    return body.split(/\n\s*\n/).map(paragraph => {
      const plain = normalize(paragraph);
      const sources = citations.filter(c => {
        const quote = normalize(c.quote);
        return quote.length > 20 && plain.includes(quote);
      });
      let boundary = 75;
      const excerpt = paragraph.replace(/([.!?][”"’*]*)\s+(?=[A-Z*])/g, (end, punctuation, offset) => {
        const soFar = paragraph.slice(0,offset + punctuation.length);
        if (soFar.split(/\s+/).length < boundary || (soFar.match(/\*/g) || []).length % 2 ||
            (soFar.match(/\x60/g) || []).length % 2 || (soFar.match(/"/g) || []).length % 2) return end;
        boundary = soFar.split(/\s+/).length + 75;
        return punctuation + "\n\n";
      });
      return renderParagraphs(excerpt) + renderCitationChips(sources, "In this passage");
    }).join("");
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
        const data = btn.dataset;
        if (data.itemId) openItemDrawer(data.itemId);
        else openSpeakerExcerptDrawer(idx.speakerById.get(data.speakerId), data.start, data.end);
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
        const options = resolveItemCandidates(btn.dataset.openItem);
        const active = options.siblings.find(i => XREF.char_to_items[btn.dataset.figure]?.includes(i.id)) || options.active;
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
    const introPreview = "Follow the hunt from the first Pthumerian tombs to the Fishing Hamlet. Read the story in order, trace a character, or check an interpretation against the words of a hunter.";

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
          <div class="section-kicker">Bloodborne &amp; The Old Hunters</div>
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
        <a class="metric-card" href="#story">
          <div class="metric-value">${totalEras} Eras</div>
          <div class="metric-label">Chronological History</div>
          <div class="metric-sub">${totalChapters} Chapters • ${totalMysteries} Mysteries</div>
        </a>
        <a class="metric-card" href="#characters">
          <div class="metric-value">${totalChars.toLocaleString()}</div>
          <div class="metric-label">Character Dossiers</div>
          <div class="metric-sub">Great Ones, Byrgenwerth, Hunters &amp; DLC</div>
        </a>
        <a class="metric-card" href="#items">
          <div class="metric-value">${totalItems.toLocaleString()}</div>
          <div class="metric-label">Items</div>
          <div class="metric-sub">${ITEMS.meta.base_count} Base • ${ITEMS.meta.dlc_count} Old Hunters • ${totalLoad} additional origins</div>
        </a>
        <a class="metric-card" href="#dialogue">
          <div class="metric-value">${totalLines.toLocaleString()}</div>
          <div class="metric-label">Dialogue &amp; Lore Notes</div>
          <div class="metric-sub">${totalSpeakers} collections • ${DIALOGUE.meta.cut_lines} lines marked cut</div>
        </a>
        <a class="metric-card" href="#endings">
          <div class="metric-value">${totalEndings === 4 ? "3 + 1" : totalEndings}</div>
          <div class="metric-label">Endings and finale</div>
          <div class="metric-sub">Three base endings and the expansion finale</div>
        </a>
        <a class="metric-card" href="#lineage">
          <div class="metric-value">${lineageNodes}</div>
          <div class="metric-label">Lineage Nodes Mapped</div>
          <div class="metric-sub">${lineageEdges} Institutional, Blood &amp; Eldritch Bonds</div>
        </a>
      </section>

      ${
        introParagraphs.length > 1
          ? `
        <details class="essay-accordion">
          <summary>Read the introduction and notes on sources</summary>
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
          <div class="section-kicker" style="color:var(--crimson-bright)">Scope and methods</div>
          <div class="prose">${renderParagraphs(ov.dlc_scope_note)}</div>
        </section>`
          : ""
      }

      ${
        umbilicalCords.length > 0
          ? `
        <section style="margin-bottom:28px">
          <div class="section-kicker">PRIMARY-SOURCE ARTIFACT SHOWCASE • FOUR DISTINCT FMG RECORDS</div>
          <h2 class="page-title">One Third of Umbilical Cord · Four records</h2>
          <p class="page-lead">The name stays the same. The descriptions lead to four different stories. Open any record to switch between them.</p>
          <div class="card-grid" style="grid-template-columns: repeat(${Math.min(4, umbilicalCords.length)}, minmax(0, 1fr))">
            ${umbilicalCords
              .map((cord) => {
                const cordIcon = getMedia("items", cord.id)[0] || null;
                const cordHead = `
                  <div class="badge-row">
                    <span class="badge badge-crimson">Third Cord</span>
                    ${cord.fmg_id ? `<span class="badge badge-fmg">#${esc(cord.fmg_id)}</span>` : ""}
                  </div>
                  <h3 class="entity-card-title" style="font-size:16.5px">${esc(cord.name)}</h3>
                  <div class="entity-card-sub">${esc(cord.variant_label || "Unique FMG Variant")}</div>
                `;
                return `
              <button type="button" class="entity-card${cordIcon ? " has-item-icon" : ""}" aria-haspopup="dialog" data-inspect-item-id="${esc(cord.id)}">
                <div>
                  ${
                    cordIcon
                      ? `<div class="item-card-head">
                          <img class="item-card-icon" src="${esc(cordIcon.file)}" alt="${esc(cordIcon.alt || cord.name)}" loading="lazy" decoding="async"${mediaDimsAttrs(cordIcon)} />
                          <div class="item-card-head-text">${cordHead}</div>
                        </div>`
                      : cordHead
                  }
                  <div class="entity-card-excerpt">${escMd(cord.caption || "")}</div>
                </div>
                <div class="entity-card-footer">
                  <span>GoodsCaption.fmg</span>
                  <span style="color:var(--brass)">Inspect Record →</span>
                </div>
              </button>`;
              })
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

    container.querySelectorAll("[data-inspect-item-id]").forEach((el) => {
      el.addEventListener("click", () => openItemDrawer(el.dataset.inspectItemId));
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

    const reqEra = idx.chapterById.get(params.get("chapter"))?.eraId || params.get("era") || state.storyEraId;
    const activeEra = eras.find((e) => e.id === reqEra) || eras[0];
    state.storyEraId = activeEra.id;
    const activeIdx = eras.indexOf(activeEra);
    const prevEra = activeIdx > 0 ? eras[activeIdx - 1] : null;
    const nextEra = activeIdx < eras.length - 1 ? eras[activeIdx + 1] : null;

    container.innerHTML = `
      <div class="section-kicker">CHRONOLOGICAL MASTER CHRONICLE</div>
      <h1 class="page-title">The Complete Story of Bloodborne &amp; The Old Hunters</h1>
      <p class="page-lead">Each chapter is an interpretation of events. Open a source to check the original wording. Dialogue marked “Cut / unused” survives in the archive and may never be heard during play.</p>

      <div class="era-rail" role="group">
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
            <article class="chapter-card" data-archive-chapter="${esc(chp.id)}" id="chapter-${esc(chp.id)}">
              <div class="badge-row">
                <span class="badge badge-crimson">Chapter ${esc(chp.number || idxNum + 1)}</span>
                ${renderDlcBadge(chp.dlc)}
              </div>
              <h3 class="chapter-title">${escMd(chp.title)}</h3>
              ${chp.subtitle ? `<div class="era-subtitle" style="font-size:14.5px">${escMd(chp.subtitle)}</div>` : ""}
              ${chp.summary ? `<div class="quote-callout"><div class="quote-callout-text" style="font-size:14.3px">${escMd(chp.summary)}</div></div>` : ""}
              <div class="prose">${essayHtml(chp.body,chp.citations)}</div>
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
                : `<a href="#mysteries" class="btn btn-primary">Explore Central Mysteries →</a>`
            }
          </div>
        </div>

        <details class="story-toc" ${matchMedia("(min-width:1181px)").matches ? "open" : ""}>
          <summary class="story-toc-title">Contents · ${esc(activeEra.label)}</summary>
          ${(activeEra.chapters || [])
            .filter(chp => dlcMatches(chp.dlc, state.globalDlc))
            .map(
              (chp, i) => `
            <a class="toc-link" href="#story?era=${esc(activeEra.id)}&amp;chapter=${esc(chp.id)}">
              ${esc(chp.number)} — ${esc(chp.title)}
            </a>`
            )
            .join("")}
          <div style="border-top:1px solid var(--border-subtle); margin-top:14px; padding-top:14px">
            <a href="#mysteries" class="btn" style="width:100%; justify-content:center">
              Central Mysteries (${(STORY.mysteries_resolved || []).length})
            </a>
          </div>
        </details>
      </div>
    `;

    bindInteractiveChips(container);

    container.querySelectorAll("[data-era-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.storyEraId = btn.dataset.eraSelect;
        const p = new URLSearchParams({era:btn.dataset.eraSelect});
        if (state.globalDlc !== "All") p.set("release",state.globalDlc);
        window.location.hash = address("story",p);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    const targetChapter = params.get("chapter");
    if (targetChapter) {
      setTimeout(() => {
        const el = document.getElementById(`chapter-${targetChapter}`);
        if (el && !history.state?.bbTop && !document.body.classList.contains("bb-inspecting")) { el.tabIndex = -1; el.focus({ preventScroll:true }); el.scrollIntoView({ behavior: "instant", block: "start" }); }
      }, 40);
    }
  }

  // VIEW 3: #mysteries
  function renderMysteries(container, params) {
    const mysteries = (STORY.mysteries_resolved || []).filter((m) => dlcMatches(m.dlc, state.globalDlc));
    container.innerHTML = `
      <div class="section-kicker">Yharnam in ten questions</div>
      <h1 class="page-title">Mysteries of Bloodborne</h1>
      <p class="page-lead">Read the short answer, check the strongest source and weigh another reading before going deeper.</p>

      <div class="filter-toolbar">
        ${mysteries
          .map(
            (m) =>
              `<a class="pill-btn" href="#mysteries?id=${esc(m.id)}">${m.number} · ${esc(m.title.split(":")[0].split("(")[0].trim())}</a>`
          )
          .join("")}
      </div>

      ${mysteries
        .map(
          (m) => `
        <article class="mystery-card" data-archive-mystery="${esc(m.id)}" id="mystery-${esc(m.id)}">
          <div class="badge-row">
            <span class="badge">Mystery ${m.number}</span>
            ${renderDlcBadge(m.dlc)}
            <span class="badge badge-both">${esc(m.evidence)}</span>
          </div>
          <h2 class="chapter-title">${escMd(m.title)}</h2>
          <p class="bb-short">${esc(m.answer_short)}</p>
          ${renderCitationChips([m.citations[m.lead_citation - 1]], "Key source")}
          <div class="prose bb-balance">
            <p><strong>What supports it</strong> · ${esc(m.reason)}</p>
            <p><strong>Another reading</strong> · ${esc(m.counterpoint)}</p>
          </div>
          ${renderFigureChips(m.key_figures,"Related people")}
          <h3 class="bb-essay">${esc(m.question)}</h3>
          <div class="prose">${essayHtml(m.answer,m.citations)}</div>
          ${renderCitationChips(m.citations)}
        </article>`
        )
        .join("")}
    `;

    bindInteractiveChips(container);

    const targetId = params.get("id");
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(`mystery-${targetId}`);
        if (el && !history.state?.bbTop && !document.body.classList.contains("bb-inspecting")) { el.tabIndex = -1; el.focus({ preventScroll:true }); el.scrollIntoView({ behavior: "instant", block: "start" }); }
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
      <a class="entity-card" href="#characters?id=${esc(ch.id)}" data-char-id="${esc(ch.id)}">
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
      </a>
    `;
  }

  function renderCharacterDossier(container, ch, initialTab) {
    let activeTab = ["bio","items","quest","dialogue","story"].includes(initialTab) ? initialTab : "bio";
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
              <div class="section-kicker">Selected passages</div>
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
                    <div class="dialogue-line-row" data-archive-speaker="${esc(sp.speaker_id)}" data-archive-line="${esc(ln.fmg_id)}">
                      <a class="dialogue-line-id" href="${esc(lineHref(sp.speaker_id,ln.fmg_id))}">#${esc(ln.fmg_id)}</a>
                      <div class="dialogue-line-text">${statusBadge(ln)} ${formatFmgDialogueHtml(ln.text)}${ln.notes ? `<span class="dialogue-line-notes">${esc(ln.notes)}</span>` : ""}</div>
                      ${lineTools(sp,sec,ln)}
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

      const charMedia = getMedia("characters", ch.id);
      const primaryCharImg = charMedia[0] || null;
      const dossierHeaderInfoHtml = `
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
      `;
      let dossierTopHtml = dossierHeaderInfoHtml;
      if (primaryCharImg) {
        const { label: pLabel, cap: pCap } = getPortraitCaptionParts(primaryCharImg);
        dossierTopHtml = `
          <div class="dossier-header-grid">
            <div class="dossier-header-info">
              ${dossierHeaderInfoHtml}
            </div>
            <figure class="dossier-portrait-card" data-media-switcher="characters" data-entity-id="${esc(ch.id)}">
              <button type="button" class="dossier-portrait-trigger${primaryCharImg.kind === "emblem" ? " is-emblem" : ""}" data-lightbox-section="characters" data-lightbox-id="${esc(ch.id)}" data-lightbox-index="0" aria-label="Inspect full image: ${esc(primaryCharImg.alt || ch.name)}">
                <img class="dossier-portrait-img" src="${esc(primaryCharImg.file)}" alt="${esc(primaryCharImg.alt || ch.name)}" loading="lazy" decoding="async" style="object-position:${safeObjectPosition(primaryCharImg.position, "50% 20%")}"${mediaDimsAttrs(primaryCharImg)} />
                <span class="media-emblem-pill"${primaryCharImg.kind === "emblem" ? "" : " hidden"}>EMBLEMATIC RELIC</span>
                <span class="media-expand-hint" aria-hidden="true">&#10530;</span>
              </button>
              <figcaption class="dossier-portrait-caption">
                <span class="dossier-portrait-label"${pLabel ? "" : " hidden"}>${esc(pLabel)}</span>
                <span class="dossier-portrait-captext"${pCap ? "" : " hidden"}>${esc(pCap)}</span>
              </figcaption>
              ${
                charMedia.length > 1
                  ? `
                <div class="dossier-thumb-strip" role="group" aria-label="Switch character portrait">
                  ${charMedia
                    .map(
                      (im, i) => `
                    <button type="button" class="dossier-thumb-btn${i === 0 ? " is-active" : ""}" data-switch-media-index="${i}" aria-pressed="${i === 0 ? "true" : "false"}" title="${esc(im.label || im.game || `View ${i + 1}`)}">
                      <img src="${esc(im.file)}" alt="${esc(im.label || im.alt || `View ${i + 1}`)}" loading="lazy" decoding="async" style="object-position:${safeObjectPosition(im.position, "50% 20%")}" />
                      ${im.label ? `<span class="dossier-thumb-tag">${esc(im.label)}</span>` : ""}
                    </button>`
                    )
                    .join("")}
                </div>`
                  : ""
              }
            </figure>
          </div>
        `;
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
          ${dossierTopHtml}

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

        <div class="subtab-bar" role="group">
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
          writeParams({tab:activeTab});
          draw();
          container.querySelector(".subtab-btn.active")?.focus({preventScroll:true});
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
      <p class="page-lead">Each dossier gathers a biography, encounters, related items and dialogue. Biographies offer interpretations. Open the linked records to check the underlying text.</p>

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

        <input type="search" class="filter-input" id="char-search-input" aria-label="Find characters" placeholder="Name, alias or faction" value="${esc(state.charFilter.q)}" />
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
        state.globalDlc = "All";
        updateGlobalScopePill();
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
      <p class="page-lead">Select a figure to open the dossier. Focus or hover to trace connections. Dashed lines mark relationships inferred from the evidence.</p>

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
                    <g class="lineage-edge-wrap" data-edge-idx="${i}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" data-rel="${e.type ? 'Interpretation · ' : ''}${esc(e.relation)}">
                      <path class="lineage-edge-path" ${e.type ? 'stroke-dasharray="7 5"' : ''} d="${d}" marker-end="url(#arrow-brass)" />
                      <text class="lineage-edge-label" x="${lx}" y="${ly}" text-anchor="middle" opacity="${showLabelsByDefault ? "0.92" : "0"}">${e.type ? 'Interpretation · ' : ''}${esc(e.relation)}</text>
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
                    <g class="lineage-node-group ${grpClass}" aria-label="${esc(n.name)}" tabindex="0" role="button" data-node-id="${esc(n.id)}" data-node-name="${esc(n.name)}" data-node-group="${esc(n.group || "")}" transform="translate(${p.x - nodeW / 2}, ${p.y - nodeH / 2})">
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

      <p class="bb-swipe">Scroll across the table to compare outcomes.</p>
      <div class="matrix-table-wrap" tabindex="0" role="region" aria-label="Compare endings">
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
                <td><a href="#endings?id=${esc(e.id)}"><strong>${esc(e.name)}</strong></a></td>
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
        <article class="ending-card" data-archive-ending="${esc(e.id)}" id="ending-${esc(e.id)}">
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
        window.location.hash = row.querySelector("a").hash;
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
        if (el && !history.state?.bbTop && !document.body.classList.contains("bb-inspecting")) { el.tabIndex = -1; el.focus({ preventScroll:true }); el.scrollIntoView({ behavior: "instant", block: "start" }); }
      }, 40);
    }
  }

  // VIEW 7: #dialogue (Complete Verbatim Dialogue & Handwritten World Lore Notes Archive)
  function statusMenu(id, selected) {
    return `<label class="bb-status">Text status
      <select id="${id}" class="filter-select">
        <option value="all">All records</option>
        <option value="main" ${selected === "main" ? "selected" : ""}>Hide cut / unused</option>
        <option value="cut" ${selected === "cut" ? "selected" : ""}>Only cut / unused</option>
      </select>
    </label>`;
  }

  function statusMatches(status, cut) {
    if (status === "cut") return !!cut;
    if (status === "main") return !cut;
    return true;
  }

  function renderDialogue(container, params) {
    const filter = state.dialogueFilter;
    const scope = filter.scope === "All" ? state.globalDlc : filter.scope;
    container.innerHTML = `
      <div class="section-kicker">Bloodborne · English archive</div>
      <h1 class="page-title">Dialogue and handwritten notes</h1>
      <p class="page-lead">Browse ${DIALOGUE.meta.total_speakers} speakers and collections. ${DIALOGUE.meta.cut_lines} records carry a cut or unused label in the archive. An unmarked line may still be difficult to place in the game.</p>
      <div class="filter-toolbar">
        ${["All","Base Game","The Old Hunters","LoreNotes"].map(s =>
          `<button type="button" class="pill-btn ${s === scope ? "active" : ""}" data-dlg-scope="${s}">${s === "LoreNotes" ? "Handwritten notes" : s}</button>`).join("")}
        ${statusMenu("dlg-status", filter.status)}
        <select class="filter-select" id="dlg-sort-select" aria-label="Sort speakers">
          <option value="lines">Most lines</option>
          <option value="canonical">Archive order</option>
          <option value="az">A–Z</option>
        </select>
        <input type="search" class="filter-input" id="dlg-quote-input" aria-label="Search dialogue" placeholder="Search quotes, notes or IDs" value="${esc(filter.quoteSearch)}" />
      </div>
      <div class="dialogue-layout">
        <aside class="speaker-list-panel">
          <input type="search" class="filter-input" id="dlg-speaker-filter" aria-label="Filter speakers" placeholder="Filter speakers" value="${esc(filter.speakerSearch)}" />
          <div id="dlg-speaker-list"></div>
        </aside>
        <section id="dlg-transcript-pane" tabindex="-1"></section>
      </div>`;
    const list = document.getElementById("dlg-speaker-list");
    const pane = document.getElementById("dlg-transcript-pane");
    const sort = document.getElementById("dlg-sort-select");
    sort.value = filter.sort;

    function update() {
      const names = fold(filter.speakerSearch);
      const query = fold(filter.quoteSearch).replace(/^#(?=\d)/, "");
      const groups = [];
      let total = 0;
      for (const sp of DIALOGUE.speakers) {
        if (scope === "LoreNotes" ? !sp.is_lore_notes : !dlcMatches(sp.dlc,scope)) continue;
        if (names && !fold(`${sp.name} ${sp.title} ${sp.region}`).includes(names)) continue;
        const sections = [];
        let count = 0;
        for (const section of sp.sections) {
          const lines = section.lines.filter(ln => statusMatches(filter.status,ln.cut) &&
            (!query || fold(`${ln.fmg_id} ${ln.text} ${ln.notes} ${section.context}`).includes(query)));
          if (!lines.length) continue;
          count += lines.length;
          sections.push({ ...section, lines });
        }
        if (count) groups.push({sp, sections, count});
        total += count;
      }
      if (filter.sort === "lines") groups.sort((a,b) => b.count - a.count);
      if (filter.sort === "az") groups.sort((a,b) => a.sp.name.localeCompare(b.sp.name));
      const selected = groups.find(g => g.sp.speaker_id === filter.speakerId) || groups[0];
      list.innerHTML = groups.map(({sp,count}) => `
        <button type="button" class="speaker-item ${sp === selected.sp && !query ? "active" : ""}" data-select-speaker="${esc(sp.speaker_id)}">
          <span class="speaker-item-top"><span class="speaker-item-name">${esc(sp.name)}</span><span class="nav-badge">${count}</span></span>
          <span class="speaker-item-sub">${esc(sp.region || sp.dlc)}</span>
        </button>`).join("");
      if (!selected) {
        pane.innerHTML = '<p role="status">No matching lines. Try clearing a filter.</p>';
        return;
      }
      if (!query) filter.speakerId = selected.sp.speaker_id;
      if (!query && !filter.line) list.querySelector(".active")?.scrollIntoView({block:"nearest",container:"nearest"});
      const targets = query ? groups : [selected];
      const tokens = foldNoPunct(query).split(" ").filter(Boolean);
      pane.innerHTML = (query ? `<p role="status">${total} matches across ${groups.length} collections</p>` : "") +
        targets.map(({sp,sections,count}) => {
          const linkedCharId = (XREF.speaker_to_chars && XREF.speaker_to_chars[sp.speaker_id]?.[0]) || sp.character_id || "";
          const ch = linkedCharId ? idx.charById.get(linkedCharId) : null;
          const spMedia = linkedCharId ? getMedia("characters", linkedCharId) : [];
          let spMediaIdx = 0;
          if (spMedia.length > 1 && sp.dlc === "The Old Hunters") {
            const matchIdx = spMedia.findIndex((im) => /old hunter/i.test(im.game || ""));
            if (matchIdx >= 0) spMediaIdx = matchIdx;
          }
          const spAvatar = spMedia[spMediaIdx] || null;
          return `<article class="world-card">
            <div class="badge-row">${renderDlcBadge(sp.dlc)}<span class="badge">${count} lines</span>
              ${ch ? `<a class="btn" href="#characters?id=${esc(ch.id)}">Open dossier</a>` : ""}
            </div>
            ${
              spAvatar
                ? `<div class="dialogue-speaker-head">
                    <button type="button" class="dialogue-speaker-avatar" data-lightbox-section="characters" data-lightbox-id="${esc(linkedCharId)}" data-lightbox-index="${spMediaIdx}" aria-label="Inspect portrait of ${esc(sp.name)}">
                      <img src="${esc(spAvatar.file)}" alt="${esc(spAvatar.alt || sp.name)}" loading="lazy" decoding="async" style="object-position:${safeObjectPosition(spAvatar.position, "50% 20%")}"${mediaDimsAttrs(spAvatar)} />
                    </button>
                    <div class="dialogue-speaker-meta">
                      <h2 class="page-title">${esc(sp.name)}</h2>
                      ${sp.title ? `<p class="dialogue-speaker-role">${esc(sp.title)}</p>` : ""}
                    </div>
                  </div>`
                : `<h2 class="page-title">${esc(sp.name)}</h2>
                  ${sp.title ? `<p>${esc(sp.title)}</p>` : ""}`
            }
            ${sections.map(sec => `<div class="dialogue-section-card">
              <div class="dialogue-section-head">${esc(sec.context)}</div>
              ${sec.lines.map(ln => {
                const active = !query && filter.line && ln.fmg_id >= Number(filter.line) && ln.fmg_id <= Number(filter.end || filter.line);
                return `<div class="dialogue-line-row ${active ? "bb-selected" : ""}" tabindex="-1" id="fmg-line-${esc(ln.fmg_id)}" data-archive-speaker="${esc(sp.speaker_id)}" data-archive-line="${esc(ln.fmg_id)}">
                  <a class="dialogue-line-id" href="${esc(lineHref(sp.speaker_id,ln.fmg_id))}">#${esc(ln.fmg_id)}</a>
                  <div class="dialogue-line-text">${statusBadge(ln)}
                    ${query ? buildHighlightedText(stripFmgTagsToPlainText(ln.text),tokens,ln.text.length) : formatFmgDialogueHtml(ln.text)}
                    ${ln.notes ? `<span class="dialogue-line-notes">${esc(ln.notes)}</span>` : ""}
                  </div>
                  ${lineTools(sp,sec,ln)}
                </div>`;
              }).join("")}
            </div>`).join("")}
          </article>`;
        }).join("");
      if (!query && filter.line) {
        const target = pane.querySelector(".bb-selected");
        if (target) requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!target.isConnected || !target.getClientRects().length || document.body.classList.contains("bb-inspecting")) return;
          target.focus({preventScroll:true});
          target.scrollIntoView({block:"center"});
        }));
      }
    }
    pane.addEventListener("click",event => {
      const btn = event.target.closest("[data-copy-text]");
      if (btn) copyTextToClipboard(btn.dataset.copyText,btn);
    });
    list.addEventListener("click",event => {
      const btn = event.target.closest("[data-select-speaker]");
      if (!btn) return;
      filter.speakerId = btn.dataset.selectSpeaker;
      filter.quoteSearch = filter.line = filter.end = "";
      document.getElementById("dlg-quote-input").value = "";
      update();
      syncFilters();
      pane.focus({preventScroll:true});
      pane.scrollIntoView({block:"start"});
    });
    container.querySelectorAll("[data-dlg-scope]").forEach(btn => {
      btn.onclick = () => {
        filter.scope = btn.dataset.dlgScope;
        state.globalDlc = "All";
        filter.line = filter.end = "";
        updateGlobalScopePill();
        renderDialogue(container,params);
        syncFilters();
        container.querySelector(".pill-btn.active")?.focus({preventScroll:true});
      };
    });
    for (const [id,field] of [["dlg-sort-select","sort"],["dlg-status","status"],["dlg-quote-input","quoteSearch"],["dlg-speaker-filter","speakerSearch"]]) {
      const el = document.getElementById(id);
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
        filter[field] = el.value;
        filter.line = filter.end = "";
        update();
        syncFilters();
      });
    }
    update();
  }

  // VIEW 8: #items (Complete Item Compendium)
  function renderItemCard(it) {
    const linkedCount = ((XREF.item_to_chars && XREF.item_to_chars[it.id]) || []).length;
    const icon = getMedia("items", it.id)[0] || null;
    const headMeta = `
          <div class="badge-row">
            ${renderDlcBadge(it.dlc)}
            <span class="badge">${esc(it.category)}</span>
            ${it.fmg_id !== null && it.fmg_id !== undefined ? `<span class="badge badge-fmg">#${esc(it.fmg_id)}</span>` : ""}
          </div>
          <h3 class="entity-card-title">${esc(it.name)}</h3>
          ${it.variant_label ? `<div class="entity-card-sub" style="color:var(--eldritch-teal); font-weight:600">${esc(it.variant_label)}</div>` : ""}
    `;
    return `
      <button type="button" class="entity-card${icon ? " has-item-icon" : ""}" aria-haspopup="dialog" data-inspect-item-id="${esc(it.id)}">
        <div>
          ${
            icon
              ? `<div class="item-card-head">
                  <img class="item-card-icon" src="${esc(icon.file)}" alt="${esc(icon.alt || it.name)}" loading="lazy" decoding="async"${mediaDimsAttrs(icon)} />
                  <div class="item-card-head-text">${headMeta}</div>
                </div>`
              : headMeta
          }
          <div class="entity-card-excerpt">${escMd(it.caption || it.info || "")}</div>
        </div>
        <div class="entity-card-footer">
          <span>${esc(it.subcategory || it.source_table || it.category)}</span>
          <span style="color:var(--brass)">${linkedCount ? linkedCount + " Figures • " : ""}Inspect →</span>
        </div>
      </button>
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

        <input type="search" class="filter-input" id="item-search-input" aria-label="Find items" placeholder="Name, variant or ID" value="${esc(state.itemFilter.q)}" />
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
          .map((ls) => {
            const ldIcon = getMedia("items", ls.id)[0] || null;
            const ldHead = `
              <div class="badge-row">
                ${renderDlcBadge(ls.dlc)}
                <span class="badge">${esc(ls.category || "Menu Lore")}</span>
                <span class="badge badge-fmg">#${esc(ls.fmg_id)}</span>
              </div>
              <h3 class="entity-card-title">${esc(ls.name)}</h3>
              ${ls.jpn_name ? `<div class="entity-card-sub">${esc(ls.jpn_name)}</div>` : ""}
            `;
            return `
          <button type="button" class="entity-card${ldIcon ? " has-item-icon" : ""}" aria-haspopup="dialog" data-inspect-loading-id="${esc(ls.id)}">
            <div>
              ${
                ldIcon
                  ? `<div class="item-card-head">
                      <img class="item-card-icon" src="${esc(ldIcon.file)}" alt="${esc(ldIcon.alt || ls.name)}" loading="lazy" decoding="async"${mediaDimsAttrs(ldIcon)} />
                      <div class="item-card-head-text">${ldHead}</div>
                    </div>`
                  : ldHead
              }
              <div class="prose" style="font-size:13.5px">${renderParagraphs(ls.caption)}</div>
            </div>
            <div class="entity-card-footer">
              <span>menu.msgbnd.dcx</span>
              <span style="color:var(--brass)">Inspect →</span>
            </div>
          </button>`;
          })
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
        state.globalDlc = "All";
        updateGlobalScopePill();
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

  }

  // VIEW 9: #world (Great Ones & Eldritch Forces, Factions & Orders, Regions & FMG Gazetteer)
  function renderWorld(container, params) {
    if (params.get("tab")) state.worldFilter.tab = params.get("tab");
    const gods = WORLD.outer_gods_and_divine_forces || [];
    const factions = WORLD.factions_and_orders || [];
    const regions = WORLD.regions || [];
    const npcs = WORLD.npcs || [];
    const places = WORLD.places || [];
    const activeTab = ["gods","regions","factions","gazetteer"].includes(state.worldFilter.tab) ? state.worldFilter.tab : "gods";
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
        <input type="search" class="filter-input" id="world-search-input" aria-label="Search the world archive" placeholder="Filter Great Ones, factions, regions, or subregions..." value="${esc(state.worldFilter.q)}" />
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
                          .map((r) => `<button type="button" class="cite-chip" data-open-item="${esc(r)}" data-figure="${esc(g.id)}"><span class="cite-chip-type">RELIC</span><span>${esc(r)}</span></button>`)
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
          .map((r) => {
            const regMedia = getMedia("places", r.id);
            const firstVista = regMedia[0] || null;
            const vistaHtml = firstVista
              ? `
            <div class="region-vista-wrap" data-media-switcher="places" data-entity-id="${esc(r.id)}">
              <button type="button" class="region-vista-trigger" data-lightbox-section="places" data-lightbox-id="${esc(r.id)}" data-lightbox-index="0" aria-label="Inspect full vista: ${esc(firstVista.alt || r.name)}">
                <img class="region-vista-img" src="${esc(firstVista.file)}" alt="${esc(firstVista.alt || r.name)}" loading="lazy" decoding="async" style="object-position:${safeObjectPosition(firstVista.position, "50% 45%")}"${mediaDimsAttrs(firstVista)} />
                <span class="region-vista-vignette" aria-hidden="true"></span>
                <span class="region-vista-badge">
                  <span class="region-vista-caption">${esc(firstVista.label || firstVista.caption || r.name)}</span>
                  <span class="region-vista-expand" aria-hidden="true">&#10530;</span>
                </span>
              </button>
              ${
                regMedia.length > 1
                  ? `<div class="region-vista-pills" role="group" aria-label="Switch region vista">
                      ${regMedia
                        .map(
                          (im, i) => `
                        <button type="button" class="region-vista-pill${i === 0 ? " is-active" : ""}" data-switch-media-index="${i}" aria-pressed="${i === 0 ? "true" : "false"}">${esc(im.label || `View ${i + 1}`)}</button>`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </div>`
              : "";
            return `
          <article class="world-card${firstVista ? " has-vista" : ""}" id="world-${esc(r.id)}">
            ${vistaHtml}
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
          </article>`;
          })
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
        writeParams({id:null});
        renderWorld(container, new URLSearchParams());
      });
    });
    container.querySelectorAll("[data-world-dlc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.worldFilter.dlc = btn.dataset.worldDlc;
        state.globalDlc = "All";
        updateGlobalScopePill();
        renderWorld(container, new URLSearchParams());
      });
    });
    document.getElementById("world-search-input").addEventListener("input", (e) => {
      state.worldFilter.q = e.target.value;
      writeParams({id:null});
      updateWorldPanel();
    });

    updateWorldPanel();

    const targetId = params.get("id");
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(`world-${targetId}`);
        if (el && !history.state?.bbTop && !document.body.classList.contains("bb-inspecting")) { el.tabIndex = -1; el.focus({ preventScroll:true }); el.scrollIntoView({ behavior: "instant", block: "start" }); }
      }, 40);
    }
  }

  // VIEW 10: #search (Global Sub-15ms Instant Search Console)
  function renderSearch(container, params) {
    const input = document.activeElement;
    const focusAttr = ["data-srch-dlc","data-srch-type"].find(name=>input?.hasAttribute(name));

    const topInput = document.getElementById("global-search-input");
    if (topInput && topInput.value !== state.searchFilter.q) {
      topInput.value = state.searchFilter.q;
    }

    const totalRecords = idx.searchDocs.length;
    const res = runGlobalSearch(state.searchFilter.q, state.searchFilter);
    const tc = res.typeCounts || {};

    // Collect subcategories within current matches
    const subSet = new Set();
    for (const r of (state.searchFilter.sub === "All" ? res : runGlobalSearch(state.searchFilter.q,{...state.searchFilter,sub:"All"})).results) {
      if (r.doc.category) subSet.add(r.doc.category);
    }
    const subOptions = Array.from(subSet).sort();

    const effDlc = state.searchFilter.dlc !== "All" ? state.searchFilter.dlc : state.globalDlc;
    const shown = res.results.slice(0, state.searchFilter.limit);

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px">
        <div>
          <div class="section-kicker">Search · ${totalRecords.toLocaleString()} records</div>
          <h1 class="page-title">${state.searchFilter.q ? `Results for “${esc(state.searchFilter.q)}”` : "Search The Paleblood Codex"}</h1>
        </div>
        <a href="${esc(state.lastNonSearchHash || "#overview")}" class="btn">Esc • Return to Reading</a>
      </div>

      <div class="try-query-row" ${state.searchFilter.q ? "hidden" : ""}>
        <span class="chip-group-label">Try a search</span>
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

          ${statusMenu("srch-status",state.searchFilter.status)}
          <select class="filter-select" id="srch-sub-select" aria-label="Filter by subcategory">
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
            ? `<div class="empty-state-card"><h3>Instant Offline Search Ready</h3><p>Search across ${totalRecords.toLocaleString()} indexed records spanning all 7 Chronological Eras, 10 Mysteries, ${(CHARS.characters || []).length} Character Dossiers, ${(ITEMS.items || []).length} Verbatim Items, and ${((DIALOGUE.meta && DIALOGUE.meta.total_lines) || 0).toLocaleString()} Dialogue &amp; World Lore Note lines.</p></div>`
            : shown.length === 0
            ? `<div class="empty-state-card"><h3>No Matches Found for “${esc(state.searchFilter.q)}”</h3><p>Try clearing content-type or expansion filters above.</p></div>`
            : shown
                .map(({ doc }) => {
                  return `
                    <a class="search-result-card" href="${esc(doc.href)}">
                      <div class="badge-row">
                        <span class="badge">${esc(doc.docType)}</span>
                        ${renderDlcBadge(doc.dlc)}${statusBadge(doc)}
                        ${doc.fmgId !== null && doc.fmgId !== undefined ? `<span class="badge badge-fmg">FMG #${esc(doc.fmgId)}</span>` : ""}
                        <span style="font-size:12px; color:var(--brass)">${esc(doc.sub)}</span>
                      </div>
                      <h3 class="search-result-title">${buildHighlightedText(doc.title, res.tokens, 140)}</h3>
                      <div class="search-result-snippet">${buildHighlightedText(doc.body, res.tokens, 260)}</div>
                    </a>`;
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
        state.searchFilter.sub = "All";
        state.globalDlc = "All";
        updateGlobalScopePill();
        renderSearch(container, new URLSearchParams());
      });
    });

    document.getElementById("srch-sub-select").addEventListener("change", (e) => {
      state.searchFilter.sub = e.target.value;
      renderSearch(container, new URLSearchParams());
    });

    document.getElementById("srch-status").onchange = event => {
      state.searchFilter.status = event.target.value;
      state.searchFilter.sub = "All";
      renderSearch(container,new URLSearchParams());
      document.getElementById("srch-status").focus({preventScroll:true});
    };
    syncFilters();
    if (focusAttr) Array.from(container.querySelectorAll("[" + focusAttr + "]")).find(e=>e.getAttribute(focusAttr) === input.getAttribute(focusAttr))?.focus({preventScroll:true});
    else if(input?.id === "srch-sub-select") document.getElementById(input.id).focus({preventScroll:true});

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
    mysteries: "Mysteries",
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

  // Filters are part of the address, including file:// visits. Keep a snapshot of
  // defaults so returning to a direct link never reuses the previous results.
  const filterKeys = {
    characters: ["charFilter", {category:"cat", sort:"sort", q:"q", dlc:"dlc", limit:"limit"}],
    dialogue: ["dialogueFilter", {speakerId:"speaker", line:"line", end:"end", scope:"scope", status:"status", speakerSearch:"name", quoteSearch:"q", sort:"sort"}],
    items: ["itemFilter", {scope:"scope", category:"cat", subcategory:"sub", q:"q", limit:"limit"}],
    world: ["worldFilter", {tab:"tab", q:"q", dlc:"dlc"}],
    search: ["searchFilter", {q:"q", type:"type", dlc:"dlc", sub:"sub", status:"status", limit:"limit"}],
  };
  state.dialogueFilter.status = state.searchFilter.status = "all";
  const defaults = JSON.parse(JSON.stringify(state));
  const narrow = matchMedia("(max-width:880px)");
  let restoringRecord = false;
  let suppressOverlayReturn = false;

  function parseHash() {
    const raw = (location.hash || "#overview").slice(1);
    const name = raw.split("?")[0];
    const route = Object.hasOwn(ROUTE_TITLES,name) ? name : "overview";
    return {route,params:new URLSearchParams(raw.slice(name.length + 1))};
  }
  function address(route,params) {
    return "#" + route + (params.size ? "?" + params : "");
  }
  function replaceAddress(hash) {
    if (hash !== location.hash) history.replaceState(history.state,"",hash);
  }
  function writeParams(values) {
    const {route,params} = parseHash();
    for (const [key,val] of Object.entries(values)) {
      if (val === null || val === undefined || val === "") params.delete(key);
      else params.set(key,val);
    }
    replaceAddress(address(route,params));
    pageTitle(route,params);
  }
  function withoutRecord() {
    const {route,params} = parseHash();
    params.delete("inspect");
    if (route === "items") {
      params.delete("id");
      params.delete("loading");
    }
    return address(route,params);
  }
  function rememberRecord(record) {
    if (restoringRecord) return;
    const {route,params} = parseHash();
    if (route === "items") {
      params.delete("id");
      params.delete("loading");
      for (const [key,value] of new URLSearchParams(record.split("?")[1])) params.set(key,value);
    } else {
      params.set("inspect",record.slice(1));
    }
    const next = address(route,params);
    if (next === location.hash) return;
    if (history.state?.bbOverlay || history.state?.bbDirect) replaceAddress(next);
    else {
      notePosition();
      history.pushState({bbOverlay:true,bbTop:scrollY},"",next);
    }
  }
  function restoreFilters(route,params) {
    state.globalDlc = params.get("release") || "All";
    state.lineageGroup = params.get("group") || "All";
    if (filterKeys[route]) {
      const [key,fields] = filterKeys[route];
      state[key] = {...defaults[key]};
      for (const [prop,name] of Object.entries(fields)) {
        if (!params.has(name)) continue;
        const value = params.get(name);
        state[key][prop] = prop === "limit" ? Math.max(1,Math.min(10000, Number(value) || defaults[key].limit)) : value;
      }
    }
    updateGlobalScopePill();
  }
  function syncFilters() {
    const {route,params} = parseHash();
    const values = {release:state.globalDlc === "All" ? null : state.globalDlc};
    if (route === "lineage") values.group = state.lineageGroup === "All" ? null : state.lineageGroup;
    if (filterKeys[route] && !(route === "characters" && params.has("id"))) {
      const [key,fields] = filterKeys[route];
      for (const [prop,name] of Object.entries(fields))
        values[name] = state[key][prop] === defaults[key][prop] ? null : state[key][prop];
    }
    writeParams(values);
  }
  function pageTitle(route,params) {
    const id = params.get("id");
    const entity = {
      characters:idx.charById.get(id)?.name, mysteries:idx.mysteryById.get(id)?.title,
      endings:idx.endingById.get(id)?.name,
      story:idx.chapterById.get(params.get("chapter"))?.title || idx.eraById.get(params.get("era"))?.title,
      dialogue:idx.speakerById.get(params.get("speaker"))?.name,
      items:idx.itemById.get(id)?.name,
      world:(idx.godById.get(id) || idx.factionById.get(id) || idx.regionById.get(id))?.name
    }[route];
    const labels = [params.get("q"),entity || (route === "overview" ? "Bloodborne" : ROUTE_TITLES[route]),
      params.get("tab"),params.get("type"),params.get("scope"),params.get("cat"),params.get("dlc"),params.get("release"),params.get("status"),"The Paleblood Codex"];
    document.title = labels.filter(Boolean).join(" · ");
  }
  function notePosition() {
    history.replaceState({...history.state,bbTop:scrollY},"",location.href);
  }
  function showMenu(open,restore = false) {
    const menu = document.getElementById("sidebar");
    const btn = document.getElementById("mobile-menu-btn");
    menu.classList.toggle("mobile-open",open);
    menu.inert = narrow.matches && !open;
    btn.setAttribute("aria-expanded",String(open));
    document.getElementById("bb-menu-shade").hidden = !open;
    document.querySelector(".workspace").inert = open;
    if (open) document.getElementById("bb-menu-close").focus();
    if (restore) btn.focus({preventScroll:true});
  }

  function restoreOverlay(route,params) {
    if (route !== "items" && !params.has("inspect")) return;
    const record = params.get("inspect");
    const p = record ? new URLSearchParams(record.split("?")[1]) : params;
    if (!(p.has("id") || p.has("speaker") || p.has("loading"))) return;
    restoringRecord = true;
    if (!history.state?.bbOverlay) history.replaceState({...history.state,bbDirect:true},"",location.href);
    if (p.has("speaker")) openSpeakerExcerptDrawer(idx.speakerById.get(p.get("speaker")), p.get("line"), p.get("end") || p.get("line"));
    else if (p.has("loading")) openLoadingOriginDrawer(p.get("loading"));
    else if (idx.loadingById.has(p.get("id"))) openLoadingOriginDrawer(p.get("id"));
    else openItemDrawer(p.get("id"));
    restoringRecord = false;
  }

  function navigate() {
    if (mediaLightboxEl && mediaLightboxEl.open) {
      lightboxState.opener = null;
      mediaLightboxEl.close();
    }
    const {route,params} = parseHash();
    if (suppressOverlayReturn && (location.hash || "#overview") === drawerOrigin) {
      suppressOverlayReturn = false;
      return;
    }
    suppressOverlayReturn = false;
    if (document.getElementById("source-drawer").classList.contains("open")) {
      closeDrawer(true);
      if ((location.hash || "#overview") === drawerOrigin) return;
    }
    showMenu(false);
    restoreFilters(route,params);
    if (route !== "search") document.getElementById("global-search-input").value = "";
    if (route !== "search") {
      state.lastNonSearchHash = window.location.hash || "#overview";
    }

    document.querySelectorAll(".nav-item").forEach((a) => {
      if (a.dataset.route === route) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
      a.classList.toggle("active", a.dataset.route === route);
    });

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
    if (state.globalDlc !== "All") {
      container.querySelectorAll(".toc-link, a[href^='#mysteries?id='], a[href^='#endings?id=']").forEach(link => {
        link.hash += "&release=" + encodeURIComponent(state.globalDlc);
      });
    }
    pageTitle(route,params);
    const savedTop = history.state?.bbTop;
    if (typeof savedTop === "number") requestAnimationFrame(() => scrollTo(0,savedTop));
    else if (route !== "search" || document.activeElement !== document.getElementById("global-search-input")) {
      scrollTo(0,0);
    }
    restoreOverlay(route,params);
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
    const itemTotal = ITEMS.items.length;

    setBadge("badge-eras", `${erasCount} Eras`);
    setBadge("badge-mysteries", String(mystCount));
    setBadge("badge-endings", endCount === 4 ? "3 + 1" : String(endCount));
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
    window.addEventListener("hashchange",navigate);
    history.scrollRestoration = "manual";
    new MutationObserver(setDrawerFocus).observe(document.getElementById("source-drawer"), {
      attributes:true, attributeFilter:["class"]
    });
    document.addEventListener("click",event => {
      if (event.target.closest('a[href^="#"],[data-era-select],[data-scroll-ending]')) notePosition();
    },true);
    document.addEventListener("click",event => {
      if (event.target.closest("[data-char-dlc],[data-world-dlc],[data-world-tab],[data-item-scope],[data-lineage-grp],#item-load-more-btn,#char-show-all-btn")) {
        syncFilters();
      }
    });
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      const switchMediaBtn = target.closest("[data-switch-media-index]");
      if (switchMediaBtn) {
        const switcher = switchMediaBtn.closest("[data-media-switcher]");
        if (switcher) {
          e.preventDefault();
          e.stopPropagation();
          switchMediaInPlace(switcher, Number(switchMediaBtn.dataset.switchMediaIndex));
        }
        return;
      }
      const lbTrigger = target.closest("[data-lightbox-section][data-lightbox-id]");
      if (lbTrigger) {
        e.preventDefault();
        e.stopPropagation();
        const section = lbTrigger.dataset.lightboxSection;
        const id = lbTrigger.dataset.lightboxId;
        const index = parseInt(lbTrigger.dataset.lightboxIndex, 10) || 0;
        openMediaLightbox(section, id, index, lbTrigger);
      }
    });
    const main = document.getElementById("app-view");
    main.addEventListener("input",event => {
      if (event.target.matches("#char-search-input,#item-search-input,#world-search-input")) syncFilters();
    });
    main.addEventListener("change",event => {
      if (event.target.matches("#char-cat-select,#char-sort-select,#item-cat-select,#item-subcat-select")) syncFilters();
    });
    document.getElementById("bb-menu-close").onclick = () => showMenu(false,true);
    document.getElementById("bb-menu-shade").onclick = () => showMenu(false,true);
    document.getElementById("sidebar").addEventListener("click",event => {
      if (narrow.matches && event.target.closest("a,#brand-home-link")) showMenu(false,true);
    });
    const scopeControl = document.getElementById("global-scope-toggle");
    function placeScope() {
      const host = narrow.matches ? document.getElementById("bb-menu-scope") : document.querySelector(".topbar-right");
      host.append(scopeControl);
      showMenu(false);
    }
    document.getElementById("bb-skip").onclick = e => {
      e.preventDefault();
      document.getElementById("app-view").focus();
    };
    narrow.addEventListener("change",placeScope);
    placeScope();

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
      showMenu(true);
    });

    document.getElementById("drawer-close-btn").addEventListener("click", () => closeDrawer());
    document.getElementById("drawer-backdrop").addEventListener("click", () => closeDrawer());

    // Global expansion scope cycler
    document.getElementById("global-scope-toggle").addEventListener("click", () => {
      const order = ["All", "Base Game", "The Old Hunters"];
      const next = order[(order.indexOf(state.globalDlc) + 1) % order.length];
      state.globalDlc = next;
      const {route} = parseHash();
      const reset = {release:next === "All" ? null : next,scope:null,dlc:null};
      if (route === "story") {
        reset.chapter = null;
        reset.era = STORY.eras.find(e => e.id === state.storyEraId && dlcMatches(e.dlc,next))?.id;
      }
      if (route === "dialogue") Object.assign(reset,{line:null,end:null,speaker:null});
      if (["mysteries","endings","world","characters"].includes(route)) reset.id = null;
      writeParams(reset);
      navigate();
    });

    // Global topbar search input
    const searchInput = document.getElementById("global-search-input");
    searchInput.addEventListener("input", () => {
      const q = searchInput.value;
      if (parseHash().route !== "search") {
        notePosition();
        const params = new URLSearchParams({q});
        if (state.globalDlc !== "All") params.set("release",state.globalDlc);
        history.pushState(null,"",address("search",params));
        navigate();
        window.scrollTo(0,0);
      } else {
        state.searchFilter.q = q;
        state.searchFilter.limit = 60;
        state.searchFilter.sub = "All";
        renderSearch(document.getElementById("app-view"), new URLSearchParams());
      }
    });
    searchInput.addEventListener("keydown",event => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        if (parseHash().route !== "search") searchInput.dispatchEvent(new Event("input"));
        document.querySelector(".search-result-card")?.focus();
      }
    });

    // Global Ctrl+K / '/' / Escape shortcuts
    window.addEventListener("keydown", (e) => {
      const drawer = document.getElementById("source-drawer");
      const side = document.getElementById("sidebar");
      if (document.querySelector("dialog[open]")) return;
      const modal = document.body.classList.contains("bb-inspecting") ? drawer : side.classList.contains("mobile-open") ? side : null;
      if (modal) {
        if (e.key === "Escape") {
          e.preventDefault();
          if (modal === drawer) closeDrawer();
          else showMenu(false,true);
        }
        if (e.key === "Tab") {
          const controls = Array.from(modal.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"], input, select')).filter(el=>el.getClientRects().length);
          const first = controls[0], last = controls.at(-1);
          if (document.activeElement === (e.shiftKey ? first : last)) {
            e.preventDefault();
            (e.shiftKey ? last : first)?.focus();
          }
        }
        return;
      }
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
        e.preventDefault();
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
    getMedia,
    openMediaLightbox,
  };

  // Boot!
  buildIndexes();
  populateSidebarCounts();
  updateGlobalScopePill();
  initShellEvents();
  navigate();
})();
