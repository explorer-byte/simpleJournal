"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeTag, parseTags, createEntry, sanitizeEntry,
  currentStreak, filterEntries, groupByDay,
} = require("../app.js");

test("normalizeTag strips #, lowercases and hyphenates", () => {
  assert.equal(normalizeTag("  #Deep Work! "), "deep-work");
  assert.equal(normalizeTag(""), "");
});

test("parseTags dedupes, cleans and caps at 8", () => {
  assert.deepEqual(parseTags("#work, mood #WORK fitness"), ["work", "mood", "fitness"]);
  assert.equal(parseTags("a b c d e f g h i j").length, 8);
});

test("createEntry builds a structured entry", () => {
  const entry = createEntry(
    { text: "  Shipped the thing. ", mood: "good", rating: 4, tags: ["#work"] },
    new Date("2026-12-20T09:00:00"),
  );
  assert.equal(entry.text, "Shipped the thing.");
  assert.equal(entry.mood, "good");
  assert.equal(entry.rating, 4);
  assert.deepEqual(entry.tags, ["work"]);
  assert.ok(entry.id);
});

test("createEntry rejects empty text, bad mood and bad rating", () => {
  assert.throws(() => createEntry({ text: " ", mood: "okay", rating: 3 }));
  assert.throws(() => createEntry({ text: "x", mood: "ecstatic", rating: 3 }));
  assert.throws(() => createEntry({ text: "x", mood: "okay", rating: 6 }));
  assert.throws(() => createEntry({ text: "x", mood: "okay", rating: 2.5 }));
});

test("sanitizeEntry repairs imported data and rejects junk", () => {
  const entry = sanitizeEntry({ text: "Hi", mood: "???", rating: 99, tags: "#a #a", createdAt: "2026-12-19T10:00:00Z" });
  assert.equal(entry.mood, "okay");
  assert.equal(entry.rating, 3);
  assert.deepEqual(entry.tags, ["a"]);
  assert.equal(sanitizeEntry(null), null);
  assert.equal(sanitizeEntry({ text: "", createdAt: "2026-12-19" }), null);
  assert.equal(sanitizeEntry({ text: "Hi", createdAt: "not-a-date" }), null);
});

function entryOn(iso, extra = {}) {
  return { id: iso, text: "x", mood: "okay", rating: 3, tags: [], createdAt: iso, ...extra };
}

test("currentStreak counts consecutive days ending today or yesterday", () => {
  const now = new Date("2026-12-20T10:00:00");
  const entries = [
    entryOn("2026-12-20T08:00:00"),
    entryOn("2026-12-19T08:00:00"),
    entryOn("2026-12-18T08:00:00"),
    entryOn("2026-12-15T08:00:00"),
  ];
  assert.equal(currentStreak(entries, now), 3);
  // Not written yet today: streak still alive from yesterday.
  assert.equal(currentStreak(entries.slice(1), now), 2);
  assert.equal(currentStreak([], now), 0);
  assert.equal(currentStreak([entryOn("2026-12-10T08:00:00")], now), 0);
});

test("filterEntries matches text, tags and tag filter", () => {
  const entries = [
    entryOn("2026-12-20T08:00:00", { text: "Long run by the river", tags: ["fitness"] }),
    entryOn("2026-12-19T08:00:00", { text: "Big meeting", tags: ["work"] }),
  ];
  assert.equal(filterEntries(entries, "run", null).length, 1);
  assert.equal(filterEntries(entries, "#fit", null).length, 1);
  assert.equal(filterEntries(entries, "", "work").length, 1);
  assert.equal(filterEntries(entries, "run", "work").length, 0);
  assert.equal(filterEntries(entries, "", null).length, 2);
});

test("groupByDay groups entries under their calendar day", () => {
  const groups = groupByDay([
    entryOn("2026-12-20T20:00:00"),
    entryOn("2026-12-20T08:00:00"),
    entryOn("2026-12-19T08:00:00"),
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].entries.length, 2);
  assert.equal(groups[1].entries.length, 1);
});
