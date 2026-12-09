/* Opportunities uses the signed-in board's settings store, including backups. */

const OPPORTUNITIES_KEY = "opportunities_pipeline";
const OPPORTUNITY_STAGES = [
  "Captured", "Qualifying", "Active", "Decision pending", "Won", "Passed", "Parked",
];
const OPPORTUNITY_TYPES = ["Client", "Referral", "Venture", "Career", "Other"];
let opportunityTypeFilter = "";

function opportunitiesRead(raw = STATE.settings?.[OPPORTUNITIES_KEY]) {
  if (raw == null) return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === "string")) {
    throw new Error("Invalid opportunities data");
  }
  return rows;
}

function opportunitySelect(options, value, label) {
  const select = el("select", { "aria-label": label });
  for (const option of options) select.append(el("option", { value: option }, option));
  select.value = value;
  return select;
}

function opportunityToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function renderOpportunities() {
  const dashboard = el("section", { class: "op-dashboard" });
  $("#board").append(dashboard);
  dashboard.append(el("h2", { class: "vibe-title" }, "Opportunities"));
  let rows;
  try {
    rows = opportunitiesRead();
  } catch {
    dashboard.append(el("p", { role: "alert" }, "The pipeline could not be opened. Check Edit → Data history for a recoverable copy."));
    return;
  }

  const today = opportunityToday();
  const weekEnd = new Date(today + "T12:00:00Z");
  weekEnd.setUTCDate(weekEnd.getUTCDate() + (7 - weekEnd.getUTCDay()) % 7);
  const sunday = weekEnd.toISOString().slice(0, 10);
  const openRows = rows.filter(row => OPPORTUNITY_STAGES.slice(0, 4).includes(row.stage));
  const active = rows.filter(row => row.stage === "Active").length;
  const due = openRows.filter(row => row.due && row.due <= sunday).length;
  const filters = el("div", { class: "op-bar" });
  const type = opportunitySelect(["All types", ...OPPORTUNITY_TYPES], opportunityTypeFilter || "All types", "Filter by type");
  type.addEventListener("change", () => {
    opportunityTypeFilter = type.value === "All types" ? "" : type.value;
    render();
    $("#board .op-bar select")?.focus();
  });
  filters.append(type, el("button", {
    type: "button", class: "tool-btn accent-teal", onClick: () => editOpportunity(),
  }, "+ Add opportunity"));
  dashboard.append(filters);

  const summary = el("div", { class: "op-summary" });
  for (const [number, label] of [[openRows.length, "Open"], [active, "Active · target 3"], [due, "Due by Sunday"], [rows.filter(row => row.stage === "Won").length, "Won"]]) {
    summary.append(el("div", { class: "op-stat" }, el("strong", {}, number), el("span", {}, label)));
  }
  dashboard.append(summary);

  if (!rows.length) {
    dashboard.append(el("p", { class: "op-empty" }, "Add a client lead, referral, venture, or career opportunity to start tracking it."));
    return;
  }

  const pipeline = el("div", { class: "op-pipeline" });
  const filtered = rows.filter(row => !opportunityTypeFilter || row.type === opportunityTypeFilter);
  for (const stage of OPPORTUNITY_STAGES) {
    const stageRows = filtered.filter(row => row.stage === stage)
      .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    const lane = el("section", { class: "op-lane" },
      el("h3", {}, stage, el("span", {}, stageRows.length)));
    for (const row of stageRows) {
      const card = el("button", { type: "button", class: "op-card", onClick: () => editOpportunity(row) },
        el("span", { class: "op-type" }, row.type), el("strong", {}, row.title));
      if (row.value) card.append(el("span", {}, row.value));
      if (row.next) card.append(el("span", { class: "op-next" }, row.next));
      if (row.due) {
        const date = new Date(row.due + "T12:00:00");
        const overdue = openRows.includes(row) && row.due < today;
        card.append(el("time", { datetime: row.due, class: overdue ? "op-overdue" : "" },
          (overdue ? "Overdue · " : "Due ") + date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })));
      }
      lane.append(card);
    }
    pipeline.append(lane);
  }
  dashboard.append(pipeline);
}

function editOpportunity(row) {
  const original = STATE.settings?.[OPPORTUNITIES_KEY] ?? null;
  openModal(row ? "Edit opportunity" : "Add opportunity", (body, close) => {
    const form = el("form", { class: "op-form" });
    const fields = {
      title: el("input", { required: "", maxlength: 160 }),
      type: opportunitySelect(OPPORTUNITY_TYPES, row?.type || "Client", "Type"),
      stage: opportunitySelect(OPPORTUNITY_STAGES, row?.stage || "Captured", "Stage"),
      contact: el("input", { maxlength: 200 }),
      value: el("input", { maxlength: 200, placeholder: "e.g. $500/month after direct costs" }),
      evidence: el("textarea", { rows: 3, maxlength: 4000 }),
      next: el("input", { maxlength: 300 }),
      due: el("input", { type: "date" }),
    };
    for (const [key, label] of [
      ["title", "Opportunity"], ["type", "Type"], ["stage", "Stage"],
      ["contact", "Who’s involved"], ["value", "Potential value or cost to test"],
      ["evidence", "Latest evidence or notes"], ["next", "Next action"], ["due", "Due date"],
    ]) {
      if (key !== "type" && key !== "stage") fields[key].value = row?.[key] || "";
      form.append(el("label", {}, label, fields[key]));
    }
    const status = el("p", { role: "status" });
    const save = el("button", { type: "submit", class: "tool-btn accent-teal" }, "Save opportunity");

    async function submit(remove) {
      let rows = opportunitiesRead(original);
      if (remove) {
        rows = rows.filter(item => item.id !== row.id);
      } else {
        const values = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value.trim()]));
        if (!values.title) {
          status.textContent = "Enter an opportunity name.";
          fields.title.focus();
          return;
        }
        const updated = { ...row, ...values, id: row?.id || crypto.randomUUID() };
        rows = row ? rows.map(item => item.id === row.id ? updated : item) : [...rows, updated];
      }
      const controls = [...form.elements];
      controls.forEach(control => { control.disabled = true; });
      status.textContent = "Saving…";
      try {
        const result = await api("/api/settings", {
          method: "PATCH",
          body: JSON.stringify({
            key: OPPORTUNITIES_KEY, value: JSON.stringify(rows), expected_value: original, force: true,
          }),
        });
        STATE.settings ||= {};
        STATE.settings[OPPORTUNITIES_KEY] = result.value;
        if (!remove && opportunityTypeFilter && opportunityTypeFilter !== fields.type.value) {
          opportunityTypeFilter = "";
        }
        close();
        render();
      } catch (err) {
        status.textContent = err.data?.error === "setting_conflict"
          ? "The pipeline changed in another tab or device. Copy your edits, then reload Tuned In and try again."
          : "Couldn’t save. Check your connection and try again.";
        controls.forEach(control => { control.disabled = false; });
      }
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      void submit(false);
    });
    const actions = el("div", { class: "op-actions" });
    if (row) actions.append(el("button", { type: "button", class: "tool-btn", onClick: () => {
      if (confirm(`Delete "${row.title}" from the pipeline?`)) void submit(true);
    } }, "Delete"));
    actions.append(save);
    form.append(status, actions);
    body.append(form);
    fields.title.focus();
  });
}
