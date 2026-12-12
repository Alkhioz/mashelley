# Mashelley — Cohesive Novel Storyteller

A deterministic-first AI novel writing studio and reading portal built with **Go + SQLite** (`CGO_ENABLED=0` distroless) and **React + TypeScript + TanStack Router + TanStack Query + Tailwind CSS** (`scratch` container with `dist/` + static server).

## Architecture

- **Backend (`backend/`)**:
  - Pure-Go SQLite (`modernc.org/sqlite`) with WAL mode, FTS5 full-text memory search, and cosine-similarity vector embeddings stored in SQLite.
  - Argon2id password hashing and HTTP-only cookie sessions. No public self-registration endpoint; admins provision `reader`, `writer`, and `admin` accounts.
  - Role enforcement:
    - `reader`: views current works, approved chapter index, and approved chapters only. Blocked (`403`) from drafts and all LLM endpoints.
    - `writer`: manages works, Story Bible (structured character sheets, objects & character inventories, locations, mythology & folklore, timeline events, seed generator), drafts, LLM harness, and model configurations; approves chapters to publish them to the reader index.
    - `admin`: all writer capabilities plus user provisioning and role management.
  - Multi-model OpenAI-compatible / OpenRouter harness (`beat_planner`, `prose_drafter`, `validator`, `summarizer`, `editor_critique`, `embeddings`) with per-role `force_json` toggle and embedded **Novel Storyteller** anti-slop rules (including Spanish `es` Latin American *raya* `—` enforcement).
  - Deterministic Go validator checking Story Bible entity existence, character/object status conflicts, and prose typography.

- **Frontend (`frontend/`)**:
  - Single-subdomain UI: `frontend/server/main.go` serves `/dist` and reverse-proxies `/api/*` to the backend container.
  - Unauthenticated visitors see only `/login`.

## Local Development

### Backend
```bash
cd backend
ADMIN_USERNAME=admin ADMIN_PASSWORD=localadminpass OPENROUTER_API_KEY=sk-or-... go run ./cmd/server
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

## Deploying in Portainer

1. Copy `.env.example` to `.env` and fill in `ADMIN_PASSWORD` and `OPENROUTER_API_KEY`.
2. Deploy `docker-compose.yml` as a Portainer Stack (or build & push the `backend` and `frontend` images to your registry).
3. Point your domain (via Traefik labels included in `docker-compose.yml` or your reverse proxy) to the `frontend` service on port `8080`.
4. Note: `backend` runs as `nonroot` (UID `65532`) in `gcr.io/distroless/static-debian12:nonroot`. The `data-init` service in `docker-compose.yml` sets ownership on the `mashelley_data` volume automatically before `backend` starts.

## License

This project is open source and licensed under the [MIT License](LICENSE).
