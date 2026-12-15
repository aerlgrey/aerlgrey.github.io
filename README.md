# aerlgrey.github.io

My very own portfolio website.

A bare-bones, zero-dependency static site. No build step, no framework — just
HTML, CSS, and a little JavaScript. Projects and the About copy are stored in
JSON files and editable from a browser-only admin page.

## Structure

```
.
├── index.html          # Homepage: hero, about, projects, contact
├── project.html        # A single project case file (reads ?slug=)
├── styles.css          # Design tokens, layout, light/dark theme
├── main.js             # Renders project cards and About copy from JSON
├── project.js          # Renders one project page from the same JSON
├── data/
│   ├── projects.json   # The only place projects live
│   └── about.json      # Lead, paragraphs, and margin notes for "The person"
├── admin/
│   ├── index.html      # Token-protected editor for both JSON files
│   ├── admin.css
│   └── admin.js
├── robots.txt          # Keeps /admin/ out of search engines
├── LICENSE
└── README.md
```

## Adding a project

There are two ways, both safe to use.

### 1. The admin page (no code)

Visit `https://aerlgrey.github.io/admin/` and connect with a GitHub token.

1. Open GitHub → **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**.
2. Set **Repository access** to *Only select repositories* →
   `aerlgrey.github.io`.
3. Under **Repository permissions**, set **Contents** to **Read and write**.
4. Copy the token, paste it into the admin page, and click **Connect**.

From there you can add, edit, reorder, and delete projects. Each project has a
**Slug** (its case-file address) and an **Overview** (the full write-up on its
own page); leave the slug blank and it is generated from the title. Switch to
the **The person** tab to change the lead paragraph, body paragraphs, and margin
notes that appear in the About section. Nothing is published until you click
**Save changes**, which commits to the repository directly from your browser.
The live site picks it up within about a minute.

Notes:

- The admin page is public, but it cannot do anything without your token. Your
  token is stored in that browser's local storage and can be removed with
  **Sign out**. Scope it to this one repository and revoke it on GitHub if you
  ever suspect it leaked.
- Each session loads the file from GitHub first, so if you edit on two devices
  at once, reload before saving.

### 2. Edit the data file by hand

Add an object to the array in `data/projects.json`:

```json
{
  "title": "Project name",
  "slug": "project-name",
  "description": "One line about what it does.",
  "overview": "The longer write-up.\n\nA blank line starts a new paragraph.",
  "tags": ["TypeScript", "Node.js"],
  "url": "https://example.com",
  "repo": "https://github.com/you/project"
}
```

`slug`, `url`, `repo`, and `overview` are optional; `tags` may be empty.
`overview` feeds the project's own page at `project.html?slug=project-name`.
`status` drives the stamp, the ongoing/completed widgets, and can be `active`,
`reopened`, `dormant`, `idea`, `completed`, `archived`, or `abandoned`. Order in
the file is the order on the page. Then commit and push.

## Local preview

The page loads its projects with `fetch`, so it needs to be served over HTTP
(opening `index.html` directly with `file://` will show a load error).

```sh
python -m http.server 8000
```

Then visit:

- Site — <http://localhost:8000>
- Admin — <http://localhost:8000/admin/>

## Customizing

- **Name, hero, links** — edit `index.html`. The About copy lives in
  `data/about.json` and can be changed in `/admin/`.
- **Theme** — tweak the CSS custom properties at the top of `styles.css`.
  Colors are defined for light mode and overridden inside
  `@media (prefers-color-scheme: dark)`.
- **Page title / SEO** — update `<title>` and `<meta name="description">` in
  the `<head>` of `index.html`.
- **Admin default repository** — if you rename the repo or use a custom
  domain, update `FALLBACK_REPO` in `admin/admin.js`.

## Deploying

This repo is named `aerlgrey.github.io`, so GitHub Pages serves it at
`https://aerlgrey.github.io` directly from the default branch. Push to that
branch and the site goes live — no workflow or configuration needed.

## Project data and indexing

Cards and case files are rendered in the browser, so project names are not in
the raw HTML. Search engines that execute JavaScript will still see them. If
you ever need project pages indexed perfectly, the data file makes it easy to
add a build step that pre-renders them.
