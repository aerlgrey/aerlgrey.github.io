// Render a single project case file from data/projects.json.

const sheet = document.getElementById("project-sheet");
const year = document.getElementById("year");
const lastUpdated = document.getElementById("last-updated");

if (year) year.textContent = new Date().getFullYear();
if (lastUpdated) {
  const now = new Date();
  const month = now.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  lastUpdated.textContent = `${month} ${now.getUTCFullYear()}`;
  lastUpdated.dateTime = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

const requestedSlug = slugify(new URLSearchParams(location.search).get("slug") || "");

loadProject();

async function loadProject() {
  try {
    const response = await fetch("data/projects.json", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const projects = await response.json();
    if (!Array.isArray(projects)) {
      throw new Error("data/projects.json must contain an array");
    }

    const match = projects
      .map((project, index) => ({ project, index, slug: projectSlug(project, index) }))
      .find((entry) => entry.slug === requestedSlug);

    if (!match) {
      renderMissing();
      return;
    }

    renderProject(match.project, match.index);
  } catch (error) {
    console.error("Could not load project:", error);
    renderError();
  }
}

function renderProject(project, index) {
  const title = String(project.title ?? "").trim() || "Untitled project";
  const description = String(project.description ?? "").trim();
  const overview = String(project.overview ?? "").trim();
  const status = String(project.status ?? "").trim().toLowerCase();
  const started = String(project.started ?? "").trim();
  const lastTouched = String(project.lastTouched ?? "").trim();
  const tags = Array.isArray(project.tags)
    ? project.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : [];

  document.title = `${title} — Daniel Alwin`;
  const metaDescription = document.querySelector('meta[name="description"]');
  if (metaDescription) {
    metaDescription.setAttribute("content", description || `A project case file: ${title}.`);
  }

  const header = document.createElement("header");
  header.className = "project-header";

  const label = document.createElement("p");
  label.className = "section-label";
  const labelIndex = document.createElement("span");
  labelIndex.className = "section-index";
  labelIndex.textContent = `File ${String(index + 1).padStart(2, "0")} /`;
  label.append(labelIndex, document.createTextNode(" Case file"));

  const titleRow = document.createElement("div");
  titleRow.className = "project-title-row";

  const titleWrap = document.createElement("div");
  const heading = document.createElement("h1");
  heading.textContent = title;
  titleWrap.append(heading);

  if (description) {
    const summary = document.createElement("p");
    summary.className = "project-summary";
    summary.textContent = description;
    titleWrap.append(summary);
  }

  const stamp = createStamp(status);
  if (stamp) titleRow.append(stamp);
  titleRow.prepend(titleWrap);
  header.append(label, titleRow);

  const layout = document.createElement("div");
  layout.className = "project-layout";

  const body = document.createElement("div");
  body.className = "project-body";

  if (tags.length > 0) {
    const tagBar = document.createElement("div");
    tagBar.className = "project-tags";
    tagBar.setAttribute("aria-label", "Tags");

    const tagLabel = document.createElement("span");
    tagLabel.className = "project-tags-label";
    tagLabel.textContent = "Tags";

    const tagList = document.createElement("ul");
    tagList.className = "project-tag-list";
    tags.forEach((tag) => {
      const tagItem = document.createElement("li");
      tagItem.className = "project-tag";
      tagItem.textContent = tag;
      tagList.append(tagItem);
    });

    tagBar.append(tagLabel, tagList);
    body.append(tagBar);
  }

  const overviewHeading = document.createElement("h2");
  overviewHeading.textContent = "Overview";

  const overviewBody = document.createElement("div");
  overviewBody.className = "project-overview";

  if (overview) {
    overview.split(/\r?\n\s*\r?\n/).forEach((paragraph) => {
      const text = paragraph.trim();
      if (!text) return;
      const item = document.createElement("p");
      item.textContent = text;
      overviewBody.append(item);
    });
  } else {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "No write-up has been filed for this case yet.";
    overviewBody.append(empty);
  }

  body.append(overviewHeading, overviewBody);

  const meta = document.createElement("aside");
  meta.className = "project-meta";
  meta.setAttribute("aria-label", "Case file details");

  const details = document.createElement("dl");
  if (started) addMeta(details, "Started", started);
  if (lastTouched) addMeta(details, "Last touched", lastTouched);
  if (details.children.length > 0) meta.append(details);

  const links = document.createElement("div");
  links.className = "project-links";
  const liveUrl = safeUrl(project.url);
  const repoUrl = safeUrl(project.repo);
  if (liveUrl) links.append(externalLink(liveUrl, "Live site"));
  if (repoUrl && repoUrl !== liveUrl) links.append(externalLink(repoUrl, "Source"));
  if (links.children.length > 0) meta.append(links);

  if (meta.children.length > 0) {
    layout.append(body, meta);
  } else {
    layout.classList.add("project-layout-plain");
    layout.append(body);
  }
  sheet.replaceChildren(header, layout);
}

function renderMissing() {
  const heading = document.createElement("h1");
  heading.textContent = "Case file not found";

  const note = document.createElement("p");
  note.className = "empty-note";
  note.textContent = "That file may have been renamed or removed.";

  const back = document.createElement("p");
  const link = document.createElement("a");
  link.href = "index.html#projects";
  link.textContent = "Return to the file";
  back.append(link);

  sheet.replaceChildren(heading, note, back);
}

function renderError() {
  const heading = document.createElement("h1");
  heading.textContent = "Case file unavailable";

  const note = document.createElement("p");
  note.className = "empty-note";
  note.textContent = "The project file could not be loaded. If you're viewing this directly, serve the folder over HTTP.";

  const back = document.createElement("p");
  const link = document.createElement("a");
  link.href = "index.html#projects";
  link.textContent = "Return to the file";
  back.append(link);

  sheet.replaceChildren(heading, note, back);
}

function projectSlug(project, index) {
  const explicit = typeof project.slug === "string" ? project.slug.trim() : "";
  if (explicit) return slugify(explicit) || `project-${index + 1}`;
  return slugify(project.title) || `project-${index + 1}`;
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

function addMeta(list, label, value) {
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = value;
  list.append(term, description);
}

function externalLink(href, label) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function safeUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(value.trim(), window.location.href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
