# Contributing to BaseStack

Welcome! If you're new to GitHub or coding, don't worry — these simple rules keep `main` safe and make it almost impossible to break anything permanently.

## The 4 Golden Rules

1. **Never push directly to `main`.** Always create a new branch for your change (e.g. `fix/button-text` or `feat/new-page`).
2. **Never commit secrets or local data.** Leave `.env.local`, `data/.secret`, `data/*.db`, and `uploads/` out of Git (`.gitignore` already hides them, and CI double-checks this automatically).
3. **Open a Pull Request (PR)** and wait for the **green checkmark** from **CI** before merging.
4. **If something goes red**, click **Details** next to the failing check — don't merge until it's green, or ask `@mwbreur` for help.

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

Need help? Ask in [Discussions → Q&A](https://github.com/mwbreur/basestack/discussions/categories/q-a).

