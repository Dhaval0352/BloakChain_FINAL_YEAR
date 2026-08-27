const fs = require("fs");
const path = require("path");

const STORE_PATH = path.join(__dirname, "authentications.json");

function loadAuthentications() {
  if (!fs.existsSync(STORE_PATH)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAuthentications(auths) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(auths, null, 2), "utf8");
}

module.exports = { loadAuthentications, saveAuthentications };
