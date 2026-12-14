// Render the project list from data/projects.json and keep the footer dates current.

const list = document.getElementById("project-list");
const year = document.getElementById("year");
const lastUpdated = document.getElementById("last-updated");

if (year) {
  year.textContent = new Date().getFullYear();
}

if (lastUpdated) {
  const now = new Date();
  const month = now.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  lastUpdated.textContent = `${month} ${now.getUTCFullYear()}`;
  lastUpdated.dateTime = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

loadProjects();

async function loadProjects() {
  try {
    const response = await fetch("data/projects.json", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const projects = await response.json();
    if (!Array.isArray(projects)) {
      throw new Error("data/projects.json must contain an array");
    }

    renderLoopChart(projects);

    if (!list) return;

    if (projects.length === 0) {
      list.replaceChildren(note("No case files yet — check back soon."));
      return;
    }

    const fragment = document.createDocumentFragment();
    projects.forEach((project, index) => {
      fragment.append(createCard(project, index));
    });
    list.replaceChildren(fragment);
  } catch (error) {
    console.error("Could not load projects:", error);
    renderLoopChart([], { error: true });
    if (list) {
      list.replaceChildren(
        note("Case files could not be loaded. If you're viewing this file directly, serve the folder over HTTP (see README).")
      );
    }
  }
}

function createCard(project, index) {
  const item = document.createElement("li");
  item.className = "card";

  const title = typeof project.title === "string" ? project.title.trim() : "";
  const description = typeof project.description === "string" ? project.description.trim() : "";
  const status = typeof project.status === "string" ? project.status.trim().toLowerCase() : "";
  const tags = Array.isArray(project.tags)
    ? project.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : [];

  const liveUrl = safeUrl(project.url);
  const repoUrl = safeUrl(project.repo);

  const header = document.createElement("div");
  header.className = "card-header";

  const headingWrap = document.createElement("div");
  const indexLabel = document.createElement("span");
  indexLabel.className = "card-index";
  indexLabel.textContent = `File ${String(index + 1).padStart(2, "0")}`;
  headingWrap.append(indexLabel);

  const heading = document.createElement("h3");
  const primaryUrl = liveUrl || repoUrl;
  if (primaryUrl) {
    heading.append(externalLink(primaryUrl, title || "Untitled project"));
  } else {
    heading.textContent = title || "Untitled project";
  }
  headingWrap.append(heading);
  header.append(headingWrap);

  const stamp = createStamp(status);
  if (stamp) header.append(stamp);
  item.append(header);

  if (description) {
    const paragraph = document.createElement("p");
    paragraph.textContent = description;
    item.append(paragraph);
  }

  if (tags.length > 0) {
    const tagLine = document.createElement("p");
    tagLine.className = "tags";
    tagLine.textContent = tags.join(" · ");
    item.append(tagLine);
  }

  const actions = [];
  if (liveUrl) actions.push({ href: liveUrl, label: "Live site" });
  if (repoUrl && repoUrl !== liveUrl) actions.push({ href: repoUrl, label: "Source" });

  if (actions.length > 0) {
    const links = document.createElement("p");
    links.className = "card-links";
    for (const action of actions) {
      links.append(externalLink(action.href, action.label));
    }
    item.append(links);
  }

  return item;
}

function createStamp(status) {
  const labels = {
    active: "Active",
    dormant: "Dormant",
    archived: "Archived",
    abandoned: "Abandoned",
    reopened: "Reopened",
    idea: "Idea",
  };
  if (!labels[status]) return null;

  const stamp = document.createElement("span");
  stamp.className = `status-stamp status-stamp-${status}`;
  stamp.textContent = labels[status];
  stamp.setAttribute("aria-label", `Status: ${labels[status]}`);
  return stamp;
}

/* ---- Open-loop chart -------------------------------------------------- */

function renderLoopChart(projects, options = {}) {
  const svg = document.getElementById("loop-chart");
  const readouts = {
    open: document.getElementById("loop-open"),
    dormant: document.getElementById("loop-dormant"),
    last: document.getElementById("loop-last"),
  };
  if (!svg) return;

  const NS = "http://www.w3.org/2000/svg";
  const now = new Date();
  const nowMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const entries = (Array.isArray(projects) ? projects : []).map((project, index) => {
    const status = String(project.status || "").trim().toLowerCase();
    const started = parseMonth(project.started);
    const touched = parseMonth(project.lastTouched);
    return {
      title: String(project.title || `Project ${index + 1}`).trim(),
      status,
      started,
      touched,
      isOpen: ["active", "reopened", "idea"].includes(status),
    };
  });

  // Readouts are meaningful even without dates.
  const openCount = entries.filter((e) => e.isOpen).length;
  const dormantCount = entries.filter((e) => e.status === "dormant").length;
  const latestTouch = entries.map((e) => e.touched).filter(Boolean).sort((a, b) => b - a)[0] || null;

  if (readouts.open) readouts.open.textContent = String(openCount);
  if (readouts.dormant) readouts.dormant.textContent = String(dormantCount);
  if (readouts.last) readouts.last.textContent = latestTouch ? formatMonth(latestTouch) : "—";

  const chartEntries = entries.filter((e) => e.started || e.touched);
  svg.replaceChildren();

  // defs/grid
  const defs = svgEl(NS, "defs");
  const pattern = svgEl(NS, "pattern", { id: "chart-grid", x: "0", y: "0", width: "60", height: "30", patternUnits: "userSpaceOnUse" });
  pattern.append(svgEl(NS, "path", { d: "M 60 0 L 0 0 0 30", fill: "none", class: "chart-grid-line" }));
  defs.append(pattern);
  svg.append(defs);

  const width = 720;
  const left = 182;
  const right = 700;
  const top = 28;
  const rowH = 42;
  const bottomPad = 30;
  const rows = Math.max(chartEntries.length, 1);
  const height = top + rows * rowH + bottomPad;

  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("aria-label", "A chart-recorder style timeline showing when projects were started and last touched, colored by status.");

  svg.append(svgEl(NS, "rect", { x: "0", y: "0", width, height, fill: "url(#chart-grid)" }));
  for (let y = top; y < height; y += 60) {
    svg.append(svgEl(NS, "line", { x1: "0", y1: y, x2: width, y2: y, class: "chart-grid-line major" }));
  }

  if (chartEntries.length === 0) {
    const msg = options.error ? "project data could not be loaded" : "add started/last touched dates to see traces";
    svg.append(svgEl(NS, "text", { x: "14", y: String(height / 2 + 4), class: "chart-label" }, msg));
    return;
  }

  // Time bounds.
  const points = [];
  for (const entry of chartEntries) {
    if (entry.started) points.push(entry.started);
    if (entry.touched) points.push(entry.touched);
    if (entry.isOpen) points.push(nowMonth);
  }
  let min = points.reduce((a, b) => (a < b ? a : b));
  let max = points.reduce((a, b) => (a > b ? a : b));
  // Pad to at least a 3-month window.
  if (monthIndex(min) === monthIndex(max)) {
    min = addMonths(min, -1);
    max = addMonths(max, 1);
  } else {
    min = addMonths(min, -1);
    max = addMonths(max, 1);
  }

  const minIdx = monthIndex(min);
  const maxIdx = monthIndex(max);
  const span = Math.max(maxIdx - minIdx, 1);
  const xFor = (date) => left + ((monthIndex(date) - minIdx) / span) * (right - left);

  // Month ticks.
  const tickStep = span > 18 ? 6 : span > 9 ? 3 : span > 5 ? 2 : 1;
  for (let i = 0; i <= span; i += tickStep) {
    const d = addMonths(min, i);
    const x = xFor(d);
    svg.append(svgEl(NS, "line", { x1: x, y1: top - 8, x2: x, y2: height - bottomPad + 6, class: "chart-grid-line" }));
    svg.append(svgEl(NS, "text", { x: x - 10, y: height - 6, class: "chart-label" }, formatMonthShort(d)));
  }

  // Traces.
  chartEntries.forEach((entry, i) => {
    const y = top + i * rowH + rowH / 2;
    const color = statusColor(entry.status);
    const start = entry.started || entry.touched || min;
    const touched = entry.touched || entry.started || min;
    const end = entry.isOpen ? (nowMonth > touched ? nowMonth : touched) : touched;

    // Label
    const label = truncate(entry.title, 22);
    svg.append(svgEl(NS, "text", { x: "10", y: y + 4, class: "chart-label chart-label-name" }, label));

    // Baseline
    svg.append(svgEl(NS, "line", { x1: left, y1: y, x2: right, y2: y, class: "chart-baseline" }));

    const x1 = xFor(start);
    const x2 = xFor(end);
    const xTouched = xFor(touched);

    // Solid recorded span (start -> last touched)
    const solidEnd = entry.isOpen ? xTouched : x2;
    svg.append(svgEl(NS, "line", {
      x1: x1, y1: y, x2: solidEnd, y2: y,
      class: "chart-trace-line",
      stroke: color,
    }));

    // Open tail (last touched -> now), dashed
    if (entry.isOpen && monthIndex(nowMonth) > monthIndex(touched)) {
      svg.append(svgEl(NS, "line", {
        x1: xTouched, y1: y, x2: x2, y2: y,
        class: "chart-trace-line chart-trace-open",
        stroke: color,
      }));
    }

    // Open marker at "now" for active/reopened/idea projects.
    if (entry.isOpen) {
      svg.append(svgEl(NS, "circle", { cx: x2, cy: y, r: "4.5", class: "chart-point-open", stroke: color }));
      svg.append(svgEl(NS, "circle", { cx: x2, cy: y, r: "1.8", fill: color }));
    }

    // Start tick
    svg.append(svgEl(NS, "line", { x1, y1: y - 5, x2: x1, y2: y + 5, stroke: color, "stroke-width": "1.5", opacity: "0.9" }));

    // Last-touched marker
    svg.append(svgEl(NS, "circle", { cx: xTouched, cy: y, r: "3.5", fill: color, class: "chart-point" }));

    // Status tag at end
    const statusLabel = (entry.status || "unfiled").toUpperCase();
    const tagX = Math.min(x2 + 10, right - 52);
    svg.append(svgEl(NS, "text", { x: tagX, y: y + 3, class: "chart-status", fill: color }, statusLabel));
  });

  // "now" line
  if (monthIndex(nowMonth) >= minIdx && monthIndex(nowMonth) <= maxIdx) {
    const nx = xFor(nowMonth);
    svg.append(svgEl(NS, "line", { x1: nx, y1: top - 10, x2: nx, y2: height - bottomPad + 4, class: "chart-now" }));
    svg.append(svgEl(NS, "text", { x: nx - 10, y: top - 12, class: "chart-label chart-now-label" }, "now"));
  }
}

function svgEl(ns, name, attrs = {}, text) {
  const el = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  if (text !== undefined) el.textContent = text;
  return el;
}

function parseMonth(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month - 1, 1));
}

function monthIndex(date) {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function addMonths(date, count) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));
}

function formatMonth(date) {
  return date.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function formatMonthShort(date) {
  const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const yr = String(date.getUTCFullYear()).slice(2);
  return `${month} '${yr}`;
}

function truncate(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

function statusColor(status) {
  const colors = {
    active: "#86c9a8",
    reopened: "#8ec8d8",
    dormant: "#d4a46a",
    abandoned: "#a8a096",
    archived: "#a8a096",
    idea: "#c9b3df",
  };
  return colors[status] || "#b8ab97";
}

function externalLink(href, label) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function note(text) {
  const item = document.createElement("li");
  item.className = "empty-note";
  item.textContent = text;
  return item;
}

// Only allow web links, so a malformed or unexpected URL can't become active markup.
function safeUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(value.trim(), window.location.href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
