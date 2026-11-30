- Windows packages run natively without WSL/Docker/virtualization (deploy/windows/native: portable PostgreSQL + PostgREST + a Node auth/storage gateway on :54321 speaking the client SDK protocol), because many customer PCs cannot start a VM; the studio and renderer code stay identical.
- The native gateway accepts browsers only via the same-origin bridge (:8085), enforces owner-prefixed storage paths like the hosted RLS policy, and strips PG* env vars so other PostgreSQL installs cannot redirect it.
- Central customer authentication issues local sessions only after verifying the central paid license; paid local calls revalidate centrally and fail closed when offline.
- Never ship environment files, repository metadata, customer files, provider credentials or browser sessions in installer archives.
- Local sync projects only bounded HTML descriptors and completed MP4s into owner-scoped central records; publication requires separate client consent and admin moderation.
- Native Windows browser extraction is opt-in per download and stays local; modern browser protections and YouTube restrictions must never be bypassed or promised away.

- Use progress.ps1 for installer transfers, extraction and command heartbeats; percentages must represent measured work, and stalled downloads must fail with a named stage.
- Keep CMD launchers ASCII with CRLF and resolve PowerShell through SystemRoot; normalize every CMD ZIP entry to CRLF so Linux packaging cannot truncate Windows commands.
- Use lifecycle.ps1 to stop PostgreSQL only after PG_VERSION and pg_ctl status confirm an initialized running database; treat absent/stopped instances as normal and real shutdown failures as blockers, preserving all data.
