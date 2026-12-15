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
loadAbout();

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

    renderWidgets(projects);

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
    renderWidgets([]);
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
  const detailUrl = projectPageUrl(project, index);

  const header = document.createElement("div");
  header.className = "card-header";

  const headingWrap = document.createElement("div");
  const indexLabel = document.createElement("span");
  indexLabel.className = "card-index";
  indexLabel.textContent = `File ${String(index + 1).padStart(2, "0")}`;
  headingWrap.append(indexLabel);

  const heading = document.createElement("h3");
  heading.append(internalLink(detailUrl, title || "Untitled project", true));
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

  const actions = [{ href: detailUrl, label: "Open file", internal: true }];
  if (liveUrl) actions.push({ href: liveUrl, label: "Live site" });
  if (repoUrl && repoUrl !== liveUrl) actions.push({ href: repoUrl, label: "Source" });

  if (actions.length > 0) {
    const links = document.createElement("p");
    links.className = "card-links";
    for (const action of actions) {
      links.append(action.internal
        ? internalLink(action.href, action.label, true)
        : externalLink(action.href, action.label));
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
    completed: "Completed",
  };
  if (!labels[status]) return null;

  const stamp = document.createElement("span");
  stamp.className = `status-stamp status-stamp-${status}`;
  stamp.textContent = labels[status];
  stamp.setAttribute("aria-label", `Status: ${labels[status]}`);
  return stamp;
}

/* ---- Project widgets -------------------------------------------------- */

const ONGOING_STATUSES = new Set(["active", "reopened", "dormant", "idea"]);
const COMPLETE_STATUSES = new Set(["completed", "archived"]);
const STATUS_LABELS = {
  active: "active",
  reopened: "reopened",
  dormant: "dormant",
  idea: "idea",
  completed: "completed",
  archived: "archived",
};

function renderWidgets(projects) {
  const list = Array.isArray(projects) ? projects : [];
  const ongoing = [];
  const complete = [];

  list.forEach((project, index) => {
    const status = String(project?.status ?? "").trim().toLowerCase();
    const entry = {
      title: String(project?.title ?? "").trim() || `Project ${index + 1}`,
      status,
      href: projectPageUrl(project, index),
    };
    if (ONGOING_STATUSES.has(status)) ongoing.push(entry);
    else if (COMPLETE_STATUSES.has(status)) complete.push(entry);
  });

  fillWidget("ongoing", ongoing, "No open files yet.");
  fillWidget("complete", complete, "No closed files yet.");

  const footnote = document.getElementById("widget-footnote");
  if (footnote) {
    const elsewhere = list.length - ongoing.length - complete.length;
    const extra = elsewhere > 0 ? `${elsewhere} filed elsewhere · ` : "";
    footnote.textContent = `${extra}from data/projects.json · a count, not a score`;
  }
}

function fillWidget(key, entries, emptyMessage) {
  const listEl = document.getElementById(`${key}-list`);
  const countEl = document.getElementById(`${key}-count`);
  const tallyEl = document.getElementById(`${key}-tally`);
  if (countEl) countEl.textContent = String(entries.length).padStart(2, "0");

  if (tallyEl) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 8; i += 1) {
      const segment = document.createElement("span");
      if (i < entries.length) segment.className = "is-filled";
      fragment.append(segment);
    }
    tallyEl.replaceChildren(fragment);
  }

  if (!listEl) return;
  if (entries.length === 0) {
    listEl.replaceChildren(widgetNote(emptyMessage));
    return;
  }

  const fragment = document.createDocumentFragment();
  entries.forEach((entry) => fragment.append(widgetItem(entry)));
  listEl.replaceChildren(fragment);
}

function widgetItem(entry) {
  const item = document.createElement("li");
  item.className = "widget-item";
  if (entry.status) item.dataset.status = entry.status;

  const dot = document.createElement("span");
  dot.className = "widget-item-dot";
  dot.setAttribute("aria-hidden", "true");

  const title = document.createElement("span");
  title.className = "widget-item-title";
  if (entry.href) {
    title.append(internalLink(entry.href, entry.title, true));
  } else {
    title.textContent = entry.title;
  }

  const status = document.createElement("span");
  status.className = "widget-item-status";
  status.textContent = STATUS_LABELS[entry.status] || "unfiled";

  item.append(dot, title, status);
  return item;
}

function widgetNote(text) {
  const item = document.createElement("li");
  item.className = "widget-empty";
  item.textContent = text;
  return item;
}

async function loadAbout() {
  try {
    const response = await fetch("data/about.json", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const about = await response.json();
    if (!about || typeof about !== "object" || Array.isArray(about)) {
      throw new Error("data/about.json must contain an object");
    }

    renderAbout(about);
  } catch (error) {
    // Keep the copy already in index.html as a fallback.
    console.error("Could not load The Person section:", error);
  }
}

function renderAbout(about) {
  const lead = document.getElementById("about-lead");
  if (lead && typeof about.lead === "string") {
    lead.textContent = about.lead.trim();
  }

  const paragraphs = document.getElementById("about-paragraphs");
  if (paragraphs && Array.isArray(about.paragraphs)) {
    const fragment = document.createDocumentFragment();
    about.paragraphs.forEach((value) => {
      const paragraph = document.createElement("p");
      setAboutParagraphText(paragraph, String(value ?? "").trim());
      fragment.append(paragraph);
    });
    paragraphs.replaceChildren(fragment);
  }

  const marginNotes = document.getElementById("about-margin-notes");
  if (marginNotes && Array.isArray(about.marginNotes)) {
    const fragment = document.createDocumentFragment();
    about.marginNotes.forEach((value) => {
      const note = value && typeof value === "object" ? value : {};
      const item = document.createElement("p");
      item.className = "margin-note";

      const label = document.createElement("span");
      label.className = "margin-note-label";
      label.textContent = String(note.label ?? "").trim();
      item.append(label);

      const lines = Array.isArray(note.text)
        ? note.text.map((line) => String(line).trim()).filter(Boolean)
        : String(note.text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

      lines.forEach((line, index) => {
        if (index > 0) item.append(document.createElement("br"));
        item.append(document.createTextNode(line));
      });

      fragment.append(item);
    });
    marginNotes.replaceChildren(fragment);
  }
}

function setAboutParagraphText(node, text) {
  const parts = text.split(/(\[see margin\])/i);
  for (const part of parts) {
    if (!part) continue;
    if (part.toLowerCase() === "[see margin]") {
      const marker = document.createElement("span");
      marker.className = "margin-ref";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = "[see margin]";
      node.append(marker);
    } else {
      node.append(document.createTextNode(part));
    }
  }
}

function projectPageUrl(project, index) {
  const slug = typeof project.slug === "string" && project.slug.trim()
    ? slugify(project.slug)
    : slugify(project.title) || `project-${index + 1}`;
  return `project.html?slug=${encodeURIComponent(slug)}`;
}

function slugify(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function internalLink(href, label, newTab = false) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  if (newTab) {
    link.target = "_blank";
    link.rel = "noopener";
  }
  return link;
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
