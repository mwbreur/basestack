# Contributing to BaseStack

Welcome! If you're new to GitHub or coding, don't worry — these simple rules keep `main` safe and make it almost impossible to break anything permanently.

## The 4 Golden Rules

1. **Never push directly to `main`.** Always create a new branch for your change (e.g. `fix/button-text` or `feat/new-page`).
2. **Never commit secrets or local data.** Leave any `.env*` file (except `.env.example`), `data/.secret`, `data/*.db`, and `uploads/` out of Git (`.gitignore` already hides them, and CI double-checks this automatically).
3. **Open a Pull Request (PR)** and wait for the **green checkmark** from **CI** before merging.
4. **If something goes red**, click **Details** next to the failing check — don't merge until it's green, or ask `@mwbreur` for help.

## Getting set up

You need Node.js 22, 24, or 26 (CI tests all three; `better-sqlite3`
requires Node >= 22):

```bash
git clone https://github.com/mwbreur/basestack.git
cd basestack
npm ci
npm run seed   # demo data + owner account `eigenaar` (random password)
npm run dev    # http://localhost:3000
```

See [INSTALL.md](./INSTALL.md) for the full first-run walkthrough.

## Step-by-step workflow

```bash
# 1. Start from the latest main
git checkout main
git pull

# 2. Create your own branch
git checkout -b feat/my-change

# 3. Make your edits, then test locally
npm test

# 4. Commit and push your branch
git add .
git commit -m "feat: describe what you changed"
git push -u origin feat/my-change
```

Then open GitHub → click **Compare & pull request** → fill out the short checklist → wait for green **CI** → ask `@mwbreur` to review before merging.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Local preview at `http://localhost:3000` (auto-reloads on save) |
| `npm run typecheck` | Fast TypeScript check (no build needed) |
| `npm test` | Full safety check: type-check + production build + all 57 regression tests + backup/restore check |
| `npm run seed` | Adds demo data and the owner account `eigenaar` (random password — set your own with `node scripts/setpassword.mjs eigenaar '<password>'`; there is no default password) |

## Where to ask, and what to expect

- **Questions and ideas:** [Discussions](https://github.com/mwbreur/basestack/discussions)
  (Q&A for help, Ideas for suggestions, Show and tell for your setup).
- **Bugs:** open an issue with the bug-report template — include your
  BaseStack version and how you run it (Docker, Node, reverse proxy).
- **Security problems:** never a public issue — follow
  [SECURITY.md](./SECURITY.md).
- **Notable changes:** add a line under `[Unreleased]` in
  [CHANGELOG.md](./CHANGELOG.md) in the same PR.
- **Style:** there is no separate formatter/linter script; `npm run typecheck`
  plus the regression suites are the gate. Match the surrounding code and
  use the design tokens described in [plan.md](./plan.md) instead of literal
  colors/spacing in UI work.

BaseStack is a hobby project maintained in spare time, so review can take a
few days — small, focused PRs with green CI get looked at first. By taking
part you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).

