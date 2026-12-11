const fs = require("fs");

const path = "transfers.json";
const normalize = value => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

async function findCommonsPhoto(name) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: 'filetype:bitmap "' + name + '"',
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url",
    iiurlwidth: "500",
    format: "json",
    origin: "*"
  });
  const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params, {
    headers: { "User-Agent": "SunderlandArabic/1.0 (fan website)" }
  });
  if (!response.ok) return "";
  const data = await response.json();
  const pages = Object.values(data.query?.pages || {});
  const wanted = normalize(name).split(" ").filter(Boolean);
  const match = pages.find(page => {
    const title = normalize(page.title || "");
    return wanted.length >= 2 && wanted.every(token => title.includes(token)) &&
      /\.(jpe?g|png|webp)$/i.test(page.title || "");
  });
  return match?.imageinfo?.[0]?.thumburl || match?.imageinfo?.[0]?.url || "";
}

async function main() {
  const data = JSON.parse(fs.readFileSync(path, "utf8"));
  let added = 0;
  for (const player of [...(data.arrivals || []), ...(data.departures || [])]) {
    if (player.image) continue;
    const image = await findCommonsPhoto(player.name);
    if (image && /^https:\/\/upload\.wikimedia\.org\//i.test(image)) {
      player.image = image;
      added++;
      console.log("تم العثور على صورة موثقة:", player.name);
    }
  }
  if (added > 0 || !data.imagesUpdatedAt) data.imagesUpdatedAt = new Date().toISOString();
  fs.writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log("صور ويكيميديا الجديدة:", added);
}
main().catch(error => { console.error(error); process.exit(1); });
