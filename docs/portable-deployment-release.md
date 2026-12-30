# Portable deployment release

Implemented and verified locally on 31 December 2026. Azure provisioning remains a user-operated step; follow [the deployment runbook](azure-deployment.md).

## Delivered

- PostgreSQL 16 production support with asynchronous database access, connection-scoped transactions, versioned/checksummed migrations and startup schema checks. The SQLite local-development adapter remains available.
- A consistent SQLite export and one-time PostgreSQL importer preserving IDs and checking complete imported row contents. Existing sessions/OTPs are deliberately invalidated at this cutover.
- Invite-only password activation, username login and operator-issued reset invitations without SMTP. Single-use invitations, versioned scrypt hashes, rate limits and account-owned sessions remain enforced.
- Separate web and teaching-worker processes, worker heartbeats, leased job ownership, crash recovery, bounded retries and private per-attempt media publication. Short student mutations serialize per account and commit before their HTTP response.
- Filesystem object storage with stable relative keys, atomic writes and path/symlink guards. Original PDFs, pinned editions, extraction/OCR records, reviewed teaching assets, narration and recordings are durable. Rebuildable caches are separate.
- Docker Compose with private PostgreSQL networking, Caddy HTTPS, required data mount checks, explicit textbook provisioning and an optional Chromium/FFmpeg renderer image. Images exclude secrets, databases and local textbook copies.
- Encrypted age backups containing a PostgreSQL dump, durable objects, checksum inventory and release information; verified clean-target restore scripts; a daily systemd timer template.
- Azure Bicep infrastructure template, production environment template, GitHub verification workflow and manually triggered image publication workflow.

## Verification evidence

| Check | Result |
| --- | --- |
| PostgreSQL server/API suite | 45 tests passed |
| Existing SQLite workflow | 44 passed; PostgreSQL-only importer case skipped |
| Browser regressions using PostgreSQL | 25 passed, including audio, chapter/doubt continuity, language switching, onboarding, tours and accessibility |
| Final authentication/lesson guard checks | 16 relevant PostgreSQL API/portability tests passed after final changes |
| Production web image | Built successfully without local textbooks/data in its context |
| Separate renderer image | Built; actual MP4 rendering, decoded audio, captions, timing and seven visual layouts passed inside the container |
| Real local-data import | Copied 31 lessons and 98 conversation turns; complete imported row checks and eight pinned textbook revisions passed |
| HTTPS pilot login | Real invitation activation and subsequent password login passed through Caddy |
| Encrypted recovery drill | Backup from deployment A restored into separate empty PostgreSQL/object storage in deployment B; same student ID/password, saved note and authenticated PDF byte ranges passed |
| Azure infrastructure | Bicep compiled; no Azure resources created |
| Host automation | Shell syntax, systemd service/timer definitions and deployment guards checked |

The recovery drill used two isolated Compose projects on one local Docker engine. It demonstrates application/data portability across independent containers and directories; it is not a claim that a second physical machine, Azure public DNS/certificate issuance or Azure reboot has been tested. Local HTTPS used Caddy's local certificate and a test browser trusting that certificate.

The imported student dataset was copied into private test storage. The original local SQLite database, credentials and source files were preserved. Private exports, recovery keys, backups, deployment environments and account data are excluded from Git.

## Limits and operating choices

One API replica is the supported pilot configuration. Its request rate limiter remains process-local; multiple API replicas require shared rate limiting and additional load testing. The teaching worker handles one job at a time by default. Exactly-once provider billing cannot be guaranteed if a process dies after an upstream provider call.

Current storage supports filesystem-backed Docker hosts. Azure Blob, S3 and GCS adapters are future work. Moving between Linux VMs requires data restore and configuration, not an object-storage migration.

Idle measurements in the local restored stack were approximately 92 MiB for web, 26 MiB for the teaching worker and 22 MiB for PostgreSQL, excluding proxy/host overhead. These are idle observations, not a capacity or rendering benchmark. Confirm Azure SKU/region availability, active memory, disk growth, traffic and credit before sizing.

The scheduled backup template needs installation on the destination host and independently managed transfer/retention. A backup left only on the VM or in the expiring subscription is not independent recovery. Image publishing is manual; the workflow has not been used to publish this release yet.

Provider credentials and quotas still determine real AI speech/teaching availability. Automated regressions use controlled responses, and the renderer uses synthetic verification audio rather than a published lecture. No Azure account login, resource creation or production rollout was performed in this implementation.
