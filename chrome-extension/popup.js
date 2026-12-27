let report = null;

// Runs inside the page the person is looking at. Reads only, changes nothing.
function readPage() {
  const attr = (sel, name) => {
    const el = document.querySelector(sel);
    return el ? (el.getAttribute(name) || "").trim() : "";
  };
  const texts = (sel) => Array.from(document.querySelectorAll(sel)).map((el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);

  const types = new Set();
  let badSchema = 0;
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node["@type"]) [].concat(node["@type"]).forEach((t) => types.add(String(t)));
    Object.keys(node).forEach((k) => walk(node[k]));
  };
  const blocks = document.querySelectorAll('script[type="application/ld+json"]');
  blocks.forEach((b) => { try { walk(JSON.parse(b.textContent)); } catch (e) { badSchema += 1; } });

  const canonicalRaw = attr('link[rel="canonical"]', "href");
  let canonical = "";
  let tracking = [];
  if (canonicalRaw) {
    try {
      const u = new URL(canonicalRaw, location.href);
      canonical = u.href;
      tracking = Array.from(u.searchParams.keys()).filter((k) => /^(utm_|fbclid|gclid|msclkid)/i.test(k));
    } catch (e) { canonical = ""; }
  }
  const images = Array.from(document.images);
  const body = document.body ? document.body.innerText.trim() : "";
  const h2 = texts("h2");
  return {
    url: location.href,
    title: (document.title || "").trim(),
    description: attr('meta[name="description" i]', "content"),
    canonicalRaw, canonical, tracking,
    robots: [attr('meta[name="robots" i]', "content"), attr('meta[name="googlebot" i]', "content")].filter(Boolean).join(", "),
    lang: (document.documentElement.getAttribute("lang") || "").trim(),
    ogTitle: attr('meta[property="og:title"]', "content"),
    ogImage: attr('meta[property="og:image"]', "content"),
    schemaBlocks: blocks.length, schemaTypes: Array.from(types), badSchema,
    h1: texts("h1"), h2Count: h2.length,
    questions: h2.concat(texts("h3"), texts("summary")).filter((t) => t.endsWith("?")).length,
    images: images.length, noAlt: images.filter((i) => !i.hasAttribute("alt")).length,
    words: body ? body.split(/\s+/).length : 0
  };
}

// Each check: name, result (ok, fix, note) and a plain sentence.
function judge(p) {
  const out = [];
  const add = (name, result, detail) => out.push({ name, result, detail });
  const noindex = /noindex|none/i.test(p.robots);
  add("Can be indexed", noindex ? "fix" : "ok", noindex ? "This page tells search engines to stay away (" + p.robots + ")." : "No noindex tag in the page.");
  add("Title", !p.title ? "fix" : p.title.length > 65 ? "note" : "ok", p.title ? p.title.length + " characters: " + p.title : "Missing.");
  add("Description", !p.description ? "fix" : p.description.length > 165 || p.description.length < 50 ? "note" : "ok", p.description ? p.description.length + " characters: " + p.description : "Missing.");
  add("Main address (canonical)", !p.canonical ? "fix" : p.tracking.length ? "fix" : "ok", !p.canonicalRaw ? "Missing." : !p.canonical ? "Not a valid address: " + p.canonicalRaw : p.tracking.length ? "Has tracking tags: " + p.tracking.join(", ") : p.canonical);
  add("Main heading (H1)", p.h1.length === 1 ? "ok" : p.h1.length ? "note" : "fix", p.h1.length === 1 ? p.h1[0] : p.h1.length ? p.h1.length + " main headings on this page." : "Missing.");
  add("Schema", p.badSchema ? "fix" : p.schemaTypes.length ? "ok" : "fix", p.badSchema ? p.badSchema + " schema block has broken code." : p.schemaTypes.length ? p.schemaTypes.join(", ") : "None found.");
  add("Questions answered", p.questions ? "ok" : "note", p.questions ? p.questions + " question headings an AI answer can quote." : "No question headings found.");
  add("Picture descriptions", p.noAlt ? "fix" : "ok", p.images ? (p.noAlt ? p.noAlt + " of " + p.images + " pictures have no alt attribute." : "All " + p.images + " pictures have an alt attribute.") : "No pictures on this page.");
  add("Share preview", p.ogTitle && p.ogImage ? "ok" : "note", p.ogTitle && p.ogImage ? "Title and picture are set." : "Missing " + [!p.ogTitle && "og:title", !p.ogImage && "og:image"].filter(Boolean).join(" and ") + ".");
  add("Page language", p.lang ? "ok" : "fix", p.lang ? p.lang : "Missing.");
  add("Words on the page", "info", p.words.toLocaleString("en-US"));
  return out;
}

const LABEL = { ok: "OK", fix: "FIX", note: "LOOK", info: "INFO" };
const STYLE = { ok: "ok", fix: "err", note: "warn", info: "label" };

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function render(r) {
  const list = el("ul", "list");
  r.checks.forEach((c) => {
    const li = el("li", "row");
    const right = el("div");
    right.append(el("strong", "", c.name), el("span", "detail", c.detail));
    li.append(el("span", "tag " + STYLE[c.result], LABEL[c.result]), right);
    list.append(li);
  });
  document.getElementById("output").replaceChildren(list);
  const scored = r.checks.filter((c) => c.result !== "info");
  document.getElementById("score").textContent = scored.filter((c) => c.result === "ok").length + " of " + scored.length + " OK";
  document.querySelectorAll("button").forEach((b) => { b.disabled = false; });
}

function markdown(r) {
  return ["# SEO and AEO page check", "", r.page.url, ""]
    .concat(r.checks.map((c) => "- **" + LABEL[c.result] + "** " + c.name + ": " + c.detail)).join("\n");
}

function message(text) {
  document.getElementById("output").replaceChildren(el("div", "card", text));
  document.getElementById("score").textContent = "No page";
}

async function copy(text) {
  const s = document.getElementById("status");
  try { await navigator.clipboard.writeText(text); s.textContent = "Copied."; }
  catch (e) { s.textContent = "Copy was blocked by the browser."; }
  setTimeout(() => { s.textContent = ""; }, 2500);
}

async function run() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !/^https?:/i.test(tab.url || "")) { message("Open a normal web page, then click the icon again."); return; }
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
    const page = res && res[0] && res[0].result;
    if (!page) { message("This page did not return anything to check."); return; }
    report = { checkedAt: new Date().toISOString(), page, checks: judge(page) };
    render(report);
  } catch (e) {
    message("The browser does not allow extensions on this page. Try another page.");
  }
}

document.getElementById("copyJson").addEventListener("click", () => report && copy(JSON.stringify(report, null, 2)));
document.getElementById("copyMd").addEventListener("click", () => report && copy(markdown(report)));
run();
