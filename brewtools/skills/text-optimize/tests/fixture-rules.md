---
name: deploy-rules
description: Deploy rules for the app.
---
# Deploy Rules

| # | Rule |
|---|------|
| 1 | Pin the image to `myapp:2.4.1` — !=latest, !=stable. |
| 2 | The health probe lives at `/api/v2/health` and MUST NOT be disabled. |
| 3 | Deploy hits port 8443 only. NEVER open port 22 to the internet. |
| 4 | Rollback entry point is `scripts/rollback.sh` — REQUIRED before every release. |

Connect timeout is 30 seconds. Retries capped at 3.
Policy added on 2025-03-14.

## Steps

1. Build into `build/` first.
2. Do not delete the audit log.
3. DO NOT skip the smoke test.

See docs/deploy.md for history.
Smoke tests run on staging and/or canary; the site is built from apps/web.
Runbook: https://example.com/runbook?mode=fast
Keep the deploy checklist short and readable.

```bash
make deploy ENV=prod
```

<!-- nocompress -->
Legal: this notice stays as written.
<!-- /nocompress -->

<!-- BEGIN brewcode:semble -->
Managed block: semble owns these lines.
<!-- END brewcode:semble -->
