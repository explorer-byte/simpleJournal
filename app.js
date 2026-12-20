"use strict";

/* Micro Journal — a simple, fast, private micro-journal.
   Local-first: entries live in this browser's localStorage only.
   No network calls, no accounts, no analytics. */

const STORAGE_KEY = "micro-journal.entries.v1";
const MOODS = [
  { id: "rough", label: "Rough", face: "😖" },
  { id: "low", label: "Low", face: "🙁" },
  { id: "okay", label: "Okay", face: "😐" },
  { id: "good", label: "Good", face: "🙂" },
  { id: "great", label: "Great", face: "😄" },
];
const QUICK_TAGS = ["work", "mood", "fitness", "family", "health", "gratitude"];
const MAX_TEXT_LENGTH = 500;
const MAX_TAGS = 8;

/* ---------- Pure helpers (also unit-tested under Node) ---------- */

function normalizeTag(raw) {
  return String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "")
    .slice(0, 30);
}

function parseTags(input) {
  const parts = Array.isArray(input) ? input : String(input || "").split(/[\s,]+/);
  const seen = new Set();
  const tags = [];
  for (const part of parts) {
    const tag = normalizeTag(part);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function isValidMood(id) {
  return MOODS.some((m) => m.id === id);
}

function createEntry({ text, mood, rating, tags }, now = new Date()) {
  const cleanText = String(text || "").trim().slice(0, MAX_TEXT_LENGTH);
  if (!cleanText) throw new Error("Write a line first — even a few words count.");
  if (!isValidMood(mood)) throw new Error("Pick a mood.");
  const cleanRating = Number(rating);
  if (!Number.isInteger(cleanRating) || cleanRating < 1 || cleanRating > 5) {
    throw new Error("Pick a day rating from 1 to 5.");
  }
  return {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    text: cleanText,
    mood,
    rating: cleanRating,
    tags: parseTags(tags || []),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const text = String(raw.text || "").trim().slice(0, MAX_TEXT_LENGTH);
  const createdAt = new Date(raw.createdAt);
  if (!text || Number.isNaN(createdAt.getTime())) return null;
  const rating = Number(raw.rating);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `imported-${createdAt.getTime()}`,
    text,
    mood: isValidMood(raw.mood) ? raw.mood : "okay",
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 3,
    tags: parseTags(raw.tags || []),
    createdAt: createdAt.toISOString(),
    updatedAt: raw.updatedAt && !Number.isNaN(new Date(raw.updatedAt).getTime())
      ? new Date(raw.updatedAt).toISOString()
      : createdAt.toISOString(),
  };
}

function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* Consecutive days with at least one entry, ending today or yesterday
   (so the streak doesn't feel broken before you've written today). */
function currentStreak(entries, now = new Date()) {
  const days = new Set(entries.map((e) => dayKey(e.createdAt)));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function filterEntries(entries, query, tagFilter) {
  const q = String(query || "").trim().toLowerCase().replace(/^#/, "");
  return entries.filter((entry) => {
    if (tagFilter && !entry.tags.includes(tagFilter)) return false;
    if (!q) return true;
    return entry.text.toLowerCase().includes(q) || entry.tags.some((t) => t.includes(q));
  });
}

function groupByDay(entries) {
  const groups = [];
  const byKey = new Map();
  for (const entry of entries) {
    const key = dayKey(entry.createdAt);
    if (!byKey.has(key)) {
      const group = { key, date: new Date(entry.createdAt), entries: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).entries.push(entry);
  }
  return groups;
}

/* ---------- Browser app ---------- */

function initApp() {
  const $ = (id) => document.getElementById(id);
  const els = {
    todayLabel: $("todayLabel"), streakPill: $("streakPill"),
    text: $("entryText"), charCount: $("charCount"), formError: $("formError"),
    moodGroup: $("moodGroup"), ratingGroup: $("ratingGroup"),
    quickTags: $("quickTags"), tagInput: $("tagInput"), addTagButton: $("addTagButton"),
    selectedTags: $("selectedTags"), saveButton: $("saveButton"),
    cancelEditButton: $("cancelEditButton"), searchInput: $("searchInput"),
    activeFilter: $("activeFilter"), activeFilterLabel: $("activeFilterLabel"),
    clearFilterButton: $("clearFilterButton"), entryList: $("entryList"),
    emptyState: $("emptyState"), exportButton: $("exportButton"),
    importInput: $("importInput"), clearButton: $("clearButton"),
    footerMessage: $("footerMessage"), toast: $("toast"),
  };

  let entries = loadEntries();
  let selectedMood = "okay";
  let selectedRating = 3;
  let selectedTags = new Set();
  let editingId = null;
  let tagFilter = null;
  let toastTimer = null;

  function loadEntries() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeEntry).filter(Boolean)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch {
      return [];
    }
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600);
  }

  /* ----- Composer controls ----- */

  function renderMoods() {
    els.moodGroup.replaceChildren(...MOODS.map((mood) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(mood.id === selectedMood));
      button.textContent = `${mood.face} ${mood.label}`;
      button.addEventListener("click", () => { selectedMood = mood.id; renderMoods(); });
      return button;
    }));
  }

  function renderRating() {
    els.ratingGroup.replaceChildren(...[1, 2, 3, 4, 5].map((value) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(value === selectedRating));
      button.setAttribute("aria-label", `${value} out of 5`);
      button.textContent = String(value);
      button.addEventListener("click", () => { selectedRating = value; renderRating(); });
      return button;
    }));
  }

  function renderTags() {
    els.quickTags.replaceChildren(...QUICK_TAGS.map((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `chip${selectedTags.has(tag) ? " active" : ""}`;
      button.setAttribute("aria-pressed", String(selectedTags.has(tag)));
      button.textContent = `#${tag}`;
      button.addEventListener("click", () => toggleTag(tag));
      return button;
    }));

    const custom = [...selectedTags].filter((t) => !QUICK_TAGS.includes(t));
    els.selectedTags.replaceChildren(...custom.map((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip active";
      button.title = "Remove tag";
      button.textContent = `#${tag} ×`;
      button.addEventListener("click", () => toggleTag(tag));
      return button;
    }));
  }

  function toggleTag(tag) {
    if (selectedTags.has(tag)) selectedTags.delete(tag);
    else if (selectedTags.size < MAX_TAGS) selectedTags.add(tag);
    else { els.formError.textContent = `Up to ${MAX_TAGS} tags is plenty.`; return; }
    els.formError.textContent = "";
    renderTags();
  }

  function addCustomTag() {
    const tag = normalizeTag(els.tagInput.value);
    if (tag) toggleTag(tag);
    els.tagInput.value = "";
    els.tagInput.focus();
  }

  function resetComposer() {
    editingId = null;
    els.text.value = "";
    selectedMood = "okay";
    selectedRating = 3;
    selectedTags = new Set();
    els.formError.textContent = "";
    els.saveButton.textContent = "Save entry";
    els.cancelEditButton.hidden = true;
    updateCharCount();
    renderMoods(); renderRating(); renderTags();
  }

  function updateCharCount() {
    els.charCount.textContent = `${els.text.value.length} / ${MAX_TEXT_LENGTH}`;
  }

  function save() {
    try {
      if (editingId) {
        const index = entries.findIndex((e) => e.id === editingId);
        if (index === -1) throw new Error("That entry no longer exists.");
        const updated = createEntry({
          text: els.text.value, mood: selectedMood,
          rating: selectedRating, tags: [...selectedTags],
        }, new Date(entries[index].createdAt));
        entries[index] = { ...updated, id: editingId, updatedAt: new Date().toISOString() };
        showToast("Entry updated.");
      } else {
        entries.unshift(createEntry({
          text: els.text.value, mood: selectedMood,
          rating: selectedRating, tags: [...selectedTags],
        }));
        showToast("Saved. That's enough for today.");
      }
    } catch (error) {
      els.formError.textContent = error.message;
      els.text.focus();
      return;
    }
    persist();
    resetComposer();
    renderEntries();
    els.text.focus();
  }

  /* ----- History ----- */

  function dayHeading(date) {
    const today = dayKey(new Date());
    const yesterday = dayKey(new Date(Date.now() - 86400000));
    const key = dayKey(date);
    if (key === today) return "Today";
    if (key === yesterday) return "Yesterday";
    return date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }

  function entryElement(entry) {
    const mood = MOODS.find((m) => m.id === entry.mood) || MOODS[2];
    const article = document.createElement("article");
    article.className = "entry";

    const text = document.createElement("p");
    text.className = "entry-text";
    text.textContent = entry.text;
    article.append(text);

    const meta = document.createElement("div");
    meta.className = "entry-meta";

    const summary = document.createElement("span");
    const time = new Date(entry.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    summary.textContent = `${mood.face} ${mood.label} · ${entry.rating}/5 · ${time}`;
    meta.append(summary);

    for (const tag of entry.tags) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tag";
      button.textContent = `#${tag}`;
      button.title = `Show only #${tag}`;
      button.addEventListener("click", () => { tagFilter = tag; renderEntries(); });
      meta.append(button);
    }

    const tools = document.createElement("span");
    tools.className = "entry-tools";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => startEdit(entry));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => {
      if (!confirm("Delete this entry? This can't be undone.")) return;
      entries = entries.filter((e) => e.id !== entry.id);
      if (editingId === entry.id) resetComposer();
      persist();
      renderEntries();
      showToast("Entry deleted.");
    });
    tools.append(edit, remove);
    meta.append(tools);
    article.append(meta);
    return article;
  }

  function startEdit(entry) {
    editingId = entry.id;
    els.text.value = entry.text;
    selectedMood = entry.mood;
    selectedRating = entry.rating;
    selectedTags = new Set(entry.tags);
    els.saveButton.textContent = "Save changes";
    els.cancelEditButton.hidden = false;
    els.formError.textContent = "";
    updateCharCount();
    renderMoods(); renderRating(); renderTags();
    els.text.focus();
    els.text.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderEntries() {
    const streak = currentStreak(entries);
    els.streakPill.hidden = streak === 0;
    els.streakPill.textContent = streak === 1 ? "1-day streak" : `${streak}-day streak`;

    els.activeFilter.hidden = !tagFilter;
    if (tagFilter) els.activeFilterLabel.textContent = `Showing #${tagFilter} only`;

    const visible = filterEntries(entries, els.searchInput.value, tagFilter);
    els.emptyState.hidden = visible.length > 0;
    els.emptyState.textContent = entries.length === 0
      ? "Nothing here yet. Your first line is the whole job."
      : "No entries match that search.";

    const nodes = [];
    for (const group of groupByDay(visible)) {
      const heading = document.createElement("h3");
      heading.className = "day-heading";
      heading.textContent = dayHeading(group.date);
      nodes.push(heading, ...group.entries.map(entryElement));
    }
    els.entryList.replaceChildren(...nodes);
  }

  /* ----- Export / import / clear ----- */

  function exportEntries() {
    const blob = new Blob([JSON.stringify({ app: "micro-journal", version: 1, entries }, null, 2)],
      { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `micro-journal-${dayKey(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(url);
    els.footerMessage.textContent = `Exported ${entries.length} ${entries.length === 1 ? "entry" : "entries"}.`;
  }

  async function importEntries(file) {
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed) ? parsed : parsed.entries;
      if (!Array.isArray(incoming)) throw new Error("not a Micro Journal export");
      const known = new Set(entries.map((e) => e.id));
      const fresh = incoming.map(sanitizeEntry).filter((e) => e && !known.has(e.id));
      entries = [...entries, ...fresh]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      persist();
      renderEntries();
      els.footerMessage.textContent = fresh.length
        ? `Imported ${fresh.length} new ${fresh.length === 1 ? "entry" : "entries"}.`
        : "Nothing new to import — those entries are already here.";
    } catch {
      els.footerMessage.textContent = "That file couldn't be imported. Choose a Micro Journal JSON export.";
    }
  }

  /* ----- Wire up ----- */

  els.todayLabel.textContent = new Date().toLocaleDateString(undefined,
    { weekday: "long", day: "numeric", month: "long" });
  els.text.addEventListener("input", updateCharCount);
  els.text.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); save(); }
  });
  els.saveButton.addEventListener("click", save);
  els.cancelEditButton.addEventListener("click", () => { resetComposer(); els.text.focus(); });
  els.addTagButton.addEventListener("click", addCustomTag);
  els.tagInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addCustomTag(); }
  });
  els.searchInput.addEventListener("input", renderEntries);
  els.clearFilterButton.addEventListener("click", () => { tagFilter = null; renderEntries(); });
  els.exportButton.addEventListener("click", exportEntries);
  els.importInput.addEventListener("change", () => {
    const [file] = els.importInput.files;
    if (file) importEntries(file);
    els.importInput.value = "";
  });
  els.clearButton.addEventListener("click", () => {
    if (entries.length === 0) { els.footerMessage.textContent = "There are no entries to delete."; return; }
    if (!confirm(`Delete all ${entries.length} entries from this browser? Export first if you want a copy.`)) return;
    entries = [];
    persist();
    resetComposer();
    renderEntries();
    els.footerMessage.textContent = "All entries deleted from this browser.";
  });

  renderMoods();
  renderRating();
  renderTags();
  updateCharCount();
  renderEntries();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initApp);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    MOODS, QUICK_TAGS, MAX_TEXT_LENGTH, MAX_TAGS,
    normalizeTag, parseTags, createEntry, sanitizeEntry,
    dayKey, currentStreak, filterEntries, groupByDay,
  };
}
