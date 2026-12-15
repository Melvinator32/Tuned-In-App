/* Tuned In — the Progress Scorecard.

   The Role Expectations Scorecard (goals.js) reads a career ladder that only
   the personal build has content for; on anyone else's board it exported an
   empty page. This is the scorecard every board can fill: each value, the
   goals under it, how far along each one is, and the finished work that
   proves it.

   Nothing new is recorded. Progress is gsGoalProgress (the same number the
   dashboard bars show), evidence is gsTiedTasks plus the __done_date stamp the
   server already writes, and the weekly momentum strip reuses progress.js.

   Two clocks, kept apart on purpose:
     - progress is where each goal stands TODAY, whatever window is chosen
     - the window (optional from/through) only narrows which completed work
       is cited as evidence and counted as "done in period"
*/

function pscEsc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function pscPct(x) { return Math.round(Math.max(0, Math.min(1, Number(x) || 0)) * 100); }
function pscInWindow(ymd, opts) {
  if (!ymd) return !opts.from && !opts.through;
  if (opts.from && ymd < opts.from) return false;
  if (opts.through && ymd > opts.through) return false;
  return true;
}

// ---- Reporting windows ------------------------------------------------------
// Presets are stored by key, not by dates, so "Year to date" picked in March
// is still year to date when the modal is opened in June. Only Custom keeps
// the literal dates. Shared by this scorecard and the Role scorecard (goals.js).
const PSC_RANGES = [
  ["all", "All time"],
  ["30d", "Past 30 days"],
  ["90d", "Past 90 days"],
  ["6m", "Past 6 months"],
  ["12m", "Past year"],
  ["ytd", "Year to date"],
  ["qtd", "This quarter"],
  ["lq", "Last quarter"],
  ["ly", "Last year"],
  ["custom", "Custom"],
];
const PSC_RANGE_KEY = "tunedin.scorecardRange";
const PSC_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pscUtc(ymd) {
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}
function pscYmd(t) { return new Date(t).toISOString().slice(0, 10); }
function pscAddDays(ymd, n) { return pscYmd(pscUtc(ymd) + n * 86400000); }
/** Calendar months back or forward, clamped so Aug 31 minus 6 months is Feb 28/29. */
function pscAddMonths(ymd, n) {
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return pscYmd(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
}
/** A preset's dates as of `today`. Past N windows end today and include it. */
function pscRangeFor(key, today) {
  today = today || todayYMD();
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  const qStart = Math.floor((m - 1) / 3) * 3;                    // 0-based month the quarter opens
  switch (key) {
    case "30d": return { from: pscAddDays(today, -29), through: today };
    case "90d": return { from: pscAddDays(today, -89), through: today };
    case "6m":  return { from: pscAddDays(pscAddMonths(today, -6), 1), through: today };
    case "12m": return { from: pscAddDays(pscAddMonths(today, -12), 1), through: today };
    case "ytd": return { from: `${y}-01-01`, through: today };
    case "qtd": return { from: pscYmd(Date.UTC(y, qStart, 1)), through: today };
    case "lq":  return { from: pscYmd(Date.UTC(y, qStart - 3, 1)), through: pscYmd(Date.UTC(y, qStart, 0)) };
    case "ly":  return { from: `${y - 1}-01-01`, through: `${y - 1}-12-31` };
    default:    return { from: "", through: "" };
  }
}
function pscRangeName(key) { return (PSC_RANGES.find(([k]) => k === key) || [, ""])[1]; }
/** "Jun 16, 2026" */
function pscFmtDate(ymd) {
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  return `${PSC_MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * The window picker both scorecard modals use: a preset dropdown plus the two
 * dates it resolves to. Editing either date switches the preset to Custom.
 * onChange receives { key, name, from, through } and fires once on build.
 */
function pscRangePicker(onChange) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PSC_RANGE_KEY) || "null"); } catch (e) { saved = null; }
  const start = saved && PSC_RANGES.some(([k]) => k === saved.key) ? saved : { key: "all" };

  const wrap = el("div", { class: "psc-range" });
  const sel = el("select", { class: "gd-sel psc-preset", "aria-label": "Reporting period" });
  PSC_RANGES.forEach(([k, l]) => sel.append(el("option", { value: k }, l)));
  const fromI = el("input", { type: "date", class: "gd-sel", "aria-label": "From" });
  const thruI = el("input", { type: "date", class: "gd-sel", "aria-label": "Through" });
  const dates = el("span", { class: "psc-dates" }, fromI, el("span", {}, "to"), thruI);
  wrap.append(el("span", { class: "psc-rl" }, "Period"), sel, dates);

  const state = { key: start.key, name: "", from: "", through: "" };
  const fire = () => {
    state.from = fromI.value || "";
    state.through = thruI.value || "";
    state.name = state.key === "custom" ? "" : pscRangeName(state.key);
    dates.style.display = state.key === "all" ? "none" : "";
    try {
      localStorage.setItem(PSC_RANGE_KEY, JSON.stringify(state.key === "custom"
        ? { key: "custom", from: state.from, through: state.through } : { key: state.key }));
    } catch (e) { /* private mode: just don't remember */ }
    onChange(Object.assign({}, state));
  };
  const applyPreset = (key) => {
    state.key = key;
    sel.value = key;
    if (key === "custom") return;
    const r = pscRangeFor(key);
    fromI.value = r.from; thruI.value = r.through;
  };

  applyPreset(start.key);
  if (start.key === "custom") { fromI.value = start.from || ""; thruI.value = start.through || ""; }
  sel.addEventListener("change", () => { applyPreset(sel.value); fire(); });
  const toCustom = () => { state.key = "custom"; sel.value = "custom"; fire(); };
  fromI.addEventListener("change", toCustom);
  thruI.addEventListener("change", toCustom);
  setTimeout(fire, 0);   // after the caller has its preview node in the DOM
  return wrap;
}

/** Filename-safe suffix for a window: "Past_6_months_2026-06-16_to_2026-12-15". */
function pscRangeSlug(opts) {
  if (!opts.from && !opts.through) return todayYMD();
  const span = `${opts.from || "start"}_to_${opts.through || todayYMD()}`;
  return opts.name ? opts.name.replace(/[^A-Za-z0-9]+/g, "_") + "_" + span : span;
}

/**
 * Buckets for the momentum strip. All time keeps the familiar last 12 weeks.
 * A window gets bars spanning exactly that window: weekly up to 26 weeks,
 * monthly beyond (a year of weekly bars is too thin to read on paper).
 */
function pscBuckets(opts, comps) {
  const today = todayYMD();
  const fmtWeek = (k) => k.slice(5).replace("-", "/");
  if (!opts.from && !opts.through) {
    const keys = typeof gpWeekKeys === "function" ? gpWeekKeys(12) : [];
    const idx = Object.fromEntries(keys.map((w, i) => [w, i]));
    const counts = new Array(keys.length).fill(0);
    comps.forEach((c) => { if (idx[c.week] !== undefined) counts[idx[c.week]]++; });
    return { unit: "week", keys, counts, labels: keys.map(fmtWeek),
      titles: keys.map((k) => "Week of " + k), current: keys.length - 1 };
  }
  const end = opts.through || today;
  const earliest = comps.map((c) => c.when).filter(Boolean).sort()[0];
  let begin = opts.from || (earliest && earliest < end ? earliest : pscAddDays(end, -83));
  const inWin = comps.filter((c) => pscInWindow(c.when, opts));
  const spanDays = (pscUtc(end) - pscUtc(begin)) / 86400000;

  if (spanDays <= 26 * 7) {
    const keys = [];
    for (let k = gpWeekStart(begin); k <= end; k = pscAddDays(k, 7)) keys.push(k);
    const idx = Object.fromEntries(keys.map((w, i) => [w, i]));
    const counts = new Array(keys.length).fill(0);
    inWin.forEach((c) => { const i = idx[gpWeekStart(c.when)]; if (i !== undefined) counts[i]++; });
    return { unit: "week", keys, counts, labels: keys.map(fmtWeek),
      titles: keys.map((k) => "Week of " + k), current: keys.indexOf(gpWeekStart(today)) };
  }

  let keys = [];
  for (let k = begin.slice(0, 7); k <= end.slice(0, 7); k = pscAddMonths(k + "-01", 1).slice(0, 7)) keys.push(k);
  if (keys.length > 60) keys = keys.slice(-60);
  const idx = Object.fromEntries(keys.map((w, i) => [w, i]));
  const counts = new Array(keys.length).fill(0);
  inWin.forEach((c) => { const i = idx[c.when.slice(0, 7)]; if (i !== undefined) counts[i]++; });
  const mon = (k) => PSC_MONTHS[+k.slice(5, 7) - 1];
  return { unit: "month", keys, counts,
    labels: keys.map((k, i) => (i === 0 || k.endsWith("-01")) ? `${mon(k)} '${k.slice(2, 4)}` : mon(k)),
    titles: keys.map((k) => `${mon(k)} ${k.slice(0, 4)}`), current: keys.indexOf(today.slice(0, 7)) };
}

/** How a goal is being measured, in a few words, or "" for task-driven goals. */
function pscTrackingLabel(g) {
  const tr = g.tracking;
  if (!tr || !tr.type) return "";
  const n = (v) => { const x = Number(v); return Number.isFinite(x) ? (+x.toFixed(2)).toLocaleString("en-US") : "0"; };
  if (tr.type === "metric") {
    // Money reads as money: "$11,400 of $21,000", not "11400 of 21000 $".
    if (/^\s*\$\s*$/.test(tr.unit || "")) return `$${n(tr.current)} of $${n(tr.target)}`;
    return `${n(tr.current)} of ${n(tr.target)}${tr.unit ? " " + tr.unit : ""}`;
  }
  if (tr.type === "streak") return `Streak ${n(tr.current)} of ${n(tr.target)}`;
  if (tr.type === "percent") return `${n(tr.current)}% complete`;
  if (tr.type === "milestone") {
    const ms = tr.milestones || [];
    return `${ms.filter((m) => m.done).length} of ${ms.length} milestones`;
  }
  if (tr.type === "deadline" && tr.deadline) return "Due " + String(tr.deadline).slice(0, 10);
  return "";
}

/** Everything the scorecard shows, as plain data. */
function pscData(opts) {
  opts = opts || {};
  loadGoals();
  const sc = STATE.columns.find((c) => c.type === "status");
  const pc = primaryCol();
  const isDone = (t) => !!sc && String(t.cells[sc.id] || "") === "Done";

  const goals = (GOALS.ideas || []).filter((g) =>
    !gsIdeaHidden(g.id) && !g.dashHidden && (opts.includeDoneGoals || g.status !== "done"));

  // Parents before their sub-goals, so a sub-goal reads as part of its parent.
  const ordered = [];
  const ids = new Set(goals.map((g) => g.id));
  const byParent = new Map();
  goals.forEach((g) => {
    const k = g.parent && ids.has(g.parent) ? g.parent : "";
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k).push(g);
  });
  const walk = (k, depth) => (byParent.get(k) || []).forEach((g) => {
    ordered.push({ g, depth });
    if (depth < 4) walk(g.id, depth + 1);
  });
  walk("", 0);

  const goalRow = ({ g, depth }) => {
    const tasks = gsTiedTasks(g).map((t) => ({
      name: String(t.cells[pc.id] || "Untitled"),
      done: isDone(t),
      when: String(t.cells["__done_date"] || "").slice(0, 10),
    }));
    const done = tasks.filter((t) => t.done);
    const evidence = done.filter((t) => pscInWindow(t.when, opts))
      .sort((a, b) => String(b.when).localeCompare(String(a.when)));
    const open = tasks.filter((t) => !t.done);
    const last = done.map((t) => t.when).filter(Boolean).sort().pop() || "";
    return {
      id: g.id, text: g.text || "Untitled goal", depth,
      complete: g.status === "done",
      progress: gsGoalProgress(g),
      tracking: pscTrackingLabel(g),
      total: tasks.length, doneN: done.length,
      evidence, open, last,
    };
  };

  const sections = [];
  const pillarKeys = gsPillars().filter((p) => !gsPillarHidden(p.key)).map((p) => p.key).concat([""]);
  pillarKeys.forEach((pk) => {
    const rows = ordered.filter(({ g }) => (g.pillar || "") === pk || (pk === "" && !gsPillars().some((p) => p.key === g.pillar)))
      .map(goalRow);
    if (!rows.length) return;
    const p = gsP(pk);
    // Averaged over goals still in play, matching the dashboard rollup and the
    // summary tile; a value whose goals are all achieved reads 100%.
    const live = rows.filter((r) => !r.complete);
    const prog = live.length ? live.reduce((s, r) => s + r.progress, 0) / live.length : 1;
    sections.push({
      key: pk, label: p.label || "Unassigned", color: p.color || "#b3b3b3",
      progress: prog, goals: rows,
      doneN: rows.reduce((s, r) => s + r.doneN, 0),
      total: rows.reduce((s, r) => s + r.total, 0),
      inWindow: rows.reduce((s, r) => s + r.evidence.length, 0),
      completeGoals: rows.filter((r) => r.complete).length,
    });
  });

  const allRows = sections.flatMap((s) => s.goals);
  const activeRows = allRows.filter((r) => !r.complete);

  // Momentum: completed pieces of work per week (or month, for long windows),
  // from the same source the Progress tab draws. Skipped quietly if
  // progress.js isn't loaded.
  const momentum = (typeof gpCompletions === "function" && typeof gpWeekStart === "function")
    ? pscBuckets(opts, gpCompletions()) : null;

  return {
    sections, momentum,
    totals: {
      goals: allRows.length,
      active: activeRows.length,
      completeGoals: allRows.filter((r) => r.complete).length,
      avgProgress: activeRows.length ? activeRows.reduce((s, r) => s + r.progress, 0) / activeRows.length : 0,
      doneTasks: allRows.reduce((s, r) => s + r.doneN, 0),
      openTasks: allRows.reduce((s, r) => s + r.open.length, 0),
      inWindow: allRows.reduce((s, r) => s + r.evidence.length, 0),
    },
  };
}

function pscWindowLabel(opts) {
  let span = "";
  if (opts.from && opts.through) span = `${pscFmtDate(opts.from)} to ${pscFmtDate(opts.through)}`;
  else if (opts.from) span = `since ${pscFmtDate(opts.from)}`;
  else if (opts.through) span = `through ${pscFmtDate(opts.through)}`;
  if (!span) return "";
  return opts.name ? `${opts.name} (${span})` : span;
}

/** Finished work per bucket as a small bar strip. */
function pscMomentumSvg(m) {
  if (!m || !m.keys.length) return "";
  const n = m.keys.length;
  const W = 560, H = 100, padB = 18, padT = 14, gap = n > 30 ? 3 : 6;
  const max = Math.max(1, ...m.counts);
  const bw = (W - gap * (n - 1)) / n;
  const plotH = H - padB - padT;
  const step = Math.max(1, Math.ceil(n / 12));
  let bars = "";
  m.counts.forEach((c, i) => {
    const h = c ? Math.max(3, (c / max) * plotH) : 2;
    const x = i * (bw + gap), y = padT + plotH - h;
    const cur = i === m.current;
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${c ? (cur ? "#00bfb8" : "#00859b") : "#d9d9d6"}"><title>${pscEsc(m.titles[i])}: ${c} finished</title></rect>`;
    if (c && n <= 30) bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="middle" font-size="9" fill="#5d6b64">${c}</text>`;
    if (i % step === 0 || i === n - 1) bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="8.5" fill="#8a978f">${pscEsc(m.labels[i])}</text>`;
  });
  return `<svg class="mom" viewBox="0 0 ${W} ${H}" role="img" aria-label="Finished work per ${m.unit}">${bars}</svg>`;
}

function pscBar(p, color) {
  return `<span class="bar"><span class="fill" style="width:${pscPct(p)}%;background:${pscEsc(color)}"></span></span>`;
}

function pscExportHtml(opts) {
  opts = opts || {};
  const d = pscData(opts);
  const T = d.totals;
  const today = todayYMD();
  const win = pscWindowLabel(opts);
  const brand = ((window.PROFILE || {}).branding || {}).title || "Tuned In";

  const taskList = (list, cls, mark) => list.map((t) =>
    `<span class="${cls}">${mark}&nbsp;${pscEsc(t.name)}${
      (t.when && !opts.hideDates) ? `<span class="dt">${pscEsc(t.when.slice(5).replace("-", "/"))}</span>` : ""}</span>`)
    .join('<span class="sep">&middot;</span>');

  const goalHtml = (r, color) => {
    const n = r.evidence.length;
    const showOpen = !opts.hideOpen && r.open.length;
    const detail = (n || showOpen) ? `<details class="evwrap"><summary>${
      n ? `${n} finished${win ? " in period" : ""}` : "No finished work" + (win ? " in period" : "")}${
      showOpen ? ` &middot; ${r.open.length} open` : ""}</summary>${
      n ? `<div class="ev">${taskList(r.evidence, "d", "&#10003;")}</div>` : ""}${
      showOpen ? `<div class="ev">${taskList(r.open, "o", "&#9675;")}</div>` : ""}</details>` : "";
    const meta = [
      r.tracking,
      r.total ? `${r.doneN}/${r.total} tasks` : "no tasks tagged",
      r.last && !opts.hideDates ? `last win ${r.last}` : "",
    ].filter(Boolean).join(" &middot; ");
    return `<div class="goal${r.depth ? " sub" : ""}${r.complete ? " complete" : ""}">
      <div class="grow">
        <span class="gtext">${r.depth ? '<span class="subm">&#8627;</span>' : ""}${r.complete ? '<span class="won">&#10003; Achieved</span>' : ""}${pscEsc(r.text)}</span>
        <span class="gpct">${pscPct(r.progress)}%</span>
      </div>
      ${pscBar(r.progress, color)}
      <div class="gmeta">${meta}</div>
      ${detail}
    </div>`;
  };

  const sections = d.sections.map((s, i) => `
  <section class="val${i === 0 ? " first" : ""}">
    <div class="vhead" style="border-left-color:${pscEsc(s.color)}">
      <h2>${pscEsc(s.label)}</h2>
      <span class="vtally"><b>${pscPct(s.progress)}%</b> average &middot; <b>${s.doneN}</b>/${s.total} tasks done${
        win ? ` &middot; <b>${s.inWindow}</b> in period` : ""}${s.completeGoals ? ` &middot; <b>${s.completeGoals}</b> achieved` : ""}</span>
    </div>
    ${pscBar(s.progress, s.color).replace('class="bar"', 'class="bar vbar"')}
    <div class="goals">${s.goals.map((r) => goalHtml(r, s.color)).join("")}</div>
  </section>`).join("");

  const tiles = [
    [pscPct(T.avgProgress) + "%", "average progress", "across " + T.active + " active goal" + (T.active === 1 ? "" : "s")],
    [win ? T.inWindow : T.doneTasks, win ? "finished in period" : "tasks finished", win ? win : "tagged to a goal"],
    [T.openTasks, "tasks open", "still to do"],
    [T.completeGoals, "goals achieved", opts.includeDoneGoals ? "shown below" : "not listed"],
  ].map(([n, l, s]) => `<div class="tile"><div class="tn">${pscEsc(n)}</div><div class="tl">${pscEsc(l)}</div><div class="ts">${pscEsc(s)}</div></div>`).join("");

  const mom = pscMomentumSvg(d.momentum);
  const momHead = `Momentum &middot; finished work per ${d.momentum ? d.momentum.unit : "week"}${
    win ? " in period" : ", last 12 weeks"}`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Progress Scorecard &mdash; ${pscEsc(today)}</title>
<style>
 @page { size: letter portrait; margin: 12mm; }
 *{box-sizing:border-box;margin:0;padding:0}
 body{font-family:"Outfit",-apple-system,"Segoe UI",system-ui,sans-serif;color:#2c2a26;line-height:1.5;font-size:9.5pt;padding:20px;max-width:960px;margin:0 auto;background:#f5f4f1}
 header.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:2px solid #00859b;padding-bottom:9px;margin-bottom:14px}
 .mark{width:28px;height:29px;flex-shrink:0}
 h1{font-family:"Fraunces",Georgia,serif;font-size:16pt;letter-spacing:-.3px}
 .sub{color:#7a8a86;font-size:8.5pt}
 .summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
 .tile{background:#fff;border:1px solid #e6e3db;border-radius:10px;padding:10px 12px}
 .tn{font-family:"Fraunces",Georgia,serif;font-size:18pt;color:#00859b;line-height:1.1}
 .tl{font-size:8.5pt;font-weight:700;color:#2c2a26}
 .ts{font-size:7.6pt;color:#8a978f}
 .momwrap{background:#fff;border:1px solid #e6e3db;border-radius:10px;padding:10px 14px 6px;margin-bottom:18px}
 .momh{font-size:7.6pt;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:#00859b;margin-bottom:4px}
 .mom{width:100%;height:auto;display:block}
 section.val{background:#fff;border:1px solid #e6e3db;border-radius:10px;padding:18px 22px 14px;margin:0 0 16px;box-shadow:0 1px 3px rgba(0,0,0,.05);break-inside:avoid-page}
 .vhead{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;border-left:5px solid #00859b;padding:2px 0 6px 11px}
 .vhead h2{font-family:"Fraunces",Georgia,serif;font-size:13.5pt;letter-spacing:-.2px}
 .vtally{margin-left:auto;font-size:8.3pt;color:#5d6b64}
 .vtally b{font-family:"Fraunces",Georgia,serif;font-size:10.5pt;color:#00859b}
 .bar{display:block;height:6px;background:#ebe8e2;border-radius:4px;overflow:hidden}
 .bar .fill{display:block;height:100%;border-radius:4px}
 .vbar{height:8px;margin:2px 0 12px}
 .goals{display:grid;grid-template-columns:1fr 1fr;gap:12px 26px}
 .goal{break-inside:avoid}
 .goal.sub{grid-column:auto}
 .grow{display:flex;align-items:baseline;gap:8px;margin-bottom:3px}
 .gtext{font-weight:700;font-size:9.3pt;line-height:1.35}
 .goal.sub .gtext{font-weight:600;color:#4a4842}
 .subm{color:#b3b3b3;margin-right:5px;font-weight:400}
 .gpct{margin-left:auto;font-weight:800;font-size:8.5pt;color:#5d6b64}
 .won{display:inline-block;font-size:7pt;font-weight:800;color:#38a66f;background:#ebf2e6;border-radius:8px;padding:1px 6px;margin-right:6px;vertical-align:1px}
 .goal.complete .gtext{color:#5d6b64}
 .gmeta{font-size:7.8pt;color:#8a978f;margin-top:3px}
 .evwrap{margin:3px 0 0}
 .evwrap>summary{font-size:7.8pt;color:#00859b;cursor:pointer;list-style:none;user-select:none;display:inline-flex;align-items:center;gap:5px}
 .evwrap>summary::-webkit-details-marker{display:none}
 .evwrap>summary::before{content:"\\25B8";font-size:7pt;color:#b3b3b3}
 .evwrap[open]>summary::before{content:"\\25BE"}
 .ev{font-size:8pt;color:#5d6b64;margin:4px 0 2px 12px;line-height:1.9}
 .ev .d{color:#38a66f}
 .ev .o{color:#8a978f}
 .dt{color:#b3b3b3;font-size:7.2pt;margin-left:4px}
 .sep{color:#d9d9d6;margin:0 6px}
 .empty{background:#fff;border:1px dashed #d9d9d6;border-radius:10px;padding:24px;text-align:center;color:#8a978f}
 footer{margin-top:14px;padding-top:9px;border-top:1px solid #d9d9d6;font-size:7.4pt;color:#8a978f}
 @media (max-width:640px){ .summary{grid-template-columns:1fr 1fr} .goals{grid-template-columns:1fr} }
 @media print{
   body{padding:0;max-width:none;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
   .tile,.momwrap,section.val{box-shadow:none}
   .evwrap>summary{display:none}
   .evwrap::details-content{content-visibility:visible;display:block}
   .evwrap>.ev{display:block !important}
 }
</style></head><body>
<header class="top">
  ${typeof SC_BONSAI !== "undefined" ? `<svg class="mark" viewBox="0 0 200 210" aria-hidden="true">${SC_BONSAI}</svg>` : ""}
  <h1>Progress Scorecard</h1>
  <span class="sub">${pscEsc(today)}${win ? " &middot; " + pscEsc(win) : ""}</span>
</header>
<div class="summary">${tiles}</div>
${mom ? `<div class="momwrap"><div class="momh">${momHead}</div>${mom}</div>` : ""}
${sections || `<div class="empty">No goals yet. Add a goal on the Goals dashboard and tag tasks to it, and this scorecard fills itself in.</div>`}
<script>addEventListener("beforeprint",function(){document.querySelectorAll("details").forEach(function(d){d.open=true})})</script>
<footer>Progress is where each goal stands today${win ? "; finished work is limited to " + pscEsc(win) : ""}. &#10003; finished &middot; &#9675; open. Generated from ${pscEsc(brand)} on ${pscEsc(today)}.</footer>
</body></html>`;
}

function pscExport() {
  loadGoals();
  openModal("Progress scorecard", (body, close) => {
    body.append(el("p", { class: "ms-intro" },
      "Every value and goal with how far along it is, plus the finished work behind it. "
      + "Downloads as a web page you can open in any browser, share, or print to PDF."));

    const opts = { key: "all", name: "", from: "", through: "", includeDoneGoals: true, hideOpen: false, hideDates: false };

    body.append(pscRangePicker((r) => { Object.assign(opts, r); sync(); }));
    body.append(el("p", { class: "psc-hint" }, "The period limits which finished work is cited and counted, and sets the momentum chart. Progress percentages always show where things stand today."));

    const toggle = (label, key, invert) => {
      const w = el("label", { class: "ms-toggle", style: "margin-bottom:10px" });
      const cb = el("input", { type: "checkbox" });
      cb.checked = invert ? !opts[key] : !!opts[key];
      cb.addEventListener("change", () => { opts[key] = invert ? !cb.checked : cb.checked; sync(); });
      w.append(cb, el("span", {}, label));
      body.append(w);
    };
    toggle("Include achieved goals", "includeDoneGoals");
    toggle("Show open tasks under each goal", "hideOpen", true);
    toggle("Leave dates out", "hideDates");

    const preview = el("div", { class: "ms-intro" });
    const err = el("div", { class: "psc-err" });
    body.append(preview, err);

    const btns = el("div", { class: "ra-actions" });
    const dl = el("button", { class: "tool-btn accent-teal", onClick: () => {
      if (!valid()) return;
      const html = pscExportHtml(opts);
      const blob = new Blob([html], { type: "text/html" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `Progress_Scorecard_${pscRangeSlug(opts)}.html`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      close();
    } }, "↓ Download");
    const op = el("button", { class: "tool-btn", onClick: () => {
      if (!valid()) return;
      const w = window.open("", "_blank");
      if (!w) { alert("Your browser blocked the popup — use Download instead."); return; }
      w.document.write(pscExportHtml(opts));
      w.document.close();
    } }, "Open in a new tab");
    btns.append(dl, op);
    body.append(btns);

    function valid() {
      const bad = opts.from && opts.through && opts.from > opts.through;
      err.textContent = bad ? "The start date is after the end date." : "";
      dl.disabled = op.disabled = !!bad;
      return !bad;
    }
    function sync() {
      if (!valid()) { preview.textContent = ""; return; }
      const d = pscData(opts);
      const T = d.totals;
      preview.textContent = `${d.sections.length} value${d.sections.length === 1 ? "" : "s"} · ${T.goals} goal${T.goals === 1 ? "" : "s"} · `
        + `${(opts.from || opts.through) ? T.inWindow + " finished in period" : T.doneTasks + " tasks finished"} · ${pscPct(T.avgProgress)}% average progress.`;
    }
  });
}

/** A value's rollup for the dashboard header: the average of its goals' bars. */
function pscValueRollup(goals) {
  if (!goals.length) return null;
  return goals.reduce((s, g) => s + gsGoalProgress(g), 0) / goals.length;
}

(function pscInjectCss() {
  if (document.getElementById("psc-css")) return;
  const s = document.createElement("style");
  s.id = "psc-css";
  s.textContent = `
  .psc-range{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;margin-bottom:4px}
  .psc-range input,.psc-range select{width:auto}
  .psc-rl{font-weight:700}
  .psc-dates{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
  .psc-hint{font-size:12px;color:var(--muted,#8a978f);margin:0 0 12px}
  .psc-err{color:#c0392b;font-size:12px;min-height:16px;margin-bottom:6px}
  .gd-proll{display:inline-flex;align-items:center;gap:6px;margin-left:6px}
  .gd-proll .gd-bar{width:90px;height:6px;margin:0}
  .gd-proll-n{font-size:12px;font-weight:700;color:var(--muted,#6b7a74)}
  `;
  document.head.append(s);
})();
