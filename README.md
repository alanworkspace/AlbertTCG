# Geography: FBQ Revision — GitHub Pages build

This folder is a self-contained static version of **Geography: FBQ Revision**. It has no build step or server-side runtime. It keeps the three topic quizzes (9, 16 and 10 questions), the 35-question Final Test, review explanations, topic score bars, the study notes, six complete fieldwork tool cards, and the supplied lesson videos.

## GitHub Pages setup

1. Create or choose a GitHub repository for the site. This build was prepared separately; it has not been pushed or published.
2. Unzip the source archive and put the **contents** of `fieldnotes-geography-github-pages/` at the repository root. Make sure `index.html` is directly in that root beside `app.js`, `styles.css`, `assets/`, and `.nojekyll`.
3. Commit the files to the branch you want to publish (commonly `main`).
4. In the repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select the branch (for example `main`) and folder **/(root)**, then save.
5. Open the URL GitHub Pages displays after deployment. A project site such as `https://OWNER.github.io/REPOSITORY/` is supported: all local CSS, JavaScript, image, and video URLs are relative, so they work beneath the repository subpath.

There is no package installation or compile step. To test locally, run `python3 -m http.server 8080` from this folder and open `http://localhost:8080`.

## What works here

- All lessons and included media are served as static files.
- The quiz bank is bundled in `app.js`; no question API is needed.
- Completed quiz scores and review summaries are saved in the current browser's local storage on this device. The weekly progress panel and local report preview use that history.

Local progress is not an account and is not sent to a server or synced between browsers or devices. Clearing this site's browser storage deletes the saved history. Private browsing or browser storage restrictions may prevent progress from being saved.

## Features that require the separate Cloudflare backend

GitHub Pages serves static files only. It cannot run Cloudflare Pages Functions, a D1 database, or a scheduled Worker. Consequently this build does **not** provide server-side/shared progress, email-address collection, consent and confirmation handling, unsubscribe processing, or scheduled weekly report delivery. The on-page email notice describes this limitation; the report panel is a local preview only.

The existing Cloudflare project at `/workspace/fieldnotes-geography` remains unchanged. Use that project when you need its API, D1-backed progress and weekly-email workflow. Its mail provider, sender domain, database and deployment settings must be configured separately before those services can operate.

## Files

- `index.html` — complete English student page
- `app.js` — bundled question bank, quizzes, review and browser-local progress
- `styles.css` — responsive site styling
- `assets/` — logos, illustrations and lesson videos
- `.nojekyll` — tells GitHub Pages to serve the folder as plain static files
