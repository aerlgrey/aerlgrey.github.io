// Browser-only editor for data/projects.json and data/about.json. Reads and writes
// both files through the GitHub contents API using a token you provide; nothing
// leaves your browser except GitHub calls.

const API = "https://api.github.com";
const PROJECT_PATH = "data/projects.json";
const ABOUT_PATH = "data/about.json";
const TOKEN_KEY = "portfolioAdminToken";
const REPO_KEY = "portfolioAdminRepo";
const FALLBACK_REPO = "aerlgrey/aerlgrey.github.io";
const DEFAULT_COMMIT = "Update portfolio projects";
const ABOUT_COMMIT = "Update The Person section";

const FILES = {
  projects: { path: PROJECT_PATH, commit: DEFAULT_COMMIT, label: "projects" },
  about: { path: ABOUT_PATH, commit: ABOUT_COMMIT, label: "The Person section" },
};

const $ = (id) => document.getElementById(id);

const nodes = {
  connectPanel: $("connect-panel"),
  connectForm: $("connect-form"),
  connectStatus: $("connect-status"),
  token: $("token"),
  repo: $("repo"),
  editor: $("editor"),
  repoLabel: $("repo-label"),
  branchLabel: $("branch-label"),
  reload: $("reload"),
  signout: $("signout"),

  tabProjects: $("tab-projects"),
  tabAbout: $("tab-about"),
  panelProjects: $("panel-projects"),
  panelAbout: $("panel-about"),

  form: $("project-form"),
  formTitle: $("form-title"),
  formError: $("form-error"),
  editingIndex: $("editing-index"),
  title: $("title"),
  description: $("description"),
  slug: $("slug"),
  overview: $("overview"),
  status: $("status"),
  started: $("started"),
  lastTouched: $("lastTouched"),
  tags: $("tags"),
  url: $("url"),
  repoUrl: $("repo-url"),
  submit: $("submit-project"),
  cancel: $("cancel-edit"),
  list: $("project-admin-list"),
  listEmpty: $("list-empty"),
  count: $("count"),

  aboutForm: $("about-form"),
  aboutLead: $("about-lead"),
  aboutClearLead: $("about-clear-lead"),
  aboutLabelField: $("about-label-field"),
  aboutEntryLabel: $("about-entry-label"),
  aboutEntryText: $("about-entry-text"),
  aboutEntryHint: $("about-entry-hint"),
  aboutFormError: $("about-form-error"),
  aboutSubmit: $("about-submit"),
  aboutAddParagraph: $("about-add-paragraph"),
  aboutAddMargin: $("about-add-margin"),
  aboutCancel: $("about-cancel"),
  aboutParagraphList: $("about-paragraph-list"),
  aboutParagraphEmpty: $("about-paragraph-empty"),
  aboutParagraphCount: $("about-paragraph-count"),
  aboutMarginList: $("about-margin-list"),
  aboutMarginEmpty: $("about-margin-empty"),
  aboutMarginCount: $("about-margin-count"),

  save: $("save"),
  saveStatus: $("save-status"),
  commitMessage: $("commit-message"),
};

const state = {
  token: "",
  repo: "",
  branch: "main",
  active: "projects",

  projects: [],
  projectSha: null,
  projectsDirty: false,
  projectEditing: null,

  about: normalizeAbout({}),
  aboutSha: null,
  aboutDirty: false,
  aboutEditing: null,

  loadErrors: { projects: null, about: null },
  fileStatus: {
    projects: { message: "", kind: "info" },
    about: { message: "", kind: "info" },
  },
  commitMessages: { projects: DEFAULT_COMMIT, about: ABOUT_COMMIT },
};

/* ---- GitHub API ------------------------------------------------------- */

async function api(path, init = {}) {
  const response = await fetch(API + path, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${state.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });

  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const error = new Error(body?.message || `${response.status} ${response.statusText}`);
    error.status = response.status;
    throw error;
  }

  return body;
}

/* ---- Connect ---------------------------------------------------------- */

async function connect(event) {
  event?.preventDefault();

  const token = nodes.token.value.trim();
  const repo = nodes.repo.value.trim();

  if (!token) {
    setStatus(nodes.connectStatus, "Enter a GitHub token to continue.", "error");
    return;
  }

  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    setStatus(nodes.connectStatus, "Repository must look like owner/repo.", "error");
    return;
  }

  state.token = token;
  state.repo = repo;
  setStatus(nodes.connectStatus, "Connecting…", "info");
  const button = nodes.connectForm.querySelector("button[type=submit]");
  button.disabled = true;

  try {
    const repository = await api(`/repos/${repo}`);
    state.branch = repository.default_branch || "main";

    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(REPO_KEY, repo);

    nodes.repoLabel.textContent = repo;
    nodes.branchLabel.textContent = state.branch;
    nodes.connectPanel.hidden = true;
    nodes.editor.hidden = false;
    nodes.commitMessage.value = state.commitMessages[state.active];
    setStatus(nodes.connectStatus, "", "info");

    await loadAll();
  } catch (error) {
    state.token = "";
    setStatus(nodes.connectStatus, connectErrorMessage(error), "error");
  } finally {
    button.disabled = false;
  }
}

function connectErrorMessage(error) {
  if (error.status === 401) {
    return "GitHub rejected that token. Check that it hasn't expired and that it belongs to this account.";
  }
  if (error.status === 403) {
    return "GitHub refused the request — the token may be missing the Contents permission, or you hit a rate limit.";
  }
  if (error.status === 404) {
    return "Repository not found. Check the owner/repo spelling and the token's repository access.";
  }
  return `Could not connect: ${error.message}`;
}

function guessRepo() {
  const stored = localStorage.getItem(REPO_KEY);
  if (stored) return stored;

  const match = location.hostname.match(/^([\w-]+)\.github\.io$/i);
  if (match) return `${match[1]}/${location.hostname}`;

  return FALLBACK_REPO;
}

/* ---- Load and save ---------------------------------------------------- */

async function loadAll() {
  await loadFile("projects");
  await loadFile("about");
  render();
}

async function loadFile(key) {
  const config = FILES[key];
  state.loadErrors[key] = null;
  setFileStatus(key, `Loading ${config.label}…`, "info");

  try {
    const file = await api(
      `/repos/${state.repo}/contents/${config.path}?ref=${encodeURIComponent(state.branch)}`
    );

    if (Array.isArray(file)) {
      throw new Error(`${config.path} is a folder, not a file.`);
    }

    const text = decodeBase64(file.content || "");
    const parsed = text.trim() ? JSON.parse(text) : key === "projects" ? [] : normalizeAbout({});

    if (key === "projects") {
      if (!Array.isArray(parsed)) {
        throw new Error(`${config.path} must contain a JSON array of projects.`);
      }
      state.projects = parsed.map(normalizeProject);
      state.projectSha = file.sha;
      resetForm();
    } else {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${config.path} must contain a JSON object.`);
      }
      state.about = normalizeAbout(parsed);
      state.aboutSha = file.sha;
      nodes.aboutLead.value = state.about.lead;
      resetAboutForm();
    }

    setFileStatus(key, "Loaded from GitHub.", "info");
  } catch (error) {
    if (error.status === 404) {
      // The file doesn't exist yet; the first save will create it.
      if (key === "projects") {
        state.projects = [];
        state.projectSha = null;
        resetForm();
      } else {
        state.about = normalizeAbout({});
        state.aboutSha = null;
        nodes.aboutLead.value = "";
        resetAboutForm();
      }
      setFileStatus(key, `${config.path} doesn't exist yet — saving will create it.`, "info");
    } else {
      state.loadErrors[key] = error instanceof SyntaxError
        ? `Could not parse ${config.path}. Fix the JSON on GitHub before editing here.`
        : `Could not load ${config.label}: ${error.message}`;
      setFileStatus(key, state.loadErrors[key], "error");
    }
  }

  setDirty(key, false);
  render();
}

async function save() {
  const key = state.active;
  if (!isDirty(key) || state.loadErrors[key]) return;

  const config = FILES[key];
  nodes.save.disabled = true;
  setFileStatus(key, "Saving…", "info");

  const payload = {
    message: nodes.commitMessage.value.trim() || config.commit,
    content: encodeBase64(`${JSON.stringify(serialize(key), null, 2)}\n`),
    branch: state.branch,
  };
  const sha = getSha(key);
  if (sha) payload.sha = sha;

  try {
    const result = await api(`/repos/${state.repo}/contents/${config.path}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });

    setSha(key, result.content.sha);
    setDirty(key, false);
    state.commitMessages[key] = config.commit;
    nodes.commitMessage.value = config.commit;
    render();
    setFileStatus(key, "Saved to GitHub. The site updates in about a minute.", "success");
  } catch (error) {
    if (error.status === 409) {
      setFileStatus(
        key,
        "The file changed on GitHub since you loaded it. Click Reload, then make your edits again.",
        "error"
      );
    } else if (error.status === 401 || error.status === 403) {
      setFileStatus(key, "This token can't write to the repository. Check its Contents permission.", "error");
    } else {
      setFileStatus(key, `Save failed: ${error.message}`, "error");
    }
    render();
  }
}

/* ---- Shared state helpers --------------------------------------------- */

function isDirty(key) {
  return key === "projects" ? state.projectsDirty : state.aboutDirty;
}

function setDirty(key, value) {
  if (key === "projects") state.projectsDirty = value;
  else state.aboutDirty = value;
}

function getSha(key) {
  return key === "projects" ? state.projectSha : state.aboutSha;
}

function setSha(key, value) {
  if (key === "projects") state.projectSha = value;
  else state.aboutSha = value;
}

function serialize(key) {
  return key === "projects" ? state.projects : state.about;
}

function setFileStatus(key, message, kind) {
  state.fileStatus[key] = { message, kind };
  if (state.active === key) setStatus(nodes.saveStatus, message, kind);
}

function showActiveStatus() {
  const current = state.fileStatus[state.active];
  setStatus(nodes.saveStatus, current.message, current.kind);
}

function markDirty(key = state.active) {
  setDirty(key, true);
  render();
}

/* ---- Rendering -------------------------------------------------------- */

function render() {
  for (const key of ["projects", "about"]) {
    const active = state.active === key;
    const tab = key === "projects" ? nodes.tabProjects : nodes.tabAbout;
    const panel = key === "projects" ? nodes.panelProjects : nodes.panelAbout;
    tab.classList.toggle("is-active", active);
    tab.classList.toggle("has-changes", isDirty(key));
    tab.setAttribute("aria-selected", String(active));
    panel.hidden = !active;
  }

  renderProjects();
  renderAbout();

  nodes.save.disabled = !isDirty(state.active) || Boolean(state.loadErrors[state.active]);
}

function renderProjects() {
  nodes.list.replaceChildren();
  state.projects.forEach((project, index) => {
    nodes.list.append(buildRow(project, index));
  });

  nodes.count.textContent = state.projects.length === 0 ? "" : `(${state.projects.length})`;
  nodes.listEmpty.hidden = state.projects.length > 0;

  const isEditing = state.projectEditing !== null;
  nodes.formTitle.textContent = isEditing ? "Edit project" : "Add a project";
  nodes.submit.textContent = isEditing ? "Update project" : "Add project";
  nodes.cancel.hidden = !isEditing;
}

function renderAbout() {
  nodes.aboutParagraphList.replaceChildren();
  state.about.paragraphs.forEach((paragraph, index) => {
    nodes.aboutParagraphList.append(buildAboutRow("paragraph", paragraph, index));
  });
  nodes.aboutParagraphCount.textContent = state.about.paragraphs.length === 0
    ? ""
    : `(${state.about.paragraphs.length})`;
  nodes.aboutParagraphEmpty.hidden = state.about.paragraphs.length > 0;

  nodes.aboutMarginList.replaceChildren();
  state.about.marginNotes.forEach((note, index) => {
    nodes.aboutMarginList.append(buildAboutRow("margin", note, index));
  });
  nodes.aboutMarginCount.textContent = state.about.marginNotes.length === 0
    ? ""
    : `(${state.about.marginNotes.length})`;
  nodes.aboutMarginEmpty.hidden = state.about.marginNotes.length > 0;

  const editing = state.aboutEditing;
  const kind = editing?.kind || "paragraph";
  const isNew = !editing || editing.index === null;
  nodes.aboutLabelField.hidden = kind !== "margin";
  nodes.aboutEntryHint.textContent = isNew
    ? kind === "margin" ? "(new margin note)" : "(new paragraph)"
    : kind === "margin" ? "(editing margin note)" : "(editing paragraph)";
  nodes.aboutSubmit.textContent = isNew
    ? kind === "margin" ? "Add margin note" : "Add paragraph"
    : kind === "margin" ? "Update margin note" : "Update paragraph";
  nodes.aboutCancel.hidden = !editing;
}

function buildRow(project, index) {
  const item = document.createElement("li");
  item.className = "admin-item";

  const info = document.createElement("div");
  info.className = "admin-item-main";

  const titleRow = document.createElement("div");
  titleRow.className = "admin-item-title-row";
  const title = document.createElement("strong");
  title.textContent = project.title || "(untitled)";
  titleRow.append(title);

  if (project.status) {
    const stamp = document.createElement("span");
    stamp.className = `admin-stamp admin-stamp-${project.status}`;
    stamp.textContent = project.status;
    titleRow.append(stamp);
  }
  info.append(titleRow);

  if (project.description) {
    const description = document.createElement("p");
    description.textContent = project.description;
    info.append(description);
  }

  if (project.tags.length > 0) {
    const tags = document.createElement("p");
    tags.className = "tags";
    tags.textContent = project.tags.join(" · ");
    info.append(tags);
  }

  if (project.started || project.lastTouched) {
    const meta = document.createElement("p");
    meta.className = "meta-line";
    const parts = [];
    if (project.started) parts.push(`started ${project.started}`);
    if (project.lastTouched) parts.push(`last touched ${project.lastTouched}`);
    meta.textContent = parts.join(" · ");
    info.append(meta);
  }

  const page = document.createElement("p");
  page.className = "meta-line";
  page.textContent = `${project.slug ? `/${project.slug}` : "/auto slug"} · ${
    project.overview ? "overview filed" : "no overview yet"
  }`;
  info.append(page);

  const actions = document.createElement("div");
  actions.className = "admin-item-actions";
  actions.append(
    rowButton("↑", "Move up", "up", index, index === 0),
    rowButton("↓", "Move down", "down", index, index === state.projects.length - 1),
    rowButton("Edit", "Edit project", "edit", index, false),
    rowButton("Delete", "Delete project", "delete", index, false)
  );

  item.append(info, actions);
  return item;
}

function buildAboutRow(kind, item, index) {
  const listItem = document.createElement("li");
  listItem.className = "admin-item";

  const info = document.createElement("div");
  info.className = "admin-item-main";

  const titleRow = document.createElement("div");
  titleRow.className = "admin-item-title-row";
  const title = document.createElement("strong");
  title.textContent = kind === "paragraph"
    ? `Paragraph ${index + 1}`
    : item.label || "(untitled margin note)";
  titleRow.append(title);

  const stamp = document.createElement("span");
  stamp.className = "admin-stamp";
  stamp.textContent = kind === "paragraph" ? "paragraph" : "margin";
  titleRow.append(stamp);
  info.append(titleRow);

  const preview = document.createElement("p");
  preview.textContent = kind === "paragraph" ? item : marginTextLines(item.text).join("\n");
  info.append(preview);

  const actions = document.createElement("div");
  actions.className = "admin-item-actions";
  const last = kind === "paragraph"
    ? state.about.paragraphs.length - 1
    : state.about.marginNotes.length - 1;
  actions.append(
    adminButton("↑", `Move ${kind} up`, "up", index, index === 0, kind),
    adminButton("↓", `Move ${kind} down`, "down", index, index === last, kind),
    adminButton("Edit", `Edit ${kind}`, "edit", index, false, kind),
    adminButton("Delete", `Delete ${kind}`, "delete", index, false, kind)
  );

  listItem.append(info, actions);
  return listItem;
}

function rowButton(label, ariaLabel, action, index, disabled) {
  return adminButton(label, ariaLabel, action, index, disabled, "project");
}

function adminButton(label, ariaLabel, action, index, disabled, kind) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.action = action;
  button.dataset.index = String(index);
  button.dataset.kind = kind;
  button.setAttribute("aria-label", ariaLabel);
  button.disabled = disabled;
  return button;
}

/* ---- Project form ----------------------------------------------------- */

function handleSubmit(event) {
  event.preventDefault();

  const title = nodes.title.value.trim();
  const description = nodes.description.value.trim();

  if (!title) return formError("Give the project a title.");
  if (!description) return formError("Add a one-line description.");

  const liveUrl = nodes.url.value.trim();
  if (liveUrl && !isWebUrl(liveUrl)) {
    return formError("The live URL must start with http:// or https://.");
  }

  const sourceUrl = nodes.repoUrl.value.trim();
  if (sourceUrl && !isWebUrl(sourceUrl)) {
    return formError("The source URL must start with http:// or https://.");
  }

  const status = nodes.status.value.trim().toLowerCase();
  const started = nodes.started.value.trim();
  const lastTouched = nodes.lastTouched.value.trim();

  const update = {
    title,
    description,
    overview: nodes.overview.value.trim(),
    slug: slugify(nodes.slug.value.trim() || title),
    tags: nodes.tags.value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    url: liveUrl,
    repo: sourceUrl,
  };

  if (status) update.status = status;
  else delete update.status;
  if (started) update.started = started;
  else delete update.started;
  if (lastTouched) update.lastTouched = lastTouched;
  else delete update.lastTouched;

  if (state.projectEditing === null) {
    state.projects.push(normalizeProject(update));
  } else {
    const next = { ...state.projects[state.projectEditing], ...update };
    if (!status) delete next.status;
    state.projects[state.projectEditing] = normalizeProject(next);
  }

  markDirty("projects");
  resetForm();
  render();
  nodes.title.focus();
}

function startEditing(index) {
  const project = state.projects[index];
  state.projectEditing = index;
  nodes.editingIndex.value = String(index);
  nodes.title.value = project.title;
  nodes.description.value = project.description;
  nodes.slug.value = project.slug || "";
  nodes.overview.value = project.overview || "";
  nodes.tags.value = project.tags.join(", ");
  nodes.url.value = project.url;
  nodes.repoUrl.value = project.repo;
  nodes.status.value = project.status || "";
  nodes.started.value = project.started || "";
  nodes.lastTouched.value = project.lastTouched || "";
  formError("");
  render();
  nodes.title.focus();
  nodes.form.scrollIntoView({ block: "center", behavior: "smooth" });
}

function resetForm() {
  state.projectEditing = null;
  nodes.form.reset();
  nodes.editingIndex.value = "";
  nodes.status.value = "active";
  nodes.started.value = "";
  nodes.lastTouched.value = "";
  formError("");
}

function formError(message) {
  nodes.formError.textContent = message;
  nodes.formError.dataset.kind = message ? "error" : "info";
}

/* ---- About form ------------------------------------------------------- */

function aboutList(kind) {
  return kind === "paragraph" ? state.about.paragraphs : state.about.marginNotes;
}

function startAboutEditing(kind, index = null) {
  const item = index === null ? null : aboutList(kind)[index];
  state.aboutEditing = { kind, index };

  nodes.aboutEntryText.value = item === null
    ? ""
    : kind === "paragraph" ? item : marginTextLines(item.text).join("\n");
  nodes.aboutEntryLabel.value = item === null || kind !== "margin" ? "" : item.label;
  aboutError("");
  render();
  nodes.aboutEntryText.focus();
  nodes.aboutForm.scrollIntoView({ block: "center", behavior: "smooth" });
}

function handleAboutSubmit(event) {
  event.preventDefault();

  const text = nodes.aboutEntryText.value.trim();
  if (!text) {
    aboutError("Add some text first.");
    return;
  }

  const editing = state.aboutEditing;
  const kind = editing?.kind || "paragraph";
  const value = kind === "margin"
    ? { label: nodes.aboutEntryLabel.value.trim(), text: normalizeMarginText(text.split(/\r?\n/)) }
    : text;
  const list = aboutList(kind);

  if (editing && editing.index !== null && list[editing.index]) {
    list[editing.index] = value;
  } else {
    list.push(value);
  }

  markDirty("about");
  resetAboutForm();
  render();
  nodes.aboutEntryText.focus();
}

function resetAboutForm() {
  state.aboutEditing = null;
  nodes.aboutEntryText.value = "";
  nodes.aboutEntryLabel.value = "";
  aboutError("");
}

function aboutError(message) {
  nodes.aboutFormError.textContent = message;
  nodes.aboutFormError.dataset.kind = message ? "error" : "info";
}

/* ---- List actions ------------------------------------------------------ */

function handleListClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;

  const index = Number(button.dataset.index);
  const kind = button.dataset.kind || "project";

  if (kind === "project") {
    handleProjectAction(index, button.dataset.action);
  } else {
    handleAboutAction(kind, index, button.dataset.action);
  }
}

function handleProjectAction(index, action) {
  const project = state.projects[index];
  if (!project) return;

  switch (action) {
    case "edit":
      startEditing(index);
      break;
    case "delete":
      if (!confirm(`Delete “${project.title || "untitled"}”?`)) return;
      state.projects.splice(index, 1);
      if (state.projectEditing === index) resetForm();
      else if (state.projectEditing !== null && state.projectEditing > index) state.projectEditing -= 1;
      markDirty("projects");
      break;
    case "up":
      if (index === 0) return;
      [state.projects[index - 1], state.projects[index]] = [
        state.projects[index],
        state.projects[index - 1],
      ];
      if (state.projectEditing === index) state.projectEditing -= 1;
      else if (state.projectEditing === index - 1) state.projectEditing += 1;
      markDirty("projects");
      break;
    case "down":
      if (index === state.projects.length - 1) return;
      [state.projects[index + 1], state.projects[index]] = [
        state.projects[index],
        state.projects[index + 1],
      ];
      if (state.projectEditing === index) state.projectEditing += 1;
      else if (state.projectEditing === index + 1) state.projectEditing -= 1;
      markDirty("projects");
      break;
  }
}

function handleAboutAction(kind, index, action) {
  const list = aboutList(kind);
  const item = list[index];
  if (!item) return;

  const name = kind === "paragraph" ? `paragraph ${index + 1}` : item.label || "margin note";

  switch (action) {
    case "edit":
      startAboutEditing(kind, index);
      break;
    case "delete":
      if (!confirm(`Delete ${name}?`)) return;
      list.splice(index, 1);
      if (state.aboutEditing?.kind === kind) {
        if (state.aboutEditing.index === index) resetAboutForm();
        else if (state.aboutEditing.index !== null && state.aboutEditing.index > index) {
          state.aboutEditing.index -= 1;
        }
      }
      markDirty("about");
      break;
    case "up":
      if (index === 0) return;
      [list[index - 1], list[index]] = [list[index], list[index - 1]];
      if (state.aboutEditing?.kind === kind) {
        if (state.aboutEditing.index === index) state.aboutEditing.index -= 1;
        else if (state.aboutEditing.index === index - 1) state.aboutEditing.index += 1;
      }
      markDirty("about");
      break;
    case "down":
      if (index === list.length - 1) return;
      [list[index + 1], list[index]] = [list[index], list[index + 1]];
      if (state.aboutEditing?.kind === kind) {
        if (state.aboutEditing.index === index) state.aboutEditing.index += 1;
        else if (state.aboutEditing.index === index + 1) state.aboutEditing.index -= 1;
      }
      markDirty("about");
      break;
  }
}

/* ---- Utilities -------------------------------------------------------- */

function normalizeProject(value) {
  const project = value && typeof value === "object" ? value : {};
  const normalized = {
    ...project,
    title: String(project.title ?? "").trim(),
    description: String(project.description ?? "").trim(),
    overview: String(project.overview ?? "").trim(),
    tags: Array.isArray(project.tags)
      ? project.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : [],
    url: String(project.url ?? "").trim(),
    repo: String(project.repo ?? "").trim(),
  };
  const slug = slugify(String(project.slug ?? "").trim() || normalized.title);
  if (slug) normalized.slug = slug;
  else delete normalized.slug;
  const status = String(project.status ?? "").trim().toLowerCase();
  if (status) normalized.status = status;
  else delete normalized.status;
  const started = String(project.started ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(started)) normalized.started = started;
  else delete normalized.started;
  const lastTouched = String(project.lastTouched ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(lastTouched)) normalized.lastTouched = lastTouched;
  else delete normalized.lastTouched;
  return normalized;
}

function normalizeMarginText(value) {
  if (Array.isArray(value)) {
    const lines = value.map((line) => String(line).trim()).filter(Boolean);
    if (lines.length > 1) return lines;
    return lines[0] || "";
  }
  return String(value ?? "").trim();
}

function marginTextLines(value) {
  if (Array.isArray(value)) return value.map((line) => String(line).trim()).filter(Boolean);
  const text = String(value ?? "").trim();
  return text ? [text] : [];
}

function normalizeAbout(value) {
  const about = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    lead: String(about.lead ?? "").trim(),
    paragraphs: Array.isArray(about.paragraphs)
      ? about.paragraphs.map((text) => String(text).trim()).filter(Boolean)
      : [],
    marginNotes: Array.isArray(about.marginNotes)
      ? about.marginNotes
        .map((note) => {
          const value = note && typeof note === "object" ? note : {};
          return {
            label: String(value.label ?? "").trim(),
            text: normalizeMarginText(value.text),
          };
        })
        .filter((note) => note.label || marginTextLines(note.text).length > 0)
      : [],
  };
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

function isWebUrl(value) {  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value) {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function setStatus(node, message, kind) {
  node.textContent = message;
  if (kind) node.dataset.kind = kind;
  else delete node.dataset.kind;
}

/* ---- Events ----------------------------------------------------------- */

nodes.connectForm.addEventListener("submit", connect);
nodes.form.addEventListener("submit", handleSubmit);
nodes.list.addEventListener("click", handleListClick);
nodes.cancel.addEventListener("click", () => {
  resetForm();
  render();
});

nodes.aboutForm.addEventListener("submit", handleAboutSubmit);
nodes.aboutParagraphList.addEventListener("click", handleListClick);
nodes.aboutMarginList.addEventListener("click", handleListClick);
nodes.aboutAddParagraph.addEventListener("click", () => startAboutEditing("paragraph"));
nodes.aboutAddMargin.addEventListener("click", () => startAboutEditing("margin"));
nodes.aboutCancel.addEventListener("click", () => {
  resetAboutForm();
  render();
});
nodes.aboutClearLead.addEventListener("click", () => {
  if (!state.about.lead) return;
  nodes.aboutLead.value = "";
  state.about.lead = "";
  markDirty("about");
});
nodes.aboutLead.addEventListener("input", () => {
  const next = nodes.aboutLead.value;
  if (next === state.about.lead) return;
  state.about.lead = next;
  markDirty("about");
});

nodes.tabProjects.addEventListener("click", () => setActiveTab("projects"));
nodes.tabAbout.addEventListener("click", () => setActiveTab("about"));

function setActiveTab(key) {
  if (!FILES[key] || state.active === key) return;
  state.commitMessages[state.active] = nodes.commitMessage.value;
  state.active = key;
  nodes.commitMessage.value = state.commitMessages[key];
  render();
  showActiveStatus();
}

nodes.save.addEventListener("click", save);

nodes.reload.addEventListener("click", () => {
  if ((state.projectsDirty || state.aboutDirty) &&
      !confirm("Discard unsaved changes and reload both files from GitHub?")) return;
  loadAll();
});

nodes.signout.addEventListener("click", () => {
  if ((state.projectsDirty || state.aboutDirty) &&
      !confirm("You have unsaved changes. Sign out anyway?")) return;

  localStorage.removeItem(TOKEN_KEY);
  state.token = "";
  state.projects = [];
  state.about = normalizeAbout({});
  state.projectsDirty = false;
  state.aboutDirty = false;
  state.projectEditing = null;
  state.aboutEditing = null;
  state.projectSha = null;
  state.aboutSha = null;
  state.loadErrors = { projects: null, about: null };
  state.fileStatus = {
    projects: { message: "", kind: "info" },
    about: { message: "", kind: "info" },
  };
  state.commitMessages = { projects: DEFAULT_COMMIT, about: ABOUT_COMMIT };
  state.active = "projects";
  state.repo = "";

  nodes.token.value = "";
  nodes.commitMessage.value = DEFAULT_COMMIT;
  nodes.aboutLead.value = "";
  resetForm();
  resetAboutForm();
  render();
  nodes.editor.hidden = true;
  nodes.connectPanel.hidden = false;
  setStatus(nodes.connectStatus, "Signed out. Your token was removed from this browser.", "info");
  setStatus(nodes.saveStatus, "", "info");
});

window.addEventListener("beforeunload", (event) => {
  if (!state.projectsDirty && !state.aboutDirty) return;
  event.preventDefault();
  event.returnValue = "";
});

/* ---- Start ------------------------------------------------------------ */

nodes.repo.value = guessRepo();
nodes.commitMessage.value = state.commitMessages[state.active];
render();

const savedToken = localStorage.getItem(TOKEN_KEY);
if (savedToken) {
  nodes.token.value = savedToken;
  connect();
}
