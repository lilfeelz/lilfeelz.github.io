# lilfeelz.github.io

- Vanilla HTML, CSS and JS with JSDoc types; no runtime dependencies, no bundler. `package.json` holds dev tools only.
- `assets/tokens.css` is vendored from `@jakobmelchard/web`; its first line names the tag and the `web-tokens` hook checks it. Never edit it by hand.
- `assets/style.css` uses only the token custom properties and is shared with docs.melchard.org.
- Owner, docs origin and hidden repos come from `<body data-user data-docs data-skip>` in `index.html`.
- Run `npm run check` and `npm run lint` before pushing.
