# aerlgrey.github.io

My very own portfolio website.

A bare-bones, zero-dependency static site. No build step, no framework — just
HTML, CSS, and a few lines of JavaScript.

## Structure

```
.
├── index.html    # Single-page site: hero, about, projects, contact
├── styles.css    # Design tokens, layout, light/dark theme
├── main.js       # Updates the footer year
├── LICENSE
└── README.md
```

## Local preview

Open `index.html` in a browser, or serve the folder:

```sh
python -m http.server 8000
```

Then visit <http://localhost:8000>.

## Customizing

- **Name, bio, links** — edit `index.html`. Replace every `Your Name`,
  `you@example.com`, and `your-username` placeholder.
- **Projects** — duplicate a `<li class="card">` block inside `#projects`.
- **Theme** — tweak the CSS custom properties at the top of `styles.css`.
  Colors are defined for light mode and overridden inside
  `@media (prefers-color-scheme: dark)`.
- **Page title / SEO** — update `<title>` and `<meta name="description">` in
  the `<head>` of `index.html`.

## Deploying

This repo is named `aerlgrey.github.io`, so GitHub Pages serves it at
`https://aerlgrey.github.io` directly from the default branch. Push to that
branch and the site goes live — no workflow or configuration needed.
