import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";
import { createDb } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8080);
const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, "..", "data.sqlite");

const db = createDb(DB_PATH);
const app = createApp(db);

// Single-origin deploy: serve the built game client from the same server.
const gameDist = path.join(__dirname, "..", "..", "game", "dist");
if (existsSync(gameDist)) {
  app.use(express.static(gameDist));
}

app.listen(PORT, () => {
  console.log(`lane-defense server listening on :${PORT} (db: ${DB_PATH})`);
  console.log(existsSync(gameDist) ? `serving game client from ${gameDist}` : "game client not built yet");
});
