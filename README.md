# docs.lilfeelz.org

A filterable list of the public `lilfeelz` repos, linking to each repo's docs where it has
them. Static HTML, CSS and JS, no build step; the list comes live from the GitHub API.

## Preview

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. Pushing to `main` deploys it through GitHub Pages.

## Keys

- `/` focuses the filter, Escape leaves it
- `j` `k` or up/down arrows move between rows, `h` `l` or left/right arrows between columns
- Enter opens the link

## Checks

```sh
npm ci
npm run check   # tsc on the JSDoc types, prettier
npm run lint    # eslint
```

## Reference

[docs/reference.md](docs/reference.md): file structure, features, data sources, caching, CI/CD and dependencies.
