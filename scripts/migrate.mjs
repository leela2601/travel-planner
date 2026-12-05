import { readFile } from "node:fs/promises";
import pg from "pg";
import { loadEnv } from "./env.mjs";

loadEnv();
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
await client.end();
console.log("Database schema is up to date.");
