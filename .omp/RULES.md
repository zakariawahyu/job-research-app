# job-apply — sticky rules

- Never submit/fill job applications or generate cover letters. Pipeline output
  stops at listings + URLs; applying is always manual by the user.
- Never lose `listings.csv` user data: `status`/`notes`/`first_seen` survive
  re-runs; disappeared listings become `gone`. Edit CSV only via
  `build_listings.py`.
- Python is stdlib-only; never pip/uv install. Never touch
  `job-apply/profile/*/` (Chrome login cookie jars).
