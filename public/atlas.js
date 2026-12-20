const EXCEL_COLUMN_MAP = {
  Name: "name",
  City: "city",
  Country: "country",
  "From Date": "start",
  "Until Date": "end",
  Nights: "nights",
  Bedroom: "beds",
  Bedrooms: "beds",
  Bathrooms: "baths",
  "Max People": "sleeps",
  "Sqr Meters": "size",
  Stars: "platformRating",
  Points: "gp",
  GP: "gp",
  Reciprocal: "reciprocal",
  Link: "link",
  "Cleaning Fee": "cleaningFee",
  Comment: "source",
  Status: "status",
  Direction: "direction",
  Type: "type",
  Guests: "guests",
};

function blankToNull(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isNaN(value)) return null;
  if (typeof value === "string" && !value.trim()) return null;
  return value;
}

export function parseDate(value) {
  const raw = blankToNull(value);
  if (raw === null) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === "number") {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const parsed = new Date(excelEpoch.getTime() + raw * 86400000);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const month = us[1].padStart(2, "0");
    const day = us[2].padStart(2, "0");
    return `${us[3]}-${month}-${day}`;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function nightsBetween(start, end, stored) {
  const saved = blankToNull(stored);
  if (saved !== null && saved !== undefined && saved !== "") {
    const number = Number(saved);
    if (!Number.isNaN(number)) return number;
  }
  if (!start || !end) return null;
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Number.isNaN(ms) ? null : Math.round(ms / 86400000);
}

function reciprocalFlag(type, reciprocal) {
  const raw = blankToNull(reciprocal);
  if (raw !== null) {
    const text = String(raw).trim().toLowerCase();
    if (["y", "yes", "true", "reciprocal"].includes(text)) return "Y";
    if (["n", "no", "false", "guestpoints", "guest points"].includes(text)) return "N";
  }
  if (type === "Reciprocal") return "Y";
  if (type === "GuestPoints") return "N";
  return "";
}

function pointsValue(request) {
  for (const key of ["gp", "homeGp", "Points"]) {
    const value = blankToNull(request[key]);
    if (value !== null) return value;
  }
  return null;
}

export function loadBackupJson(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.requests)) {
    throw new Error("This file is not an Exchange Atlas backup.");
  }
  return payload;
}

export function excelRowsToBackup(rows) {
  if (!rows.length) {
    throw new Error("The Excel sheet is empty.");
  }
  const requests = rows.map((row, index) => {
    const item = { id: `excel-${index + 1}` };
    for (const [column, field] of Object.entries(EXCEL_COLUMN_MAP)) {
      if (Object.prototype.hasOwnProperty.call(row, column)) {
        item[field] = row[column];
      }
    }
    if (!item.name) {
      throw new Error("Excel file is missing a Name column.");
    }
    if (!item.type && item.reciprocal != null) {
      item.type = reciprocalFlag(null, item.reciprocal) === "Y" ? "Reciprocal" : "GuestPoints";
    }
    return item;
  });
  return {
    app: "excel-upload",
    format: 1,
    savedAt: null,
    meta: { count: requests.length },
    requests,
    customLinks: [],
    myRatings: {},
    requestOverrides: {},
    uiPrefs: {},
  };
}

export function normalizeBackup(payload) {
  const overrides = payload.requestOverrides || {};
  const ratings = payload.myRatings || {};
  const requests = (payload.requests || []).map((raw) => {
    const request = { ...raw };
    const id = String(request.id || "");
    const override = overrides[id] || {};
    if (override.type) {
      request.type = override.type;
      request.typeOverridden = true;
    }
    const start = parseDate(request.start);
    const end = parseDate(request.end);
    const type = String(blankToNull(request.type) || "unknown");
    const link = blankToNull(request.link) || "";
    const photo = blankToNull(request.photo) || blankToNull(request.homeImage) || "";
    const sleeps = blankToNull(request.sleeps);
    const guests = blankToNull(request.guests);
    return {
      id,
      name: String(blankToNull(request.name) || "Unknown"),
      city: String(blankToNull(request.city) || "Unknown city"),
      region: blankToNull(request.region) || "",
      country: String(blankToNull(request.country) || "Unknown"),
      start,
      end,
      hasDates: Boolean(start && end),
      nights: nightsBetween(start, end, request.nights),
      status: String(blankToNull(request.status) || "unknown"),
      direction: String(blankToNull(request.direction) || ""),
      type,
      typeInferred: Boolean(request.typeInferred),
      typeOverridden: Boolean(request.typeOverridden),
      reciprocal: reciprocalFlag(type, request.reciprocal),
      points: pointsValue(request),
      guests,
      bedroom: blankToNull(request.beds),
      bathrooms: blankToNull(request.baths),
      maxPeople: sleeps !== null ? sleeps : guests,
      sqrMeters: blankToNull(request.size),
      stars: blankToNull(request.platformRating),
      reviewCount: blankToNull(request.reviewCount),
      myRating: link ? ratings[link] ?? null : null,
      startedBy: blankToNull(request.startedBy) || "",
      firstMessage: parseDate(request.firstMessageDate),
      lastMessage: parseDate(request.lastMessageDate),
      message: String(blankToNull(request.source) || blankToNull(request.Comment) || ""),
      importNote: String(blankToNull(request.message) || ""),
      summary: Array.isArray(request.summary) ? request.summary.join(" ") : "",
      review: String(blankToNull(request.review) || ""),
      property: String(blankToNull(request.property) || ""),
      link,
      conversationLink: blankToNull(request.conversationLink) || "",
      hostProfile: blankToNull(request.hostProfileLink) || "",
      photo,
      cleaningFee: blankToNull(request.cleaningFee) || blankToNull(request.cleaningFeeStatus) || "",
      comment: String(blankToNull(request.source) || ""),
      nameCity: `${String(blankToNull(request.name) || "Unknown")} - ${String(blankToNull(request.city) || "Unknown city")}`,
    };
  });

  requests.sort((a, b) => {
    if (a.hasDates !== b.hasDates) return a.hasDates ? -1 : 1;
    if (a.start && b.start && a.start !== b.start) return a.start.localeCompare(b.start);
    return a.name.localeCompare(b.name);
  });

  return {
    requests,
    extras: {
      savedAt: payload.savedAt || payload.meta?.savedAt || null,
      meta: payload.meta || {},
      customLinks: payload.customLinks || [],
      myRatings: ratings,
      requestOverrides: overrides,
    },
  };
}

export function stayOverlapsRange(start, end, rangeStart, rangeEnd) {
  if (!start || !end || !rangeStart || !rangeEnd) return false;
  return start <= rangeEnd && end >= rangeStart;
}

export function applyFilters(requests, filters) {
  const {
    rangeStart,
    rangeEnd,
    countries,
    statuses,
    directions,
    types,
    includeUndated = true,
    search = "",
  } = filters;
  const query = search.trim().toLowerCase();

  return requests.filter((row) => {
    if (countries && !countries.includes(row.country)) return false;
    if (statuses && !statuses.includes(row.status)) return false;
    if (directions && row.direction && !directions.includes(row.direction)) return false;
    if (types && !types.includes(row.type)) return false;
    if (query) {
      const haystack = `${row.name} ${row.city} ${row.country} ${row.property}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (!row.hasDates) return includeUndated;
    if (rangeStart && rangeEnd) {
      return stayOverlapsRange(row.start, row.end, rangeStart, rangeEnd);
    }
    return true;
  });
}

export function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
}

export function dateBounds(requests) {
  const dated = requests.filter((row) => row.hasDates);
  if (!dated.length) return { min: null, max: null };
  return {
    min: dated.reduce((min, row) => (row.start < min ? row.start : min), dated[0].start),
    max: dated.reduce((max, row) => (row.end > max ? row.end : max), dated[0].end),
  };
}

export const TABLE_EXPORT_COLUMNS = [
  ["Name", "name", "text"],
  ["City", "city", "text"],
  ["Country", "country", "text"],
  ["From Date", "start", "date"],
  ["Until Date", "end", "date"],
  ["Nights", "nights", "number"],
  ["Bedroom", "bedroom", "number"],
  ["Bathrooms", "bathrooms", "number"],
  ["Max People", "maxPeople", "number"],
  ["Sqr Meters", "sqrMeters", "number"],
  ["Stars", "stars", "number"],
  ["Points", "points", "number"],
  ["Reciprocal", "reciprocal", "text"],
  ["Link", "link", "link"],
  ["Status", "status", "text"],
  ["Direction", "direction", "text"],
  ["Type", "type", "text"],
  ["Type Inferred", "typeInferred", "text"],
  ["Guests", "guests", "number"],
  ["Started By", "startedBy", "text"],
  ["Last Message", "lastMessage", "date"],
  ["Conversation", "conversationLink", "link"],
  ["Photo", "photo", "link"],
  ["Message", "message", "text"],
  ["Cleaning Fee", "cleaningFee", "text"],
];

export function excelCellValue(row, key, kind) {
  const value = row[key];
  if (kind === "date") return value || "";
  if (kind === "number") {
    if (value === null || value === undefined || value === "") return "";
    const number = Number(value);
    return Number.isNaN(number) ? "" : number;
  }
  if (key === "typeInferred") return value ? "Yes" : "No";
  return value === null || value === undefined ? "" : value;
}

export function toCsv(requests) {
  const columns = [
    ["Name", "name"],
    ["City", "city"],
    ["Country", "country"],
    ["From Date", "start"],
    ["Until Date", "end"],
    ["Nights", "nights"],
    ["Bedroom", "bedroom"],
    ["Bathrooms", "bathrooms"],
    ["Max People", "maxPeople"],
    ["Sqr Meters", "sqrMeters"],
    ["Stars", "stars"],
    ["Points", "points"],
    ["Reciprocal", "reciprocal"],
    ["Link", "link"],
    ["Status", "status"],
    ["Direction", "direction"],
    ["Type", "type"],
    ["Type Inferred", "typeInferred"],
    ["Guests", "guests"],
    ["Started By", "startedBy"],
    ["Last Message", "lastMessage"],
    ["Conversation Link", "conversationLink"],
    ["Message", "message"],
    ["Cleaning Fee", "cleaningFee"],
  ];
  const escape = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [columns.map(([label]) => label).join(",")];
  for (const row of requests) {
    lines.push(columns.map(([, key]) => escape(row[key])).join(","));
  }
  return lines.join("\n");
}
