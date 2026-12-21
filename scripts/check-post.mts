import fs from "node:fs";
const h = fs.readFileSync("post.html", "utf8");
const imgs = (h.match(/<img[^>]+src="[^"]+"/g) ?? []);
console.log("inline imgs:", imgs.length);
imgs.slice(0, 3).forEach((i) => console.log("  ", i.slice(0, 100)));
console.log("absolute hrefs:", (h.match(/href="https?:\/\//g) ?? []).length);
console.log("h2 sections:", (h.match(/<h2/g) ?? []).length);
