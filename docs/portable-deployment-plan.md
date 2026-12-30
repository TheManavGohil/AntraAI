# Portable deployment plan for AntraAI

Status: implemented and verified locally, 31 December 2026. See [the release evidence](portable-deployment-release.md) and [operational runbook](azure-deployment.md). Azure provisioning is the user’s next step.

## Decision

Use Azure for Students as the first host for a portable Docker Compose deployment. Run the application, a chapter-generation worker and standard PostgreSQL behind an HTTPS reverse proxy. Store durable files on a separately mounted data disk through an application storage interface. Keep independently recoverable backups outside the VM and a recent encrypted export outside the Azure subscription.

The initial portability target is another Linux Docker host on Azure, AWS, GCP or a VPS. Managed serverless platforms remain a later deployment profile: they require external database/file services and suitable worker execution. A container image alone does not make every hosting environment interchangeable.

SQLite itself is portable and could be moved safely with a consistent backup. PostgreSQL is recommended here because we also want independent workers, reliable concurrent updates and the option to move the database to a managed service. This is a deliberate migration, not a configuration-only switch.

## Current constraints found in the code

- `server/db.mjs` uses synchronous node:sqlite, inline schema upgrades and SQLite-specific SQL. Routes directly call prepare/get/all/run; these must become asynchronous data-access operations.
- `server/books.mjs` builds an in-memory SQLite FTS5 index from pinned textbook files. This is a rebuildable search cache, separate from the authoritative student database.
- `server/chapter-service.mjs` writes files directly and tracks running jobs using operating-system process IDs. Process IDs cannot establish ownership across containers or machines.
- Application routes and playback assume local files. Audio deduplication and some coordination live in process memory.
- Production authentication currently requires SMTP. Simply removing the SMTP variables would prevent startup.
- The Dockerfile expects an `ebook/` directory in the build context, although PDFs are deliberately excluded from Git. Content provisioning must become an explicit operation outside image creation.

## Runtime layout

| Service | Responsibility | Persistent state |
| --- | --- | --- |
| HTTPS proxy | TLS, one public origin, request forwarding | Certificate state |
| Web/API | Serve built frontend, authentication, classroom and resource APIs | PostgreSQL and storage interface only |
| Teaching worker | Prepare outlines/topics and narration; execute durable jobs | PostgreSQL job state and durable outputs |
| PostgreSQL | Users, sessions, learning history, progress, credentials, jobs and file metadata | Dedicated database directory |
| Optional render worker | Chromium/FFmpeg video rendering | Published outputs; temporary working directory |
| Backup/restore tool | Consistent export, checksum inventory and recovery | Off-host backup destination |

Use one VM initially, with private Compose networking between services. Expose only HTTPS/HTTP publicly; restrict administrative SSH. PostgreSQL has no public port. Start with one API and one teaching worker; run video rendering on demand or on the development machine to protect live-class responsiveness.

Use a small web image and a separate renderer image with pinned Chromium/FFmpeg dependencies. Build images in CI, label them with the Git commit, and deploy immutable digests. Never bake credentials, databases, student records or textbooks into images. Start with tested linux/amd64 images; publish arm64 only after its native tooling passes verification.

## Data design

| Data | Storage and migration policy |
| --- | --- |
| Accounts, notes, lessons, attempts, progress, chapter scripts | PostgreSQL; preserve existing IDs and ownership relationships |
| Official PDFs and immutable editions | Durable file storage, content hashes, edition metadata and provenance |
| Reviewed extraction/OCR results | Preserve as versioned content alongside the corresponding original PDF |
| Published recordings, captions and expensive generated narration | Durable file storage; database records reference stable object keys |
| Reviewed external teaching assets | Preserve bytes, attribution and checksum registry together |
| Temporary rendering files, thumbnails and in-memory search | Rebuildable cache; safe to discard |
| Credentials and deployment secrets | Separately provisioned secret files/environment; never in images or normal content exports |

Initially mount an explicit host data root such as `/srv/antraai` from a dedicated Azure managed data disk. Separate subdirectories hold PostgreSQL, durable objects, cache and proxy state. A mount preflight must fail if the data disk is absent, rather than silently creating a new empty database on the OS disk. Set the data disk to detach when the VM is deleted, and document its owner and mount configuration.

Implement a storage contract for put, stat, read/range-stream and delete. Persist provider-neutral keys such as `books/<book-id>/<revision>/original.pdf`; never persist machine paths or expiring signed URLs as content identity. Start with a filesystem adapter using atomic writes and checksum validation. Keep file access behind existing authorization rules and verify video seeking.

Later, an Azure Blob, S3 or GCS adapter can implement the same contract. These services are not interchangeable protocols: each adapter needs implementation and integration tests. A VM-to-VM move with the filesystem adapter only requires copying the object tree. Moving to a different object backend requires that adapter plus a verified transfer, but no classroom/UI rewrite.

Preserve the existing FTS5 retrieval as a local cache initially to avoid changing teaching relevance during deployment work. Retrieve/hydrate immutable source files through storage, then rebuild the index. Measure its memory use across the catalogue and bound its cache. A future search migration needs multilingual retrieval evaluation.

## Database and background jobs

Introduce versioned PostgreSQL migrations and domain data-access modules. Explicitly replace SQLite PRAGMAs, INSERT OR REPLACE/IGNORE, rowid ordering, placeholders and synchronous calls. Use stable ordering columns and preserve application timestamps and IDs. Run migrations once as a release task with a migration lock, not independently in every API process.

Build a one-time SQLite-to-PostgreSQL importer using a consistent SQLite backup taken after writers have stopped. Import into an empty target; verify table counts, foreign keys, representative boards/JSON, chapter editions and user ownership. Keep the original database intact until acceptance. Invalidate old login sessions and outstanding OTPs deliberately at cutover while preserving learning history.

Move job execution out of the web process. Use PostgreSQL transactions to claim queued work, unique job keys, worker UUIDs, leases, heartbeats and bounded retry/backoff. Reclaim expired leases after a crash. Publish outputs atomically before committing ready metadata. Retries must not publish duplicate recordings or overwrite another attempt. Provider calls can still incur duplicate costs if a worker dies after a successful upstream request; exactly-once billing cannot be promised.

Keep interactive doubts responsive; prioritize live chapter preparation over bulk rendering. Replace process-local correctness locks with database constraints/leases where needed. For the initial single API, memory rate limiting is acceptable; shared rate limiting is a prerequisite for multiple API replicas. No extra Redis service is required initially.

## Temporary login without email

Use invite-only username/password access for the pilot. An operator creates an account invitation through an administrative CLI, shares a unique expiring single-use activation token privately, and the learner sets a password. Use an established password-hashing implementation, secure HTTP-only cookies, expiry, logout/revocation and rate limits. No shared universal password, public OTP display or authentication bypass.

For existing students, explicitly bind an invitation to the existing user ID. Entering an email address must never be enough to claim an existing account. Permit administrator-issued reset tokens during the pilot. Keep email verification status separate from a supplied email address.

Implement a production `invite-password` mode that does not require SMTP. Keep AUTH_SECRET required. Retain the existing email mode for later use, with the same user IDs and authorization model. Changing email/login providers must not replace student records. Test activation races, expiry, repeated guesses, cross-account access and session revocation.

## Azure first deployment and budget

The screenshot shows an active Azure for Students subscription and owner access. It does not establish remaining credit, offer expiry, regional capacity or an affordable VM size. Check these before creating resources.

Estimate compute, OS/data disks, public IP, backups and outbound media traffic together. Target a small pilot VM with approximately 2 vCPU and 4 GB RAM as an initial benchmark, not a guaranteed free entitlement or final sizing. Choose the actual region/SKU after checking the subscription and measurements. Limit worker concurrency and render videos separately if memory is constrained.

Use a project resource group, a persistent data disk, HTTPS hostname, health/readiness endpoints, log rotation, restart policies and budget alerts. Keep provider-specific VM/network provisioning separate from Compose and host bootstrap. Document infrastructure using an Azure-specific infrastructure-as-code module and a reusable host setup script; later providers need their own infrastructure module, not application edits.

Build/release commands should be reproducible locally and in CI. Supply a sanitized environment template and validate required settings before startup. Configure the reverse proxy trust correctly for secure cookies and accurate client rate limits. AI credentials remain server-side.

## Backups and cloud migration

A Docker volume survives container replacement but does not automatically survive VM or cloud-account loss. Backups must be tested independently.

For the pilot, create a daily PostgreSQL logical dump and a matching inventory of immutable objects, with short writer/worker quiescence for a consistent cross-store checkpoint. Disable destructive object cleanup during backup; verify every referenced object exists. Retain reviewed source indexes and published media. Use an established encryption/backup tool and store backup credentials/recovery instructions separately.

Keep off-VM copies and a recent encrypted export outside the student subscription. A backup in the same expired subscription is not sufficient. Initial recovery targets: at most 24 hours of data loss on an unplanned failure and restoration within a few hours; these are targets to measure in a drill, not guarantees. Increase backup frequency or adopt PostgreSQL continuous archiving when usage warrants it.

Migration procedure:

1. Provision the destination Linux host and disk; deploy the same image digests and compatible PostgreSQL version.
2. Pre-copy immutable objects and validate checksums.
3. Put the source into maintenance mode, reject new mutations and drain/pause workers.
4. Take a final database dump and object inventory; copy the final changed objects.
5. Restore PostgreSQL with standard dump/restore tools, restore secrets separately and verify counts/references.
6. Validate login, source pages, playback/seek, notes, quizzes, progress and job recovery on the destination.
7. Switch DNS/public-origin configuration and enable destination writes. Keep the old host read-only through the rollback window.

After new writes begin on the destination, pointing DNS back to a stale source would lose changes. Rollback then requires data reconciliation or a reverse migration. Normal app rollback also requires schema compatibility; use additive migrations where possible and test restore before destructive changes.

## Implementation order and completion gates

1. Inventory current durable data; create and verify a recoverable backup. Establish behavioral regression fixtures.
2. Introduce PostgreSQL data access/migrations; implement and verify the SQLite import. Run all API tests against PostgreSQL.
3. Add the storage interface, stable object keys, content provisioning and export/import tools. Preserve pinned citations and authenticated playback.
4. Separate the worker and implement durable coordination, retry and restart recovery.
5. Implement invite-only login and migrate existing identities without changing their learning records.
6. Add Compose, proxy configuration, web/renderer images, backup/restore tooling and CI image builds. Validate a fresh checkout without local `.env`, PDFs or caches.
7. Restore onto a second clean Docker host. Prove that rebuilding containers, rebooting the host and moving data preserve learning state.
8. Confirm Azure budget/region/credit, provision the pilot, deploy the tested release and execute smoke tests.

Completion means a fresh host can restore this application from documented artifacts without editing source code. Acceptance includes existing server/browser regressions, real PostgreSQL behavior, interrupted-job recovery, simultaneous requests, authenticated media ranges, durable notes/progress, disabled SMTP operation, backup integrity and a clean-machine restore. AI/audio checks remain subject to actual provider quotas. Cloud provisioning and production rollout happen only after implementation approval; this document does not create resources.

## Sources checked on 31 December 2026

- [Azure for Students](https://azure.microsoft.com/en-us/free/students): standard offer includes time-limited credit and defined free allowances; confirm the actual subscription before sizing.
- [Azure resource deletion options](https://learn.microsoft.com/en-us/azure/virtual-machines/delete): explicitly configure disk retention.
- [Azure budgets](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets): budget alerts do not themselves stop consumption.
- [Azure VM billing states](https://learn.microsoft.com/en-us/azure/virtual-machines/states-billing): deallocation stops compute billing, while other resources can remain billable.
- [Compose in production](https://docs.docker.com/compose/how-tos/production/) and [Docker volumes](https://docs.docker.com/engine/storage/volumes/): portable runtime definitions and explicit state backup/restore.
- [PostgreSQL dump/restore](https://www.postgresql.org/docs/current/backup-dump.html) and [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html): logical exports and compatible-version restoration.
- [PostgreSQL SELECT locking](https://www.postgresql.org/docs/current/sql-select.html): queue-oriented row claiming; use leases and application idempotency around external work.
