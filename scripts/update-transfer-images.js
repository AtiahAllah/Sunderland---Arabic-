const fs = require("fs");

const path = "transfers.json";
const normalize = value => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

async function findCommonsPhoto(name) {
  const search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: name,
    srnamespace: "6",
    srlimit: "15",
    format: "json"
  });
  const searchResponse = await fetch("https://commons.wikimedia.org/w/api.php?" + search, {
    headers: { "User-Agent": "SunderlandArabic/1.0 (fan website)" }
  });
  if (!searchResponse.ok) return "";
  const searchData = await searchResponse.json();
  const wanted = normalize(name).split(" ").filter(Boolean);
  const candidates = (searchData.query?.search || []).filter(item => {
    const title = normalize(item.title || "");
    return wanted.length >= 2 && wanted.every(token => title.includes(token)) &&
      /\.(jpe?g|png|webp)$/i.test(item.title || "");
  });
  if (!candidates.length) return "";
  const details = new URLSearchParams({
    action: "query",
    titles: candidates.map(item => item.title).join("|"),
    prop: "imageinfo",
    iiprop: "url",
    iiurlwidth: "500",
    format: "json"
  });
  const detailResponse = await fetch("https://commons.wikimedia.org/w/api.php?" + details, {
    headers: { "User-Agent": "SunderlandArabic/1.0 (fan website)" }
  });
  if (!detailResponse.ok) return "";
  const detailData = await detailResponse.json();
  const pages = Object.values(detailData.query?.pages || {});
  const image = pages.find(page => page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url);
  return image?.imageinfo?.[0]?.thumburl || image?.imageinfo?.[0]?.url || "";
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
    } else {
      console.log("لا تتوفر صورة مطابقة في ويكيميديا:", player.name);
    }
  }
  if (added > 0 || !data.imagesUpdatedAt) data.imagesUpdatedAt = new Date().toISOString();
  fs.writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log("صور ويكيميديا الجديدة:", added);
}
main().catch(error => { console.error(error); process.exit(1); });
