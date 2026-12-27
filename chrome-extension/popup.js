let lastReport = null;

function inspectPageInTab() {
  const title = (document.title || "").trim();
  const metaDescEl = document.querySelector('meta[name="description"]');
  const metaDescription = metaDescEl ? (metaDescEl.getAttribute("content") || "").trim() : "";
  const canonicalEl = document.querySelector('link[rel="canonical"]');
  const canonical = canonicalEl ? (canonicalEl.getAttribute("href") || "").trim() : "";

  const trackingKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"];
  let canonicalHasUtm = false;
  let canonicalFlags = [];
  if (canonical) {
    try {
      const parsed = new URL(canonical, location.href);
      for (const k of trackingKeys) {
        if (parsed.searchParams.has(k)) {
          canonicalHasUtm = true;
          canonicalFlags.push(k);
        }
      }
    } catch (e) {
      canonicalFlags.push("invalid-url");
    }
  }

  const headJsonLdNodes = Array.from(document.querySelectorAll('head script[type="application/ld+json"]'));
  const schemaTypes = [];
  const schemaErrors = [];

  function collectTypes(obj) {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      obj.forEach(collectTypes);
      return;
    }
    if (obj["@type"]) {
      if (Array.isArray(obj["@type"])) {
        obj["@type"].forEach((t) => schemaTypes.push(String(t)));
      } else {
        schemaTypes.push(String(obj["@type"]));
      }
    }
    if (obj["@graph"]) collectTypes(obj["@graph"]);
  }

  headJsonLdNodes.forEach((node, idx) => {
    try {
      const data = JSON.parse(node.textContent || "");
      collectTypes(data);
    } catch (err) {
      schemaErrors.push("head-script-" + (idx + 1));
    }
  });

  const h1s = Array.from(document.querySelectorAll("h1")).map((el) => (el.textContent || "").trim()).filter(Boolean);
  const h2s = Array.from(document.querySelectorAll("h2")).map((el) => (el.textContent || "").trim()).filter(Boolean);
  const qPrefix = /^(what|how|why|when|where|which|who|can|does|do|is|are|should|will)\b/i;
  const questionH2s = h2s.filter((text) => text.endsWith("?") || qPrefix.test(text));

  const bodyText = (document.body ? document.body.innerText : "") || "";
  const words = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;

  return {
    url: location.href,
    inspectedAt: new Date().toISOString(),
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    canonical,
    canonicalHasUtm,
    canonicalFlags,
    headJsonLdCount: headJsonLdNodes.length,
    headSchemaTypes: Array.from(new Set(schemaTypes)),
    headSchemaErrors: schemaErrors,
    h1Count: h1s.length,
    h1Text: h1s.slice(0, 3),
    h2Count: h2s.length,
    questionH2Count: questionH2s.length,
    questionH2Samples: questionH2s.slice(0, 5),
    wordCount: words
  };
}

function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderReport(r) {
  const out = document.getElementById("output");
  const canonStatus = !r.canonical
    ? '<span class="err">Missing canonical</span>'
    : r.canonicalHasUtm
      ? '<span class="err">UTM/tracking params found: ' + escapeHtml(r.canonicalFlags.join(", ")) + "</span>"
      : '<span class="ok">Clean (UTM-free)</span>';
  const schemaStatus = r.headSchemaTypes.length
    ? '<span class="ok">' + escapeHtml(r.headSchemaTypes.join(", ")) + "</span>"
    : '<span class="warn">None in &lt;head&gt;</span>';

  out.innerHTML =
    '<div class="grid">' +
      '<div class="stat"><span class="label">Word Count</span><strong>' + r.wordCount + "</strong></div>" +
      '<div class="stat"><span class="label">Head JSON-LD</span><strong>' + r.headJsonLdCount + " blocks</strong></div>" +
      '<div class="stat"><span class="label">H1 / H2</span><strong>' + r.h1Count + " / " + r.h2Count + "</strong></div>" +
      '<div class="stat"><span class="label">Question H2s</span><strong>' + r.questionH2Count + "</strong></div>" +
    "</div>" +
    '<div class="card"><div class="label">Title (' + r.titleLength + ' chars)</div><div class="val">' + (escapeHtml(r.title) || '<span class="err">Missing</span>') + "</div></div>" +
    '<div class="card"><div class="label">Meta Description (' + r.metaDescriptionLength + ' chars)</div><div class="val">' + (escapeHtml(r.metaDescription) || '<span class="warn">Missing</span>') + "</div></div>" +
    '<div class="card"><div class="label">Canonical URL (' + canonStatus + ')</div><div class="val">' + (escapeHtml(r.canonical) || "-") + "</div></div>" +
    '<div class="card"><div class="label">Head JSON-LD @type Entities</div><div class="val">' + schemaStatus + (r.headSchemaErrors.length ? '<div class="err">Parse errors: ' + escapeHtml(r.headSchemaErrors.join(", ")) + "</div>" : "") + "</div></div>";
}

function toMarkdown(r) {
  return [
    "# AEO & SEO Page Audit",
    "- **URL:** " + r.url,
    "- **Title (" + r.titleLength + " chars):** " + (r.title || "Missing"),
    "- **Meta Description (" + r.metaDescriptionLength + " chars):** " + (r.metaDescription || "Missing"),
    "- **Canonical:** " + (r.canonical || "Missing") + (r.canonicalHasUtm ? " [FLAGGED: " + r.canonicalFlags.join(", ") + "]" : " [UTM-free]"),
    "- **Head JSON-LD @type:** " + (r.headSchemaTypes.length ? r.headSchemaTypes.join(", ") : "None"),
    "- **Headings:** " + r.h1Count + " H1, " + r.h2Count + " H2 (" + r.questionH2Count + " question H2s)",
    "- **Word Count:** " + r.wordCount,
    "- **Inspected With:** Apex Flow Page & AEO Inspector (https://apexflowlabsllc.github.io/apex-flow-chrome-extension-2027.html)"
  ].join("\n");
}

function setStatus(msg) {
  const el = document.getElementById("status");
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ""; }, 2500);
}

async function run() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.id || !/^https?:/i.test(tab.url || "")) {
      document.getElementById("output").innerHTML = '<div class="card"><span class="warn">Open any http:// or https:// webpage to inspect its SEO &amp; AEO metadata.</span></div>';
      return;
    }
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: inspectPageInTab });
    lastReport = results && results[0] ? results[0].result : null;
    if (lastReport) renderReport(lastReport);
  } catch (err) {
    document.getElementById("output").innerHTML = '<div class="card"><span class="err">Unable to inspect this page: ' + escapeHtml(err && err.message ? err.message : String(err)) + "</span></div>";
  }
}

document.getElementById("copyJson").addEventListener("click", async () => {
  if (!lastReport) return;
  await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2));
  setStatus("Copied JSON AEO audit to clipboard.");
});

document.getElementById("copyMd").addEventListener("click", async () => {
  if (!lastReport) return;
  await navigator.clipboard.writeText(toMarkdown(lastReport));
  setStatus("Copied Markdown AEO audit to clipboard.");
});

run();
