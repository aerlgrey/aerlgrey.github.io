// Render the project list from data/projects.json and keep the footer year current.

const list = document.getElementById("project-list");
const year = document.getElementById("year");

if (year) {
  year.textContent = new Date().getFullYear();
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

    if (projects.length === 0) {
      list.replaceChildren(note("No projects yet — check back soon."));
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const project of projects) {
      fragment.append(createCard(project));
    }
    list.replaceChildren(fragment);
  } catch (error) {
    console.error("Could not load projects:", error);
    list.replaceChildren(
      note("Projects could not be loaded. If you're viewing this file directly, serve the folder over HTTP (see README).")
    );
  }
}

function createCard(project) {
  const item = document.createElement("li");
  item.className = "card";

  const title = typeof project.title === "string" ? project.title.trim() : "";
  const description = typeof project.description === "string" ? project.description.trim() : "";
  const tags = Array.isArray(project.tags)
    ? project.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : [];

  const liveUrl = safeUrl(project.url);
  const repoUrl = safeUrl(project.repo);

  const heading = document.createElement("h3");
  const primaryUrl = liveUrl || repoUrl;
  if (primaryUrl) {
    heading.append(externalLink(primaryUrl, title || "Untitled project"));
  } else {
    heading.textContent = title || "Untitled project";
  }
  item.append(heading);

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
