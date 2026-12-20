import {
  applyFilters,
  dateBounds,
  excelRowsToBackup,
  loadBackupJson,
  normalizeBackup,
  TABLE_EXPORT_COLUMNS,
  excelCellValue,
  toCsv,
  uniqueSorted,
} from "./atlas.js";

const state = {
  requests: [],
  extras: {},
  countries: [],
  statuses: [],
  directions: [],
  types: [],
  selectedCountries: [],
  selectedStatuses: [],
  selectedDirections: [],
  selectedTypes: [],
  sourceLabel: "",
  filteredRows: [],
  hoveredRequestId: "",
  lastHoveredRequestId: "",
  selectedRequestId: "",
  menuRequestId: "",
  menuLockUntil: 0,
};

const els = {
  banner: document.getElementById("banner"),
  metrics: document.getElementById("metrics"),
  rangeStart: document.getElementById("rangeStart"),
  rangeEnd: document.getElementById("rangeEnd"),
  includeUndated: document.getElementById("includeUndated"),
  countryChips: document.getElementById("countryChips"),
  countrySearch: document.getElementById("countrySearch"),
  countryMenu: document.getElementById("countryMenu"),
  statusChips: document.getElementById("statusChips"),
  directionChips: document.getElementById("directionChips"),
  typeChips: document.getElementById("typeChips"),
  searchBox: document.getElementById("searchBox"),
  timeline: document.getElementById("timeline"),
  dataTable: document.getElementById("dataTable"),
  undatedBox: document.getElementById("undatedBox"),
  undatedTable: document.getElementById("undatedTable"),
  downloadCsv: document.getElementById("downloadCsv"),
  downloadExcel: document.getElementById("downloadExcel"),
  updateData: document.getElementById("updateData"),
  updateStatus: document.getElementById("updateStatus"),
  fileInput: document.getElementById("fileInput"),
  filterNote: document.getElementById("filterNote"),
  detailsSection: document.getElementById("detailsSection"),
  detailSelect: document.getElementById("detailSelect"),
  details: document.getElementById("details"),
  savedExtras: document.getElementById("savedExtras"),
  customLinks: document.getElementById("customLinks"),
  ratingsNote: document.getElementById("ratingsNote"),
  sidebar: document.getElementById("sidebar"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  timelineMenu: document.getElementById("timelineMenu"),
};

function showBanner(text, kind = "ok") {
  els.banner.hidden = false;
  els.banner.className = `banner${kind === "ok" ? "" : ` ${kind}`}`;
  els.banner.textContent = text;
}

function formatValue(value) {
  return value === null || value === undefined || value === "" ? "" : String(value);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function preview(value, limit = 80) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

function selectedFromChips(values, selected) {
  return selected.length ? selected : values;
}

function renderChipBox(container, values, selected, onChange) {
  container.innerHTML = "";
  for (const value of selected) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = `${value} ×`;
    chip.addEventListener("click", () => {
      onChange(selected.filter((item) => item !== value));
    });
    container.appendChild(chip);
  }
}

function renderCountryMenu() {
  const query = els.countrySearch.value.trim().toLowerCase();
  const remaining = state.countries.filter(
    (country) => !state.selectedCountries.includes(country) && country.toLowerCase().includes(query),
  );
  els.countryMenu.innerHTML = "";
  els.countryMenu.hidden = remaining.length === 0;
  for (const country of remaining) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = country;
    button.addEventListener("click", () => {
      state.selectedCountries = [...state.selectedCountries, country].sort();
      els.countrySearch.value = "";
      renderFilters();
      render();
    });
    els.countryMenu.appendChild(button);
  }
}

function renderFilters() {
  renderChipBox(els.countryChips, state.countries, state.selectedCountries, (next) => {
    state.selectedCountries = next;
    renderFilters();
    render();
  });
  renderChipBox(els.statusChips, state.statuses, state.selectedStatuses, (next) => {
    state.selectedStatuses = next;
    renderFilters();
    render();
  });
  renderChipBox(els.directionChips, state.directions, state.selectedDirections, (next) => {
    state.selectedDirections = next;
    renderFilters();
    render();
  });
  renderChipBox(els.typeChips, state.types, state.selectedTypes, (next) => {
    state.selectedTypes = next;
    renderFilters();
    render();
  });
  renderCountryMenu();
}

function currentFilters() {
  return {
    rangeStart: els.rangeStart.value,
    rangeEnd: els.rangeEnd.value,
    countries: selectedFromChips(state.countries, state.selectedCountries),
    statuses: selectedFromChips(state.statuses, state.selectedStatuses),
    directions: state.directions.length
      ? selectedFromChips(state.directions, state.selectedDirections)
      : null,
    types: selectedFromChips(state.types, state.selectedTypes),
    includeUndated: els.includeUndated.checked,
    search: els.searchBox.value,
  };
}

function monthLabel(iso) {
  if (!iso) return "—";
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });
}

const IDENTITY_COLUMN_COUNT = 5;

function renderTable(table, rows, columns) {
  const thead = `<thead><tr>${columns
    .map((col, index) => `<th class="${index < IDENTITY_COLUMN_COUNT && table.id === "dataTable" ? "sticky" : ""}">${col.label}</th>`)
    .join("")}</tr></thead>`;
  const body = rows
    .map((row) => {
      const cells = columns
        .map((col, index) => {
          const value = col.value(row);
          const classes = [col.className || "", index < IDENTITY_COLUMN_COUNT && table.id === "dataTable" ? "sticky" : ""]
            .filter(Boolean)
            .join(" ");
          return `<td class="${classes}">${value}</td>`;
        })
        .join("");
      const selected = row.id && row.id === state.selectedRequestId ? " selected" : "";
      return `<tr class="${selected.trim()}" data-request-id="${escapeHtml(row.id)}">${cells}</tr>`;
    })
    .join("");
  table.innerHTML = `${thead}<tbody>${body}</tbody>`;
  if (table.id === "dataTable") pinIdentityColumns(table);
}

function pinIdentityColumns(table) {
  const headers = [...table.querySelectorAll("thead th")].slice(0, IDENTITY_COLUMN_COUNT);
  let left = 0;
  headers.forEach((header, index) => {
    header.style.left = `${left}px`;
    table.querySelectorAll("tbody tr").forEach((row) => {
      const cell = row.children[index];
      if (cell) cell.style.left = `${left}px`;
    });
    left += header.offsetWidth;
  });
  table.dataset.stickyWidth = String(left);
}

function requestById(id) {
  return state.filteredRows.find((row) => row.id === id) || state.requests.find((row) => row.id === id) || null;
}

function requestIdFromPlotPoint(point) {
  if (!point) return "";
  if (Array.isArray(point.customdata) && point.customdata[0]) return String(point.customdata[0]);
  if (point.data?.ids && point.pointIndex != null) return String(point.data.ids[point.pointIndex] || "");
  return "";
}

function hideTimelineMenu() {
  els.timelineMenu.hidden = true;
  state.menuRequestId = "";
}

function showTimelineMenu(request, clientX, clientY) {
  if (!request) return;
  state.menuRequestId = request.id;
  state.menuLockUntil = Date.now() + 500;
  const conversationButton = els.timelineMenu.querySelector('[data-action="open-conversation"]');
  conversationButton.disabled = !request.conversationLink;
  els.timelineMenu.hidden = false;
  const menuWidth = els.timelineMenu.offsetWidth || 190;
  const menuHeight = els.timelineMenu.offsetHeight || 80;
  const left = Math.min(clientX, window.innerWidth - menuWidth - 8);
  const top = Math.min(clientY, window.innerHeight - menuHeight - 8);
  els.timelineMenu.style.left = `${Math.max(8, left)}px`;
  els.timelineMenu.style.top = `${Math.max(8, top)}px`;
}

function jumpToTableRow(requestId) {
  const request = requestById(requestId);
  if (!request) return;
  state.selectedRequestId = request.id;
  hideTimelineMenu();

  const tableRow = els.dataTable.querySelector(`tr[data-request-id="${CSS.escape(request.id)}"]`);
  els.dataTable.querySelectorAll("tr.selected").forEach((row) => row.classList.remove("selected"));
  if (tableRow) {
    tableRow.classList.add("selected");
    const wrap = tableRow.closest(".table-wrap");
    const conversationCell = tableRow.querySelector("td.conversation");
    wrap?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (wrap) {
      wrap.scrollTop = Math.max(0, tableRow.offsetTop - wrap.clientHeight / 2);
      if (conversationCell) {
        const stickyWidth = Number(els.dataTable.dataset.stickyWidth || 0);
        wrap.scrollLeft = Math.max(0, conversationCell.offsetLeft - stickyWidth - 12);
      }
    }
  }

  const detailIndex = state.filteredRows.findIndex((row) => row.id === request.id);
  if (detailIndex >= 0) {
    els.detailSelect.value = String(detailIndex);
    renderDetails(state.filteredRows);
  }
}

function openConversation(requestId) {
  const request = requestById(requestId);
  hideTimelineMenu();
  if (request?.conversationLink) {
    window.open(request.conversationLink, "_blank", "noopener,noreferrer");
  }
}

function bindTimelineInteractions() {
  if (!els.timeline || els.timeline.dataset.bound === "1" || typeof els.timeline.on !== "function") {
    return;
  }
  els.timeline.dataset.bound = "1";
  els.timeline.on("plotly_hover", (event) => {
    const requestId = requestIdFromPlotPoint(event.points?.[0]);
    state.hoveredRequestId = requestId;
    if (requestId) state.lastHoveredRequestId = requestId;
  });
  els.timeline.on("plotly_unhover", () => {
    state.hoveredRequestId = "";
  });
  els.timeline.on("plotly_click", (event) => {
    if (event.event && event.event.button !== 0) return;
    const requestId = requestIdFromPlotPoint(event.points?.[0]);
    if (requestId) jumpToTableRow(requestId);
  });
}

function timelineBarFromEvent(event) {
  const stack = document.elementsFromPoint(event.clientX, event.clientY);
  return stack.find((element) => element.closest?.("g.point")) || null;
}

function linkCell(url, label) {
  if (!url) return "";
  return `<a href="${url}" target="_blank" rel="noreferrer">${label}</a>`;
}

function renderTimeline(rows) {
  const dated = rows.filter((row) => row.hasDates);
  if (!window.Plotly) {
    els.timeline.textContent = "Timeline library is still loading.";
    return;
  }
  if (!dated.length) {
    window.Plotly.purge(els.timeline);
    els.timeline.textContent = "No dated requests match the selected filters.";
    return;
  }
  const countries = uniqueSorted(dated.map((row) => row.country));
  const traces = countries.map((country) => {
    const group = dated.filter((row) => row.country === country);
    return {
      type: "bar",
      orientation: "h",
      name: country,
      y: group.map((row) => row.nameCity),
      x: group.map((row) => Date.parse(`${row.end}T00:00:00Z`) - Date.parse(`${row.start}T00:00:00Z`)),
      base: group.map((row) => row.start),
      ids: group.map((row) => row.id),
      customdata: group.map((row) => [row.id, row.start, row.end, row.status, row.direction, row.type, row.nights]),
      hovertemplate:
        "%{y}<br>%{customdata[1]} → %{customdata[2]}<br>%{customdata[3]} · %{customdata[4]} · %{customdata[5]}<br>Nights: %{customdata[6]}<extra>" +
        country +
        "</extra>",
    };
  });
  const height = Math.max(420, 90 + dated.length * 22);
  window.Plotly.react(
    els.timeline,
    traces,
    {
      title: "Home Exchange Requests Timeline",
      barmode: "overlay",
      height,
      margin: { l: 180, r: 20, t: 50, b: 50 },
      xaxis: { title: "Date", type: "date" },
      yaxis: { title: "Exchange", autorange: "reversed", automargin: true },
      legend: { title: { text: "Country" }, orientation: "v", x: 1.02, y: 1 },
      showlegend: true,
      clickmode: "event",
    },
    { responsive: true, displaylogo: false },
  ).then(() => bindTimelineInteractions());
}

function renderDetails(rows) {
  if (!rows.length) {
    els.detailsSection.hidden = true;
    return;
  }
  els.detailsSection.hidden = false;
  const previous = els.detailSelect.value;
  els.detailSelect.innerHTML = rows
    .map(
      (row, index) =>
        `<option value="${index}">${row.name} · ${row.city} · ${row.status} · ${row.start || "no dates"}</option>`,
    )
    .join("");
  if (previous && Number(previous) < rows.length) els.detailSelect.value = previous;
  const row = rows[Number(els.detailSelect.value) || 0];
  els.details.innerHTML = `
    <div>
      ${row.photo ? `<img src="${row.photo}" alt="Home photo" />` : "<p class='help'>No photo saved for this request.</p>"}
      <p>${linkCell(row.link, "Open home listing")}</p>
      <p>${linkCell(row.conversationLink, "Open conversation")}</p>
      <p>${linkCell(row.hostProfile, "Open host profile")}</p>
    </div>
    <div>
      <p><strong>${row.name}</strong> · ${row.city}, ${row.country}</p>
      <p>${row.status || "—"} · ${row.direction || "—"} · ${row.type} · Reciprocal: ${row.reciprocal || "—"} · type inferred: ${row.typeInferred ? "yes" : "no"}${row.typeOverridden ? " · type overridden in the backup" : ""}</p>
      <p>Stay: ${row.start || "—"} → ${row.end || "—"} · Nights: ${formatValue(row.nights) || "—"} · Guests: ${formatValue(row.guests) || "—"} · Points: ${formatValue(row.points) || "—"}</p>
      <p>Started by: ${row.startedBy || "—"} · Last message: ${row.lastMessage || "—"} · My rating: ${formatValue(row.myRating) || "—"}</p>
      <p>Bedroom: ${formatValue(row.bedroom) || "—"} · Bathrooms: ${formatValue(row.bathrooms) || "—"} · Max People: ${formatValue(row.maxPeople) || "—"} · Sqr Meters: ${formatValue(row.sqrMeters) || "—"} · Stars: ${formatValue(row.stars) || "—"}</p>
      ${row.property ? `<p>Home: ${row.property}</p>` : ""}
      ${row.summary ? `<p class="help">${row.summary}</p>` : ""}
      ${row.message ? `<p><strong>Message</strong></p><p>${escapeHtml(row.message)}</p>` : ""}
      ${row.review ? `<p><strong>Saved note</strong></p><p>${escapeHtml(row.review)}</p>` : ""}
    </div>
  `;
}

function render() {
  const rows = applyFilters(state.requests, currentFilters());
  state.filteredRows = rows;
  if (state.selectedRequestId && !rows.some((row) => row.id === state.selectedRequestId)) {
    state.selectedRequestId = "";
  }
  const dated = rows.filter((row) => row.hasDates);
  const undated = rows.filter((row) => !row.hasDates);
  els.metrics.hidden = false;
  document.getElementById("metricTotal").textContent = String(rows.length);
  document.getElementById("metricCountries").textContent = String(uniqueSorted(rows.map((row) => row.country)).length);
  document.getElementById("metricRange").textContent = dated.length
    ? `${monthLabel(dated.reduce((min, row) => (row.start < min ? row.start : min), dated[0].start))} - ${monthLabel(dated.reduce((max, row) => (row.end > max ? row.end : max), dated[0].end))}`
    : "No dates";
  els.filterNote.textContent = `${rows.length} of ${state.requests.length} requests match the current filters${undated.length ? ` · ${undated.length} without dates` : ""}. Date filter uses overlap.`;

  renderTimeline(rows);

  els.undatedBox.hidden = undated.length === 0;
  renderTable(els.undatedTable, undated, [
    { label: "Name", value: (row) => row.name },
    { label: "City", value: (row) => row.city },
    { label: "Country", value: (row) => row.country },
    { label: "Status", value: (row) => row.status },
    { label: "Direction", value: (row) => row.direction },
    { label: "Type", value: (row) => row.type },
    { label: "Guests", value: (row) => formatValue(row.guests) },
    { label: "Last Message", value: (row) => row.lastMessage || "" },
    { label: "Conversation", value: (row) => linkCell(row.conversationLink, "Open") },
  ]);

  renderTable(els.dataTable, rows, [
    { label: "Name", value: (row) => row.name },
    { label: "City", value: (row) => row.city },
    { label: "Country", value: (row) => row.country },
    { label: "From Date", value: (row) => row.start || "" },
    { label: "Until Date", value: (row) => row.end || "" },
    { label: "Nights", value: (row) => formatValue(row.nights) },
    { label: "Bedroom", value: (row) => formatValue(row.bedroom) },
    { label: "Bathrooms", value: (row) => formatValue(row.bathrooms) },
    { label: "Max People", value: (row) => formatValue(row.maxPeople) },
    { label: "Sqr Meters", value: (row) => formatValue(row.sqrMeters) },
    { label: "Stars", value: (row) => formatValue(row.stars) },
    { label: "Points", value: (row) => formatValue(row.points) },
    { label: "Reciprocal", value: (row) => row.reciprocal },
    { label: "Link", value: (row) => linkCell(row.link, "Link") },
    { label: "Status", value: (row) => row.status },
    { label: "Direction", value: (row) => row.direction },
    { label: "Type", value: (row) => row.type },
    { label: "Type Inferred", value: (row) => (row.typeInferred ? "Yes" : "No") },
    { label: "Guests", value: (row) => formatValue(row.guests) },
    { label: "Started By", value: (row) => row.startedBy },
    { label: "Last Message", value: (row) => row.lastMessage || "" },
    { label: "Conversation", value: (row) => linkCell(row.conversationLink, "Open"), className: "conversation" },
    { label: "Photo", value: (row) => (row.photo ? linkCell(row.photo, "Photo") : "") },
    { label: "Message", value: (row) => escapeHtml(preview(row.message)), className: "message" },
    { label: "Cleaning Fee", value: (row) => row.cleaningFee },
  ]);

  renderDetails(rows);
  els.downloadCsv.onclick = () => {
    const blob = new Blob([toCsv(rows)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "homeexchange_filtered.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  els.downloadExcel.onclick = () => downloadExcel(rows);
}

function downloadExcel(rows) {
  if (!window.XLSX) {
    showBanner("Excel library is still loading. Try again in a moment.", "warn");
    return;
  }
  const sheet = {};
  TABLE_EXPORT_COLUMNS.forEach(([label], columnIndex) => {
    const cell = XLSX.utils.encode_cell({ r: 0, c: columnIndex });
    sheet[cell] = { t: "s", v: label };
  });
  rows.forEach((row, rowIndex) => {
    TABLE_EXPORT_COLUMNS.forEach(([, key, kind], columnIndex) => {
      const cell = XLSX.utils.encode_cell({ r: rowIndex + 1, c: columnIndex });
      const value = excelCellValue(row, key, kind);
      if (kind === "date" && value) {
        sheet[cell] = { t: "d", v: new Date(`${value}T00:00:00Z`), z: "yyyy-mm-dd" };
      } else if (kind === "number" && value !== "") {
        sheet[cell] = { t: "n", v: value };
      } else if (kind === "link" && value) {
        sheet[cell] = { t: "s", v: String(value), l: { Target: String(value), Tooltip: String(value) } };
      } else {
        sheet[cell] = { t: "s", v: value === "" ? "" : String(value) };
      }
    });
  });
  sheet["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: rows.length, c: TABLE_EXPORT_COLUMNS.length - 1 },
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Requests");
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `homeexchange_requests_${stamp}.xlsx`, { cellDates: true });
}

async function updateData() {
  els.updateStatus.textContent = "Updating…";
  try {
    const refresh = await fetch("/api/refresh", { method: "POST", cache: "no-store" });
    const result = await refresh.json().catch(() => ({}));
    if (!refresh.ok) {
      const message = result.error || "Could not update the data.";
      els.updateStatus.textContent = message;
      showBanner(message, refresh.status === 404 ? "warn" : "error");
      if (refresh.status === 404 && /hosted backup/i.test(message)) {
        await loadDefaultData();
      }
      return;
    }

    const dataResponse = await fetch("/api/data", { cache: "no-store" });
    if (dataResponse.ok) {
      const payload = await dataResponse.json();
      applyLoadedBackup(payload, "exchange-atlas-live-backup.json", false);
    } else {
      await loadDefaultData();
    }
    const changedText = result.changed ? "The data changed." : "The data was already up to date.";
    const message = `Loaded ${result.count} requests. ${changedText}`;
    els.updateStatus.textContent = message;
    showBanner(`✅ ${message}`);
  } catch (error) {
    try {
      await loadDefaultData();
      const message = `Reloaded the current data. ${state.requests.length} requests are loaded.`;
      els.updateStatus.textContent = message;
      showBanner(message, "warn");
    } catch (reloadError) {
      els.updateStatus.textContent = error.message;
      showBanner(`❌ ${error.message}`, "error");
    }
  }
}

function applyLoadedBackup(payload, sourceLabel, isSample) {
  const normalized = normalizeBackup(loadBackupJson(payload));
  state.requests = normalized.requests;
  state.extras = normalized.extras;
  state.sourceLabel = sourceLabel;
  state.countries = uniqueSorted(state.requests.map((row) => row.country));
  state.statuses = uniqueSorted(state.requests.map((row) => row.status));
  state.directions = uniqueSorted(state.requests.map((row) => row.direction));
  state.types = uniqueSorted(state.requests.map((row) => row.type));
  state.selectedCountries = [...state.countries];
  state.selectedStatuses = [...state.statuses];
  state.selectedDirections = [...state.directions];
  state.selectedTypes = [...state.types];

  const bounds = dateBounds(state.requests);
  els.rangeStart.value = bounds.min || "";
  els.rangeEnd.value = bounds.max || "";
  els.rangeStart.min = bounds.min || "";
  els.rangeEnd.max = bounds.max || "";

  const undated = state.requests.filter((row) => !row.hasDates).length;
  if (isSample) {
    showBanner(
      `Showing the tiny sample dataset (${state.requests.length} requests). Place the real backup at data/exchange-atlas-live-backup.json to load every request.`,
      "warn",
    );
  } else {
    showBanner(
      `✅ File loaded successfully! ${state.requests.length} requests from ${sourceLabel}${undated ? ` · ${undated} without dates` : ""}.`,
    );
  }

  const links = state.extras.customLinks || [];
  const ratingCount = Object.keys(state.extras.myRatings || {}).length;
  const overrideCount = Object.keys(state.extras.requestOverrides || {}).length;
  els.savedExtras.hidden = !(links.length || ratingCount || overrideCount);
  els.customLinks.innerHTML = links
    .map((link) => `<p><a href="${link.url}" target="_blank" rel="noreferrer">${link.name}</a></p>`)
    .join("");
  els.ratingsNote.textContent = [
    ratingCount ? `${ratingCount} saved home rating(s)` : "",
    overrideCount ? `${overrideCount} request override(s) applied` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  renderFilters();
  render();
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

async function loadDefaultData() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("sample") === "1") {
    const payload = await fetchJson("./sample-exchange-atlas.json");
    applyLoadedBackup(payload, "sample-exchange-atlas.json", true);
    return;
  }
  const candidates = [
    ["/api/data", "exchange-atlas-live-backup.json", false],
    ["/local-data/exchange-atlas-live-backup.json", "exchange-atlas-live-backup.json", false],
    ["./sample-exchange-atlas.json", "sample-exchange-atlas.json", true],
  ];
  for (const [url, label, isSample] of candidates) {
    try {
      const payload = await fetchJson(url);
      applyLoadedBackup(payload, label, isSample);
      return;
    } catch (error) {
      // Try the next local source.
    }
  }
  showBanner("No local backup found. Upload an Exchange Atlas JSON file or Excel file to begin.", "warn");
}

async function handleFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) {
    const payload = JSON.parse(await file.text());
    applyLoadedBackup(payload, file.name, false);
    return;
  }
  if (!window.XLSX) throw new Error("Excel reader is still loading. Try again in a moment.");
  const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = window.XLSX.utils.sheet_to_json(sheet, { defval: null });
  applyLoadedBackup(excelRowsToBackup(rows), file.name, false);
}

els.fileInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await handleFile(file);
  } catch (error) {
    showBanner(`❌ Error loading file: ${error.message}`, "error");
  }
});

for (const element of [els.rangeStart, els.rangeEnd, els.includeUndated, els.searchBox, els.detailSelect]) {
  element.addEventListener("input", render);
  element.addEventListener("change", render);
}

els.updateData.addEventListener("click", () => {
  updateData();
});
els.countrySearch.addEventListener("input", renderCountryMenu);
els.sidebarToggle.addEventListener("click", () => {
  els.sidebar.classList.toggle("collapsed");
});

els.timeline.addEventListener("contextmenu", (event) => {
  const bar = timelineBarFromEvent(event);
  const request = requestById(state.hoveredRequestId || state.lastHoveredRequestId);
  if (!bar && !state.hoveredRequestId) return;
  if (!request) return;
  event.preventDefault();
  event.stopPropagation();
  showTimelineMenu(request, event.clientX, event.clientY);
});

els.timelineMenu.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || !state.menuRequestId) return;
  if (button.dataset.action === "show-row") jumpToTableRow(state.menuRequestId);
  if (button.dataset.action === "open-conversation") openConversation(state.menuRequestId);
});

document.addEventListener("click", (event) => {
  if (Date.now() < state.menuLockUntil) return;
  if (!els.timelineMenu.hidden && !els.timelineMenu.contains(event.target)) {
    hideTimelineMenu();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") hideTimelineMenu();
});
window.addEventListener("scroll", () => {
  if (Date.now() < state.menuLockUntil) return;
  hideTimelineMenu();
}, true);

if (window.matchMedia("(max-width: 860px)").matches) {
  els.sidebar.classList.add("collapsed");
}

loadDefaultData();
