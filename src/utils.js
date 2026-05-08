"use strict";

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "app";
}

function titleCase(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\w\S*/g, (part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase());
}

function uniq(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function pluralize(noun) {
  if (noun.endsWith("y")) return `${noun.slice(0, -1)}ies`;
  if (noun.endsWith("s")) return noun;
  return `${noun}s`;
}

function singularize(noun) {
  if (noun.endsWith("ies")) return `${noun.slice(0, -3)}y`;
  if (noun.endsWith("s")) return noun.slice(0, -1);
  return noun;
}

function includesAny(text, terms) {
  return terms.some((term) => text.includes(term));
}

function stableJson(value) {
  return JSON.stringify(sortKeys(value), null, 2);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value)
    .sort()
    .reduce((acc, key) => {
      acc[key] = sortKeys(value[key]);
      return acc;
    }, {});
}

function inferAppName(prompt) {
  const lower = prompt.toLowerCase();
  const match = lower.match(/\b(?:build|create|make)\s+(?:an?\s+)?([a-z0-9 -]{2,40}?)(?:\s+with|\s+for|\.|,|$)/i);
  if (match) return titleCase(match[1].trim());
  return "Generated App";
}

function makeField(name, type, required = false, extra = {}) {
  return { name, type, required, ...extra };
}

module.exports = {
  slugify,
  titleCase,
  uniq,
  pluralize,
  singularize,
  includesAny,
  stableJson,
  inferAppName,
  makeField
};
