# Free-tier notes (verify current figures with each provider before promising anything)
- Firebase Spark: limited daily Firestore reads/writes/deletes and storage; exceeding them stops requests until reset. Scheduled managed exports are not available without billing.
- Apps Script: daily quotas on runtime, URL fetch and triggers; Web App uploads are limited by request size (default cap here: 4 MB, configurable to 20 MB).
- Google Drive: files count against the **owner's** Drive storage (15 GB shared on free accounts). Per-school quotas are enforced by the gateway (`QUOTA_MB_<school>`).
- GitHub Pages: static hosting with usage limits; no server code.
Nothing here is unlimited. Hundreds of active schools will exceed the free tiers; plan for the Blaze plan or a second storage adapter (`core/storage.js withFallback`).