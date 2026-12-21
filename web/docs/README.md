# Brewcode docs site

Source of `https://doc-claude.brewcode.app`: Astro 5, Tailwind 3, DaisyUI 4, served by Caddy from a Docker image. Pages are in `src/content/docs/`, production files in `deploy/`.

## Local development

Node.js 24. In `web/docs`:

```bash
npm ci
npm run dev      # http://localhost:4322
npm run build    # dist/
npm run check    # types
```

The image, from the repository root (`http://localhost:8080`):

```bash
docker build -t brewcode-docs:dev web/docs && docker run --rm -p 8080:80 brewcode-docs:dev
```

It bakes in `deploy/docs.Caddyfile`, the file production mounts: same redirects, headers and 404 page. The demo GIFs are in it only after `npm run build` has copied them to `public/demos/`.

Check a change with `bash .claude/scripts/test-full.sh docs-csp` (build and CSP), never with a CI run.

## Publishing

`.github/workflows/docs.yml` builds a `linux/amd64` image and pushes it to `ghcr.io/kochetkov-ma/claude-brewcode-docs`. Branch pushes do not start it. There is no `latest` tag; every published build gets two exact tags:

| Trigger | Version tag | Provenance tag |
|---|---|---|
| Release tag `vX.Y.Z` | `X.Y.Z` | `sha-<sha>-<run id>-<attempt>` |
| Manual run on `main` with `publish=true` | `X.Y.Z-manual-<run id>` | `sha-<sha>-<run id>-<attempt>` |

Docs without a product release, once the change is on `main`:

```bash
gh workflow run docs.yml --ref main -f publish=true
```

A published build starts `.github/workflows/deploy-docs.yml`, which

1. verifies the image: labels, digest, `build-info.json` and the Docs run that built it;
2. copies `deploy/` to the server;
3. writes the provenance tag as `DOCS_TAG` to `/opt/brewcode-docs/.env`, recreates the container and reloads the shared Caddy;
4. compares the served `build-info.json`, page hash and CSP header with the build; if the service does not come up with the right build, it restores the previous `.env`;
5. records a GitHub deployment in the environment `docs`.

Then check that `https://doc-claude.brewcode.app/build-info.json` names your commit and open a changed page.

Redeploy a published build by one of its exact tags:

```bash
gh workflow run deploy-docs.yml --ref main -f image_tag=sha-<sha>-<run id>-<attempt>
```

No deploys by hand or over SSH.

## Server

The container serves plain HTTP behind the shared Caddy, which holds the TLS certificate.

| Path on the server | Source |
|---|---|
| `/opt/brewcode-docs/docker-compose.yml` | `deploy/docker-compose.yml` |
| `/opt/brewcode-docs/docs.Caddyfile` | `deploy/docs.Caddyfile`: redirects, headers, CSP, cache, 404 |
| `/opt/brewcode-docs/.env` | `DOCS_TAG`, written by the deploy |
| `/opt/caddy/sites/brewcode-docs.caddy` | `deploy/brewcode-docs.caddy`: domain, proxy, HSTS |

First setup:

1. Point the A record of `doc-claude.brewcode.app` to the server.
2. On the server: the shared Caddy container `caddy`, the external network `vps-proxy`, the folders `/opt/brewcode-docs` and `/opt/caddy/sites`.
3. Add the repository secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`.
4. Publish a build. A new GHCR package is private: open it to the public in its package settings.

## Troubleshooting

| Problem | Fix |
|---|---|
| No TLS certificate | `dig doc-claude.brewcode.app` must return the server's address |
| `required variable DOCS_TAG is missing a value` | Set `DOCS_TAG` in `.env` to an exact published tag; there is no default on purpose |
| Manual run fails at "Authorize manual docs publication" | `publish=true` works on `main` only |
| Deploy fails with `Build provenance validation failed` | Use an exact tag of a successful Docs build from a release tag or from `main`; never retag an image by hand |
| GHCR pull denied | The package is private, or your token lacks `read:packages` |
| `exec format error` | The image was built on ARM: add `--platform linux/amd64` to `docker build` |
