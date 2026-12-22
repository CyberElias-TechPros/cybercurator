#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const dbId = "d42931ff-d193-441c-b2b0-7ec35c2fa79f";
const accountId = "e543b6a0521fc8fd76447ceba097b665";
const token = "cfoat_nWhTg4A-6yt0VOnP-I1fTKWw7d8jHXvO1O_EaUeRQbI.2JnQB4WX6cRGT1NIjZfVn9IwvT5k8G274raVo8i6zZA";
const schema = readFileSync("D:/cybersyn/cybercurator/.d1-schema.sql", "utf8");

// build JSON payload properly
const payload = JSON.stringify({ batch: [{ sql: schema }] });
execSync(`curl.exe -s -X POST "https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${dbId}/query" -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d '${payload.replace(/'/g, "'\"'\"'")}'`, { stdio: "inherit" }); console.log("schema upload done");