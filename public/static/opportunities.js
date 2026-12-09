/* Tuned In — opportunities.js
   Opportunities — a pipeline for career moves and side ventures, with an
   overview dashboard on top.

   Three surfaces: Overview (headline numbers, a stage funnel per track and
   the "up next" list), Career (a stage board) and Ventures (a stage board
   with a simple attractiveness score).

   State lives in one JSON blob at settings.opportunities, saved through
   saveSetting() like CAREER and GOALS, so every write lands in Data history.
   Nothing personal is seeded here: a fresh board starts empty, and existing
   rows come in through Import (an .xlsx with "Career" and "Ventures" sheets,
   the same shape Export writes).

   Load order matters: classic scripts share one global scope, and this file
   needs el(), openModal(), saveSetting() and render() from the files before it. */

const OPPS_KEY = "opportunities";
const OPPS_SCHEMA = "opportunities/1";
let OPPS = null;
let oppsSaveT = null;
let oppsDirty = false;
let oppsSection = "overview";

const OPPS_TRACKS = {
  career: {
    label: "Career",
    noun: "opportunity",
    stages: ["Lead", "Outreach", "Conversation", "Interviewing", "Offer", "On hold", "Closed"],
    inactive: ["On hold", "Closed"],
    fields: [
      { key: "name",      label: "Opportunity", type: "text", required: true },
      { key: "stage",     label: "Stage", type: "stage" },
      { key: "priority",  label: "Priority", type: "priority" },
      { key: "next",      label: "Next step", type: "text" },
      { key: "due",       label: "Next step date", type: "date" },
      { key: "type",      label: "Type", type: "text", placeholder: "Interview, lead, networking…" },
      { key: "contact",   label: "Contact / path", type: "text" },
      { key: "lastTouch", label: "Last touch", type: "date" },
      { key: "fit",       label: "Fit (1 to 5)", type: "rating" },
      { key: "notes",     label: "Notes", type: "textarea" },
    ],
  },
  ventures: {
    label: "Ventures",
    noun: "venture",
    stages: ["Idea", "Validating", "Building", "Launched", "Scaling", "Paused"],
    inactive: ["Paused"],
    fields: [
      { key: "name",     label: "Venture", type: "text", required: true },
      { key: "stage",    label: "Stage", type: "stage" },
      { key: "priority", label: "Priority", type: "priority" },
      { key: "next",     label: "Next step", type: "text" },
      { key: "due",      label: "Next step date", type: "date" },
      { key: "category", label: "Category", type: "text" },
      { key: "partners", label: "Partners", type: "text" },
      { key: "profit",   label: "Est. annual profit ($)", type: "number" },
      { key: "effort",   label: "Effort left (1 to 5)", type: "rating" },
      { key: "passive",  label: "Passiveness (1 to 5)", type: "rating" },
      { key: "cost",     label: "Launch cost (1 to 5)", type: "rating" },
      { key: "notes",    label: "Notes", type: "textarea" },
    ],
  },
};
const OPPS_PRIORITIES = [
  { key: "High",   color: "#38a66f" },
  { key: "Medium", color: "#c9a227" },
  { key: "Low",    color: "#b3b3b3" },
];
const OPPS_STAGE_COLORS = {
  Lead: "#b3b3b3", Outreach: "#c9a227", Conversation: "#5b8db8", Interviewing: "#00859b",
  Offer: "#38a66f", "On hold": "#c0782a", Closed: "#9a6b63",
  Idea: "#b3b3b3", Validating: "#c9a227", Building: "#5b8db8", Launched: "#38a66f",
  Scaling: "#00859b", Paused: "#c0782a",
};
const OPPS_SECTIONS = [["overview", "Overview"], ["career", "Career"], ["ventures", "Ventures"]];

// ---- State ----------------------------------------------------------------
// Re-read from STATE whenever nothing is waiting to be saved, so an edit made
// on another device shows up after loadState() without a page reload.
function normalizeOpps() {
  if (OPPS && oppsDirty) return;
  let saved = {};
  try { saved = JSON.parse((STATE.settings && STATE.settings[OPPS_KEY]) || "{}"); } catch (e) { saved = {}; }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = {};
  OPPS = Object.assign({ schema: OPPS_SCHEMA, career: [], ventures: [] }, saved);
  Object.keys(OPPS_TRACKS).forEach((t) => {
    if (!Array.isArray(OPPS[t])) OPPS[t] = [];
    OPPS[t] = OPPS[t].filter((it) => it && typeof it === "object").map((it) => oppsClean(t, it));
  });
  OPPS.schema = OPPS_SCHEMA;
}
function oppsClean(track, it) {
  const def = OPPS_TRACKS[track];
  const out = { id: it.id || oppsUid() };
  def.fields.forEach((f) => {
    let v = it[f.key];
    if (v === undefined || v === null) v = "";
    if (f.type === "stage") v = oppsMatch(def.stages, v) || def.stages[0];
    else if (f.type === "priority") v = oppsPriority(v);
    else if (f.type === "rating") v = oppsRating(v);
    else if (f.type === "number") v = v === "" || isNaN(Number(v)) ? "" : Number(v);
    else if (f.type === "date") v = oppsDate(v);
    else v = String(v).trim();
    out[f.key] = v;
  });
  return out;
}
function oppsSave(immediate) {
  oppsDirty = true;
  clearTimeout(oppsSaveT);
  if (immediate) { oppsFlush(); return; }
  oppsSaveT = setTimeout(oppsFlush, 500);
}
function oppsFlush() {
  if (!oppsDirty || !OPPS) return;
  clearTimeout(oppsSaveT);
  oppsSaveT = null;
  oppsDirty = false;
  STATE.settings[OPPS_KEY] = JSON.stringify(OPPS);
  saveSetting(OPPS_KEY, STATE.settings[OPPS_KEY]);
}
window.addEventListener("beforeunload", () => { try { oppsFlush(); } catch (e) {} });
window.addEventListener("blur", () => { try { oppsFlush(); } catch (e) {} });

// ---- Helpers --------------------------------------------------------------
function oppsUid() { return "o_" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function oppsMatch(list, v) {
  const s = String(v || "").trim().toLowerCase();
  return list.find((x) => x.toLowerCase() === s) || "";
}
function oppsPriority(v) {
  const s = String(v || "").trim().toLowerCase();
  if (!s) return "";
  if (s.startsWith("h")) return "High";
  if (s.startsWith("m")) return "Medium";
  if (s.startsWith("l")) return "Low";
  return "";
}
function oppsRating(v) {
  if (v === "" || v === null || v === undefined) return "";
  const n = Math.round(Number(v));
  return n >= 1 && n <= 5 ? n : "";
}
function oppsPad(n) { return String(n).padStart(2, "0"); }
function oppsLocalDate(d) { return `${d.getFullYear()}-${oppsPad(d.getMonth() + 1)}-${oppsPad(d.getDate())}`; }
/** Anything a spreadsheet or a date input hands over becomes YYYY-MM-DD, or "". */
function oppsDate(v) {
  if (v === "" || v === null || v === undefined) return "";
  if (v instanceof Date) return isNaN(v) ? "" : oppsLocalDate(v);
  if (typeof v === "number") {                       // an Excel serial date
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    return isNaN(d) ? "" : `${d.getUTCFullYear()}-${oppsPad(d.getUTCMonth() + 1)}-${oppsPad(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d) ? "" : oppsLocalDate(d);
}
function oppsToday() { return oppsLocalDate(new Date()); }
function oppsDaysFromToday(ds) {
  if (!ds) return null;
  const [y, m, d] = ds.split("-").map(Number);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - t) / 86400000);
}
function oppsDueLabel(ds) {
  const n = oppsDaysFromToday(ds);
  if (n === null) return { text: "No date", cls: "none" };
  if (n < 0) return { text: `${-n}d overdue`, cls: "late" };
  if (n === 0) return { text: "Today", cls: "soon" };
  if (n === 1) return { text: "Tomorrow", cls: "soon" };
  const [y, m, d] = ds.split("-").map(Number);
  const txt = new Date(y, m - 1, d).toLocaleDateString([], { month: "short", day: "numeric" });
  return { text: txt, cls: n <= 7 ? "soon" : "later" };
}
function oppsIsActive(track, it) { return !OPPS_TRACKS[track].inactive.includes(it.stage); }
/** Passiveness, low effort and low launch cost each count for up to 5. */
function oppsScore(it) {
  if (it.effort === "" || it.passive === "" || it.cost === "") return null;
  return it.passive + (6 - it.effort) + (6 - it.cost);
}
function oppsMoney(n) {
  if (n === "" || n === null || isNaN(n)) return "";
  const s = "$" + Math.abs(Math.round(n)).toLocaleString();
  return n < 0 ? `(${s})` : s;
}
function oppsPriColor(p) { const x = OPPS_PRIORITIES.find((q) => q.key === p); return x ? x.color : "transparent"; }
function oppsPriRank(p) { return p === "High" ? 0 : p === "Medium" ? 1 : p === "Low" ? 2 : 3; }

// ---- Render ---------------------------------------------------------------
function renderOpps() {
  normalizeOpps();
  const board = $("#board");
  const wrap = el("div", { class: "cn-wrap op-wrap" });

  const head = el("div", { class: "cn-head" });
  const ht = el("div", {});
  ht.append(el("h2", { class: "cn-h2" }, "Opportunities"));
  ht.append(el("div", { class: "cn-sub" }, "Career moves and side ventures in one pipeline, with the next step for each."));
  head.append(ht);
  const hb = el("div", { class: "cn-headbtns" });
  hb.append(el("button", { class: "tool-btn", title: "Download the pipeline as an .xlsx with Career and Ventures sheets", onClick: oppsExport }, "↓ Export"));
  hb.append(el("button", { class: "tool-btn", title: "Load rows from an .xlsx with Career and/or Ventures sheets", onClick: oppsImport }, "↑ Import"));
  head.append(hb);
  wrap.append(head);

  const tabs = el("div", { class: "cn-tabs" });
  OPPS_SECTIONS.forEach(([k, label]) => {
    const t = el("button", { class: "cn-tab" + (oppsSection === k ? " on" : ""),
      onClick: () => { oppsFlush(); oppsSection = k; render(); } }, label);
    if (OPPS_TRACKS[k]) {
      const n = OPPS[k].filter((it) => oppsIsActive(k, it)).length;
      if (n) t.append(el("span", { class: "cn-tab-n" }, String(n)));
    }
    tabs.append(t);
  });
  wrap.append(tabs);

  const body = el("div", { class: "cn-body" });
  wrap.append(body);
  board.append(wrap);

  if (oppsSection === "overview") renderOppsOverview(body);
  else renderOppsBoard(body, oppsSection);
}

// ---- 1. Overview ----------------------------------------------------------
function renderOppsOverview(host) {
  if (!OPPS.career.length && !OPPS.ventures.length) {
    const empty = el("div", { class: "op-empty-card" });
    empty.append(el("div", { class: "cn-sec-h" }, "Nothing in the pipeline yet"));
    empty.append(el("div", { class: "cn-sub" },
      "Add a career opportunity or a venture, or import an .xlsx with Career and Ventures sheets."));
    const btns = el("div", { class: "op-empty-btns" });
    btns.append(el("button", { class: "tool-btn accent-teal", onClick: () => oppsEdit("career", null) }, "+ Career opportunity"));
    btns.append(el("button", { class: "tool-btn accent-teal", onClick: () => oppsEdit("ventures", null) }, "+ Venture"));
    btns.append(el("button", { class: "tool-btn", onClick: oppsImport }, "↑ Import .xlsx"));
    empty.append(btns);
    host.append(empty);
    return;
  }

  const open = [];
  Object.keys(OPPS_TRACKS).forEach((t) => OPPS[t].forEach((it) => { if (oppsIsActive(t, it)) open.push({ t, it }); }));
  const dated = open.filter((x) => x.it.next && x.it.due);
  const overdue = dated.filter((x) => oppsDaysFromToday(x.it.due) < 0).length;
  const week = dated.filter((x) => { const n = oppsDaysFromToday(x.it.due); return n >= 0 && n <= 7; }).length;
  const career = OPPS.career.filter((it) => oppsIsActive("career", it));
  const interviewing = OPPS.career.filter((it) => it.stage === "Interviewing").length;
  const offers = OPPS.career.filter((it) => it.stage === "Offer").length;
  const live = OPPS.ventures.filter((it) => it.stage === "Launched" || it.stage === "Scaling").length;
  const noStep = open.filter((x) => !x.it.next).length;

  const tiles = el("div", { class: "op-tiles" });
  const tile = (n, label, sub, cls) => {
    const d = el("div", { class: "op-tile" + (cls ? " " + cls : "") });
    d.append(el("div", { class: "op-tile-n" }, String(n)));
    d.append(el("div", { class: "op-tile-l" }, label));
    if (sub) d.append(el("div", { class: "op-tile-s" }, sub));
    return d;
  };
  tiles.append(tile(career.length, "Open career opportunities", `${OPPS.career.length} tracked`));
  tiles.append(tile(interviewing, "Interviewing", offers ? `${offers} offer${offers === 1 ? "" : "s"}` : "No offers yet"));
  tiles.append(tile(live, "Live ventures", `${OPPS.ventures.length} tracked`));
  tiles.append(tile(overdue, "Next steps overdue", `${week} due in the next 7 days`, overdue ? "late" : ""));
  host.append(tiles);

  const cols = el("div", { class: "op-cols" });
  const funnels = el("div", { class: "op-col" });
  ["career", "ventures"].forEach((t) => funnels.append(oppsFunnel(t)));
  cols.append(funnels);

  const nextCard = el("div", { class: "op-card op-col" });
  const nh = el("div", { class: "cn-sec-head" });
  nh.append(el("div", { class: "cn-sec-h" }, "Up next"));
  nextCard.append(nh);
  const queue = open.filter((x) => x.it.next).sort((a, b) => {
    const ad = a.it.due || "9999-99-99", bd = b.it.due || "9999-99-99";
    if (ad !== bd) return ad < bd ? -1 : 1;
    return oppsPriRank(a.it.priority) - oppsPriRank(b.it.priority);
  });
  if (!queue.length) nextCard.append(el("div", { class: "cn-empty" }, "No next steps written yet. Open any card to add one."));
  queue.slice(0, 14).forEach((x) => nextCard.append(oppsNextRow(x.t, x.it)));
  if (queue.length > 14) nextCard.append(el("div", { class: "cn-more" }, `${queue.length - 14} more on the Career and Ventures boards.`));
  if (noStep) nextCard.append(el("div", { class: "cn-sec-note op-nostep" },
    `${noStep} open item${noStep === 1 ? " has" : "s have"} no next step.`));
  cols.append(nextCard);
  host.append(cols);
}

function oppsFunnel(track) {
  const def = OPPS_TRACKS[track];
  const card = el("div", { class: "op-card" });
  const h = el("div", { class: "cn-sec-head" });
  h.append(el("div", { class: "cn-sec-h" }, `${def.label} by stage`));
  h.append(el("button", { class: "tool-btn", onClick: () => { oppsSection = track; render(); } }, "Open board"));
  card.append(h);
  const counts = def.stages.map((s) => OPPS[track].filter((it) => it.stage === s));
  const max = Math.max(1, ...counts.map((c) => c.length));
  def.stages.forEach((s, i) => {
    const list = counts[i];
    const hi = list.filter((it) => it.priority === "High").length;
    const row = el("div", { class: "op-fun-row" + (def.inactive.includes(s) ? " dim" : "") });
    row.append(el("span", { class: "op-fun-l" }, s));
    const bar = el("div", { class: "op-fun-track" });
    bar.append(el("div", { class: "op-fun-bar", style: `width:${(list.length / max) * 100}%;background:${OPPS_STAGE_COLORS[s] || "var(--sage)"}` }));
    row.append(bar);
    row.append(el("span", { class: "op-fun-n" }, list.length ? String(list.length) : "–"));
    row.append(el("span", { class: "op-fun-hi", title: "High priority" }, hi ? `${hi} high` : ""));
    card.append(row);
  });
  return card;
}

function oppsNextRow(track, it) {
  const due = oppsDueLabel(it.due);
  const row = el("div", { class: "op-next", onClick: () => oppsEdit(track, it) });
  row.append(el("span", { class: "op-pri-dot", style: `background:${oppsPriColor(it.priority)}`, title: it.priority || "No priority" }));
  const main = el("div", { class: "op-next-main" });
  const top = el("div", { class: "op-next-top" });
  top.append(el("span", { class: "op-next-name" }, it.name));
  top.append(el("span", { class: "cn-chip" }, OPPS_TRACKS[track].label));
  main.append(top);
  main.append(el("div", { class: "op-next-step" }, it.next));
  row.append(main);
  row.append(el("span", { class: "op-due " + due.cls }, due.text));
  return row;
}

// ---- 2 and 3. Stage boards -------------------------------------------------
function renderOppsBoard(host, track) {
  const def = OPPS_TRACKS[track];
  const bar = el("div", { class: "cn-sec-head" });
  bar.append(el("div", { class: "cn-sec-note", style: "margin:0" },
    track === "ventures"
      ? "Score (of 15) adds passiveness, low effort left and low launch cost once all three are rated."
      : "Click a card to edit it. The arrows move it one stage."));
  bar.append(el("button", { class: "tool-btn accent-teal", onClick: () => oppsEdit(track, null) }, `+ Add ${def.noun}`));
  host.append(bar);

  const cols = el("div", { class: "op-board" });
  def.stages.forEach((s, si) => {
    const items = OPPS[track].filter((it) => it.stage === s)
      .sort((a, b) => oppsPriRank(a.priority) - oppsPriRank(b.priority) || a.name.localeCompare(b.name));
    const col = el("div", { class: "op-stage" + (def.inactive.includes(s) ? " dim" : "") });
    const ch = el("div", { class: "op-stage-h", style: `--sc:${OPPS_STAGE_COLORS[s] || "var(--sage)"}` });
    ch.append(el("span", {}, s));
    ch.append(el("span", { class: "op-stage-n" }, String(items.length)));
    col.append(ch);
    items.forEach((it) => col.append(oppsCard(track, it, si)));
    if (!items.length) col.append(el("div", { class: "op-stage-empty" }, "–"));
    cols.append(col);
  });
  host.append(cols);
}

function oppsCard(track, it, si) {
  const def = OPPS_TRACKS[track];
  const card = el("div", { class: "op-cardlet", style: `--pc:${oppsPriColor(it.priority)}`, onClick: () => oppsEdit(track, it) });
  card.append(el("div", { class: "op-cl-name" }, it.name));
  const sub = track === "career" ? (it.type || it.contact) : (it.category || it.partners);
  if (sub) card.append(el("div", { class: "op-cl-sub" }, sub));
  if (it.next) card.append(el("div", { class: "op-cl-next" }, it.next));
  const meta = el("div", { class: "op-cl-meta" });
  if (it.priority) meta.append(el("span", { class: "op-pill", style: `--pc:${oppsPriColor(it.priority)}` }, it.priority));
  if (it.due) { const d = oppsDueLabel(it.due); meta.append(el("span", { class: "op-due " + d.cls }, d.text)); }
  if (track === "ventures") {
    const sc = oppsScore(it);
    if (sc !== null) meta.append(el("span", { class: "cn-chip", title: "Score of 15" }, `${sc}/15`));
    if (it.profit !== "") meta.append(el("span", { class: "cn-chip" }, oppsMoney(it.profit)));
  }
  const mv = el("span", { class: "op-mv" });
  const move = (dir) => (e) => {
    e.stopPropagation();
    it.stage = def.stages[si + dir];
    oppsSave(true);
    render();
  };
  if (si > 0) mv.append(el("button", { class: "cn-x", title: `Move to ${def.stages[si - 1]}`, onClick: move(-1) }, "‹"));
  if (si < def.stages.length - 1) mv.append(el("button", { class: "cn-x", title: `Move to ${def.stages[si + 1]}`, onClick: move(1) }, "›"));
  meta.append(mv);
  card.append(meta);
  return card;
}

// ---- Edit -------------------------------------------------------------------
function oppsEdit(track, item) {
  const def = OPPS_TRACKS[track];
  const isNew = !item;
  const draft = Object.assign(oppsClean(track, {}), item || {});
  openModal(isNew ? `New ${def.noun}` : `Edit ${def.noun}`, (body, close) => {
    body.classList.add("op-form");
    const inputs = {};
    def.fields.forEach((f) => {
      const lab = el("label", { class: "op-f" + (f.type === "textarea" || f.key === "name" || f.key === "next" ? " wide" : "") });
      lab.append(el("span", { class: "op-f-l" }, f.label));
      let inp;
      if (f.type === "stage" || f.type === "priority" || f.type === "rating") {
        inp = el("select", { class: "field" });
        const opts = f.type === "stage" ? def.stages
          : f.type === "priority" ? ["", ...OPPS_PRIORITIES.map((p) => p.key)]
          : ["", 1, 2, 3, 4, 5];
        opts.forEach((o) => {
          const opt = el("option", { value: String(o) }, o === "" ? "–" : String(o));
          if (String(draft[f.key]) === String(o)) opt.selected = true;
          inp.append(opt);
        });
      } else if (f.type === "textarea") {
        inp = el("textarea", { class: "field", rows: "3" });
        inp.value = draft[f.key] || "";
      } else {
        inp = el("input", { class: "field", type: f.type === "date" ? "date" : f.type === "number" ? "number" : "text",
          placeholder: f.placeholder || "" });
        inp.value = draft[f.key] === "" ? "" : String(draft[f.key]);
      }
      inputs[f.key] = inp;
      lab.append(inp);
      body.append(lab);
    });

    const acts = el("div", { class: "op-f-acts" });
    if (!isNew) {
      acts.append(el("button", { class: "tool-btn op-del", onClick: () => {
        if (!confirm(`Delete "${item.name}"?\n\nThe version before this stays in Edit → Data history.`)) return;
        OPPS[track] = OPPS[track].filter((x) => x.id !== item.id);
        oppsSave(true);
        close();
        render();
      } }, "Delete"));
    }
    acts.append(el("span", { style: "flex:1" }));
    acts.append(el("button", { class: "tool-btn", onClick: close }, "Cancel"));
    const save = () => {
      const raw = { id: draft.id };
      def.fields.forEach((f) => { raw[f.key] = inputs[f.key].value; });
      if (!String(raw.name || "").trim()) { inputs.name.classList.add("cn-need"); inputs.name.focus(); return; }
      const clean = oppsClean(track, raw);
      if (isNew) OPPS[track].push(clean);
      else Object.assign(item, clean);
      oppsSave(true);
      close();
      render();
    };
    acts.append(el("button", { class: "tool-btn accent-teal", onClick: save }, isNew ? "Add" : "Save"));
    body.append(acts);
    body.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
    });
    setTimeout(() => inputs.name.focus(), 0);
  });
}

// ---- Import / export -----------------------------------------------------
// Headers are matched loosely, so the same file works whether it came from
// Export here or from a spreadsheet laid out by hand.
const OPPS_HEADER_MAP = [
  [/^(opportunity|venture|name|company)/, "name"],
  [/^nextstepdate|^due|^nextdate/, "due"],
  [/^nextstep|^next$/, "next"],
  [/^stage|^status/, "stage"],
  [/^priority/, "priority"],
  [/^type/, "type"],
  [/^category/, "category"],
  [/^contact/, "contact"],
  [/^partner/, "partners"],
  [/^lasttouch/, "lastTouch"],
  [/^fit/, "fit"],
  [/profit/, "profit"],
  [/^effort/, "effort"],
  [/^passive/, "passive"],
  [/^launchcost|^cost/, "cost"],
  [/^notes?/, "notes"],
];
function oppsHeaderKey(h) {
  const s = String(h || "").toLowerCase().replace(/[^a-z]/g, "");
  const hit = OPPS_HEADER_MAP.find(([re]) => re.test(s));
  return hit ? hit[1] : null;
}
function oppsRowsFromSheet(ws, track) {
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  return rows.map((r) => {
    const raw = {};
    Object.keys(r).forEach((h) => { const k = oppsHeaderKey(h); if (k && raw[k] === undefined) raw[k] = r[h]; });
    return raw;
  }).filter((raw) => String(raw.name || "").trim())
    .map((raw) => oppsClean(track, raw));
}

function oppsImport() {
  if (typeof XLSX === "undefined") { alert("The spreadsheet reader didn't load. Reload the page and try again."); return; }
  normalizeOpps();
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".xlsx,.xls,.csv";
  inp.addEventListener("change", async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    let wb;
    try { wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true }); }
    catch (e) { alert("That file couldn't be read as a spreadsheet."); return; }
    const found = {};
    wb.SheetNames.forEach((n) => {
      const s = n.toLowerCase();
      if (s.includes("career") && !found.career) found.career = oppsRowsFromSheet(wb.Sheets[n], "career");
      else if (s.includes("venture") && !found.ventures) found.ventures = oppsRowsFromSheet(wb.Sheets[n], "ventures");
    });
    const tracks = Object.keys(found);
    if (!tracks.length) {
      alert("No sheet named Career or Ventures was found in that file.\n\nName the tabs Career and Ventures, with a header row on each.");
      return;
    }
    const lines = tracks.map((t) => `${OPPS_TRACKS[t].label}: ${found[t].length} rows in the file, ${OPPS[t].length} here now`);
    if (!confirm(`Replace these with the rows from the file?\n\n${lines.join("\n")}\n\n`
      + "Anything not in the file is left as it is. The version you're replacing stays in Edit → Data history.")) return;
    tracks.forEach((t) => { OPPS[t] = found[t]; });
    oppsSave(true);
    render();
  });
  inp.click();
}

function oppsExport() {
  if (typeof XLSX === "undefined") { alert("The spreadsheet writer didn't load. Reload the page and try again."); return; }
  normalizeOpps();
  oppsFlush();
  const wb = XLSX.utils.book_new();
  Object.keys(OPPS_TRACKS).forEach((t) => {
    const def = OPPS_TRACKS[t];
    const header = def.fields.map((f) => f.label);
    const rows = OPPS[t].map((it) => def.fields.map((f) => it[f.key]));
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = header.map((h, i) => ({ wch: Math.min(48, Math.max(10, h.length + 2,
      ...rows.map((r) => String(r[i] == null ? "" : r[i]).length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, def.label);
  });
  XLSX.writeFile(wb, `opportunities-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
