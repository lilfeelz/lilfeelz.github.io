# docs.lilfeelz.org reference

## Structure

```
lilfeelz.github.io/
├── index.html              # Shell layout, filter input, table
├── CNAME                   # Custom domain: docs.lilfeelz.org
├── .nojekyll               # Disable Jekyll (pure static)
├── assets/
│   ├── tokens.css          # Org design tokens, vendored
│   ├── style.css           # Layout; colours from tokens.css
│   ├── repos.js            # GitHub API fetch + fuzzy filter + render
│   ├── keyboard-nav.js     # Vim-style h/j/k/l table navigation
│   └── github.svg          # Row icon
├── package.json            # dev tools only: typescript, eslint, prettier
├── jsconfig.json           # Strict JS type checking for assets/*.js
├── test/site.test.js       # Unit tests, run with node --test
└── .github/workflows/ci.yml  # npm run check and lint, plus the prek hooks
```

## Features

### Keyboard Navigation

`keyboard-nav.js` implements Vim-style navigation across the two link columns. The name is the default navigation column.

| Key | Action |
|-----|--------|
| `j` / `ArrowDown` | Next row, wrapping to the first |
| `k` / `ArrowUp` | Previous row, wrapping to the last |
| `h` / `ArrowLeft` | Move to the GitHub icon column |
| `l` / `ArrowRight` | Move to the name column |
| `/` | Focus the filter |
| `Enter` | Open the highlighted cell's link in a new tab |
| `Escape` | Blur a focused input or textarea, or clear the highlight elsewhere |
| Click a row link | Highlight the link's cell |

While an input or textarea has focus, only `Escape` is handled. Shortcuts are ignored when Control or Meta is held.

The `nav-active` class adds a tinted background and outline to the active cell. Navigation scrolls the cell into view smoothly.

### Fuzzy Filter

`repos.js` matches query characters against repo names in order, ignoring case and allowing gaps. `ZM` matches `zmk`, and `cfg` matches the `c`, `f` and `g` in `.config`. A query of `f` matches the `f` in `.config`. `zmt` fails to match `zmk` because `t` is absent.

Filter input at top of page, real-time filtering as you type. Uses `input` event, no debounce.

### Data Source

```js
fetch(`https://api.github.com/users/${user}/repos?sort=full_name&per_page=100&type=owner&page=${page}`)
```

The script requests up to 100 repos per page and stops when a page returns fewer than 100. The owner, docs origin and space-separated list of hidden repo names come from `<body data-user data-docs data-skip>`.

The list excludes forks, archived repos, private repos and names listed in `data-skip`, then sorts the remaining repos by name. The icon always links to GitHub. The name links to GitHub for repos without Pages and to the configured docs origin for repos with Pages, using the URL-encoded repo name as the path. The Pages repo named `<user>.github.io` links to the docs root.

The script renders a cached list from `localStorage` immediately. It fetches when the cache is missing, unreadable or more than an hour old. A failed refresh leaves the existing list visible. With no cached list, HTTP 403 shows a rate-limit message and other failures show a generic load error.

### Style

`assets/style.css` uses the colour and font tokens in `assets/tokens.css` and is shared with docs.melchard.org. The tokens are vendored from the shared org token package. The first line records the source tag checked by the `web-tokens` hook. Update the tokens from the shared package.

## CI/CD

Deployed via GitHub Pages from `main` branch. Push to `main` → auto-deploys to `docs.lilfeelz.org`.

`.github/workflows/ci.yml` runs on pull requests, pushes to `main` and manual dispatch. The shared `JakobMelchard/.github` Node workflow runs `npm run check` (strict type checking for `assets/*.js` and a Prettier check) and `npm run lint` (ESLint). The shared hooks workflow runs prek with tsc, prettier and eslint skipped because the Node job runs them. Both workflows are pinned to v2.3.1.

Run the unit tests with `node --test`.

## Dependencies

None at runtime. No bundler, no build step: vanilla HTML, CSS and JS with JSDoc types. `package.json` holds only the dev tools, pinned and bumped by Renovate.
