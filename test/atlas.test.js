import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  applyFilters,
  excelCellValue,
  loadBackupJson,
  normalizeBackup,
  stayOverlapsRange,
  TABLE_EXPORT_COLUMNS,
} from "../public/atlas.js";

const sample = JSON.parse(
  await readFile(new URL("../data/sample-exchange-atlas.json", import.meta.url), "utf8"),
);

test("sample backup keeps undated requests", () => {
  const { requests } = normalizeBackup(loadBackupJson(sample));
  assert.equal(requests.length, 4);
  assert.equal(requests.filter((row) => !row.hasDates).length, 1);
});

test("overlap keeps stays that are not fully inside the range", () => {
  assert.equal(stayOverlapsRange("2026-05-28", "2026-06-04", "2026-06-01", "2026-06-02"), true);
  const { requests } = normalizeBackup(loadBackupJson(sample));
  const filtered = applyFilters(requests, {
    rangeStart: "2026-06-01",
    rangeEnd: "2026-06-03",
    countries: null,
    statuses: null,
    directions: null,
    types: null,
    includeUndated: true,
  });
  const names = filtered.map((row) => row.name);
  assert.equal(names.includes("Alex Sample"), true);
  assert.equal(names.includes("Jordan Example"), true);
  assert.equal(names.includes("Sam Placeholder"), true);
  assert.equal(names.includes("Riley Demo"), false);
});

test("Atlas fields map onto the old table columns", () => {
  const { requests } = normalizeBackup(loadBackupJson(sample));
  const alex = requests.find((row) => row.name === "Alex Sample");
  assert.equal(alex.bedroom, 2);
  assert.equal(alex.bathrooms, 1);
  assert.equal(alex.maxPeople, 4);
  assert.equal(alex.sqrMeters, 72);
  assert.equal(alex.stars, 4.8);
  assert.equal(alex.points, 140);
  assert.equal(alex.reciprocal, "Y");
  assert.equal(alex.link, "https://example.com/homes/sample-lisbon");
  const jordan = requests.find((row) => row.name === "Jordan Example");
  assert.equal(jordan.reciprocal, "N");
  assert.equal(jordan.typeInferred, true);
});

test("sample requests keep conversation links for timeline actions", () => {
  const { requests } = normalizeBackup(loadBackupJson(sample));
  assert.equal(requests.every((row) => row.conversationLink.startsWith("https://example.com/conversations/")), true);
});

test("Excel export uses table columns, dates, numbers, and links", () => {
  const { requests } = normalizeBackup(loadBackupJson(sample));
  const alex = requests.find((row) => row.name === "Alex Sample");
  assert.deepEqual(
    TABLE_EXPORT_COLUMNS.map(([label]) => label),
    [
      "Name",
      "City",
      "Country",
      "From Date",
      "Until Date",
      "Nights",
      "Bedroom",
      "Bathrooms",
      "Max People",
      "Sqr Meters",
      "Stars",
      "Points",
      "Reciprocal",
      "Link",
      "Status",
      "Direction",
      "Type",
      "Type Inferred",
      "Guests",
      "Started By",
      "Last Message",
      "Conversation",
      "Photo",
      "Message",
      "Cleaning Fee",
    ],
  );
  assert.equal(excelCellValue(alex, "start", "date"), "2026-06-01");
  assert.equal(excelCellValue(alex, "nights", "number"), 9);
  assert.equal(excelCellValue(alex, "link", "link"), "https://example.com/homes/sample-lisbon");
  assert.equal(excelCellValue(alex, "conversationLink", "link"), "https://example.com/conversations/sample-1001");
});
