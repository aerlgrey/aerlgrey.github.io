// Browser-only project editor. Reads and writes data/projects.json through the GitHub
// contents API using a token you provide; nothing leaves your browser except GitHub calls.

const API = "https://api.github.com";
const FILE_PATH = "data/projects.json";
const TOKEN_KEY = "portfolioAdminToken";
const REPO_KEY = "portfolioAdminRepo";
const FALLBACK_REPO = "aerlgrey/aerlgrey.github.io";
const DEFAULT_COMMIT = "Update portfolio projects";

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
  form: $("project-form"),
  formTitle: $("form-title"),
  formError: $("form-error"),
  editingIndex: $("editing-index"),
  title: $("title"),
  description: $("description"),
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
  save: $("save"),
  saveStatus: $("save-status"),
  commitMessage: $("commit-message"),
};

const state = {
  token: "",
  repo: "",
  branch: "main",
  sha: null,
  projects: [],
  dirty: false,
  editing: null,
  loadError: null,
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
  setStatus(nodes.connectStatus, "Connectingâ€¦", "info");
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
    nodes.commitMessage.value = DEFAULT_COMMIT;
    setStatus(nodes.connectStatus, "", "info");

    await loadProjects();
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
    return "GitHub refused the request â€” the token may be missing the Contents permission, or you hit a rate limit.";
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

async function loadProjects() {
  state.loadError = null;
  setStatus(nodes.saveStatus, "Loading projectsâ€¦", "info");

  try {
    const file = await api(
      `/repos/${state.repo}/contents/${FILE_PATH}?ref=${encodeURIComponent(state.branch)}`
    );

    if (Array.isArray(file)) {
      throw new Error(`${FILE_PATH} is a folder, not a file.`);
    }

    const text = decodeBase64(file.content || "");
    const parsed = text.trim() ? JSON.parse(text) : [];

    if (!Array.isArray(parsed)) {
      throw new Error(`${FILE_PATH} must contain a JSON array of projects.`);
    }

    state.projects = parsed.map(normalizeProject);
    state.sha = file.sha;
    setStatus(nodes.saveStatus, "Loaded from GitHub.", "info");
  } catch (error) {
    if (error.status === 404) {
      // The file doesn't exist yet; the first save will create it.
      state.projects = [];
      state.sha = null;
      setStatus(
        nodes.saveStatus,
        `${FILE_PATH} doesn't exist yet â€” saving will create it.`,
        "info"
      );
    } else {
      state.loadError = error instanceof SyntaxError
        ? `Could not parse ${FILE_PATH}. Fix the JSON on GitHub before editing here.`
        : `Could not load projects: ${error.message}`;
      setStatus(nodes.saveStatus, state.loadError, "error");
    }
  }

  state.dirty = false;
  state.editing = null;
  resetForm();
  render();
}

async function save() {
  if (!state.dirty || state.loadError) return;

  nodes.save.disabled = true;
  setStatus(nodes.saveStatus, "Savingâ€¦", "info");

  const payload = {
    message: nodes.commitMessage.value.trim() || DEFAULT_COMMIT,
    content: encodeBase64(`${JSON.stringify(state.projects, null, 2)}\n`),
    branch: state.branch,
  };
  if (state.sha) payload.sha = state.sha;

  try {
    const result = await api(`/repos/${state.repo}/contents/${FILE_PATH}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });

    state.sha = result.content.sha;
    state.dirty = false;
    nodes.commitMessage.value = DEFAULT_COMMIT;
    render();
    setStatus(nodes.saveStatus, "Saved to GitHub. The site updates in about a minute.", "success");
  } catch (error) {
    if (error.status === 409) {
      setStatus(
        nodes.saveStatus,
        "The file changed on GitHub since you loaded it. Click Reload, then make your edits again.",
        "error"
      );
    } else if (error.status === 401 || error.status === 403) {
      setStatus(nodes.saveStatus, "This token can't write to the repository. Check its Contents permission.", "error");
    } else {
      setStatus(nodes.saveStatus, `Save failed: ${error.message}`, "error");
    }
    render();
  }
}

/* ---- Rendering -------------------------------------------------------- */

function render() {
  nodes.list.replaceChildren();
  state.projects.forEach((project, index) => {
    nodes.list.append(buildRow(project, index));
  });

  nodes.count.textContent = state.projects.length === 0 ? "" : `(${state.projects.length})`;
  nodes.listEmpty.hidden = state.projects.length > 0;
  nodes.save.disabled = !state.dirty || Boolean(state.loadError);

  const isEditing = state.editing !== null;
  nodes.formTitle.textContent = isEditing ? "Edit project" : "Add a project";
  nodes.submit.textContent = isEditing ? "Update project" : "Add project";
  nodes.cancel.hidden = !isEditing;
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
    tags.textContent = project.tags.join(" \u00B7 ");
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
  const actions = document.createElement("div");
  actions.className = "admin-item-actions";
  actions.append(
    rowButton("â†‘", "Move up", "up", index, index === 0),
    rowButton("â†“", "Move down", "down", index, index === state.projects.length - 1),
    rowButton("Edit", "Edit project", "edit", index, false),
    rowButton("Delete", "Delete project", "delete", index, false)
  );

  item.append(info, actions);
  return item;
}

function rowButton(label, ariaLabel, action, index, disabled) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.action = action;
  button.dataset.index = String(index);
  button.setAttribute("aria-label", `${ariaLabel}: ${state.projects[index].title || "untitled"}`);
  button.disabled = disabled;
  return button;
}

/* ---- Form ------------------------------------------------------------- */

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

  if (state.editing === null) {
    state.projects.push(normalizeProject(update));
  } else {
    const next = { ...state.projects[state.editing], ...update };
    if (!status) delete next.status;
    state.projects[state.editing] = normalizeProject(next);
  }

  markDirty();
  resetForm();
  render();
  nodes.title.focus();
}

function startEditing(index) {
  const project = state.projects[index];
  state.editing = index;
  nodes.editingIndex.value = String(index);
  nodes.title.value = project.title;
  nodes.description.value = project.description;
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
  state.editing = null;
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

/* ---- List actions ----------------------------------------------------- */

function handleListClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;

  const index = Number(button.dataset.index);
  const project = state.projects[index];

  switch (button.dataset.action) {
    case "edit":
      startEditing(index);
      break;
    case "delete":
      if (!confirm(`Delete â€œ${project.title || "untitled"}â€?`)) return;
      state.projects.splice(index, 1);
      if (state.editing === index) resetForm();
      else if (state.editing !== null && state.editing > index) state.editing -= 1;
      markDirty();
      render();
      break;
    case "up":
      if (index === 0) return;
      [state.projects[index - 1], state.projects[index]] = [
        state.projects[index],
        state.projects[index - 1],
      ];
      if (state.editing === index) state.editing -= 1;
      else if (state.editing === index - 1) state.editing += 1;
      markDirty();
      render();
      break;
    case "down":
      if (index === state.projects.length - 1) return;
      [state.projects[index + 1], state.projects[index]] = [
        state.projects[index],
        state.projects[index + 1],
      ];
      if (state.editing === index) state.editing += 1;
      else if (state.editing === index + 1) state.editing -= 1;
      markDirty();
      render();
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
    tags: Array.isArray(project.tags)
      ? project.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : [],
    url: String(project.url ?? "").trim(),
    repo: String(project.repo ?? "").trim(),
  };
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

function isWebUrl(value) {
  try {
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

function markDirty() {
  state.dirty = true;
  render();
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
nodes.save.addEventListener("click", save);

nodes.reload.addEventListener("click", () => {
  if (state.dirty && !confirm("Discard unsaved changes and reload from GitHub?")) return;
  loadProjects();
});

nodes.signout.addEventListener("click", () => {
  if (state.dirty && !confirm("You have unsaved changes. Sign out anyway?")) return;
  localStorage.removeItem(TOKEN_KEY);
  state.token = "";
  state.projects = [];
  state.dirty = false;
  state.editing = null;
  state.sha = null;
  nodes.token.value = "";
  nodes.editor.hidden = true;
  nodes.connectPanel.hidden = false;
  setStatus(nodes.connectStatus, "Signed out. Your token was removed from this browser.", "info");
  setStatus(nodes.saveStatus, "", "info");
});

window.addEventListener("beforeunload", (event) => {
  if (!state.dirty) return;
  event.preventDefault();
  event.returnValue = "";
});

/* ---- Start ------------------------------------------------------------ */

nodes.repo.value = guessRepo();

const savedToken = localStorage.getItem(TOKEN_KEY);
if (savedToken) {
  nodes.token.value = savedToken;
  connect();
}


