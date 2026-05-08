"use strict";

const { generateJson } = require("./pipeline");

const prompt = process.argv.slice(2).join(" ").trim();

if (!prompt) {
  console.error("Usage: npm start -- \"Build a CRM with login, contacts, dashboard...\"");
  process.exit(1);
}

process.stdout.write(`${generateJson(prompt)}\n`);
