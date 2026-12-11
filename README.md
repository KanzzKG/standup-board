# Standup Board

Hands-on project from the Hard Skills Workshops (10–11 December).
A one-page board for daily standups: who is working on what, what is blocked, and what is finished — backed by a small REST API.

- **Frontend:** plain HTML, CSS and JavaScript, no framework and no build step.
- **Backend:** Node.js `node:http` only, no npm dependencies.
- **Deployment:** the API also serves the frontend, so one service covers the whole project.

## Run it locally

Requires Node.js 18 or newer.

```bash
git clone https://github.com/KanzzKG/standup-board.git
cd standup-board
cp backend/data.sample.json backend/data.json
npm start
```

Open http://localhost:3000 — the line above the title should read `api connected`.

Opened straight from disk (`frontend/index.html`), the page still works and keeps updates in the browser.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | service check |
| GET | `/api/items` | all updates; `?owner=Aidai` or `?state=blocked` filter |
| GET | `/api/summary` | counts per state |
| POST | `/api/items` | post an update |
| PATCH | `/api/items/:id` | change the state |
| DELETE | `/api/items/:id` | remove an update |

```bash
curl http://localhost:3000/api/summary

curl -X POST http://localhost:3000/api/items \
  -H 'Content-Type: application/json' \
  -d '{"owner":"Nurai","text":"Drafted the sprint plan","state":"today"}'

curl "http://localhost:3000/api/items?state=blocked"
```

A blocked update without a reason is rejected, which keeps the board honest:

```bash
curl -X POST http://localhost:3000/api/items \
  -H 'Content-Type: application/json' \
  -d '{"owner":"X","text":"y","state":"blocked"}'
# {"errors":["a blocked update needs a blocker"]}
```

## Deploy

Two workflows run on every push to `main`:

- `.github/workflows/deploy-pages.yml` publishes `frontend/` to GitHub Pages.
- `.github/workflows/api-check.yml` boots the API and calls every endpoint, so the log shows the requests and responses.

Pages is set to **Settings → Pages → Source → GitHub Actions**, and the site lives at https://kanzzkg.github.io/standup-board/.

GitHub Pages serves static files, so the published page runs without the API. For the API as well, any host that runs Node works (`npm start`, port from `process.env.PORT`).

## Project structure

```
frontend/   index.html, styles.css, app.js
backend/    server.js, data.sample.json
.github/workflows/   deploy-pages.yml, api-check.yml
package.json
```
