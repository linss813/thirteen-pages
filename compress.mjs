import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const dir = "dist/site/assets/";
for (const name of readdirSync(dir)) {
  if (!/\.(css|js)$/.test(name)) continue;
  const data = readFileSync(dir + name);
  if (data.length > 2048) writeFileSync(dir + name + ".gz", gzipSync(data));
}
