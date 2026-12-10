# GitHub Audit Log Review Procedure & Checklist (A-6)

> **Purpose:** Investigate logins, token usage, and newly created keys for the **two author accounts named in the payload analysis (`Autopilot_GoLive_Review.pdf`)**, verify no unauthorized persistence or secrets exposure remains on GitHub, and produce a signed Security Sign-off record before expanding past the pilot tenant.
>
> **Safety Rule:** Execute **read-only** audit queries only via the GitHub UI or authenticated `gh` CLI (`admin:org` / enterprise audit-log viewer). **Never** check out, execute, or merge the old compromised AI branch or suspect payload artifacts.

---

## 1. Accounts Under Review (Fill Exact Handles from `Autopilot_GoLive_Review.pdf`)

| Slot | Role / Context in Payload Analysis | GitHub Username (`actor`) | Verified Account Owner | Review Status |
|---|---|---|---|---|
| **Author Account #1** | Primary committer/author named in `Autopilot_GoLive_Review.pdf` payload analysis | `<GITHUB_HANDLE_1>` | `<FULL_NAME / TEAM>` | Pending Org Owner execution |
| **Author Account #2** | Secondary committer/author named in `Autopilot_GoLive_Review.pdf` payload analysis | `<GITHUB_HANDLE_2>` | `<FULL_NAME / TEAM>` | Pending Org Owner execution |

---

## 2. Audit Window & Data Sources

- **Audit Window:** From at least `30 days before` the earliest payload commit timestamp through **today (UTC)** (`>= YYYY-MM-DD`).
- **GitHub Locations:**
  1. **Organization Audit Log (Web UI):** `github.com/organizations/<ORG>/settings/audit-log` (include **API requests / Git events** if GitHub Enterprise Cloud Audit Log streaming is enabled).
  2. **Personal Account Security Logs (per affected user):** `github.com/settings/security-log` (must be reviewed live by each account holder with Security Lead on call because personal sign-in IPs/tokens outside the org can appear there).
  3. **Repository Access & Actions Secrets:** Repository -> `Settings -> Collaborators and teams`, `Settings -> Deploy keys`, and `Settings -> Secrets and variables -> Actions`.

---

## 3. Exact Audit Log Queries (`gh api` / UI Filter Syntax)

Run with an Organization Owner `gh` session (`gh auth status`) for each account (`<ACTOR_1>`, `<ACTOR_2>`):

### 3.1 Logins, SSO, Sessions & 2FA Events
UI filter: `actor:<ACTOR> action:user.login action:org.saml* action:two_factor* created:>=<YYYY-MM-DD>`

```bash
ORG="<ORG_NAME>"
SINCE="<YYYY-MM-DD>"

for ACTOR in "<GITHUB_HANDLE_1>" "<GITHUB_HANDLE_2>"; do
  echo "=== LOGINS & AUTH: ${ACTOR} ==="
  gh api "/orgs/${ORG}/audit-log?phrase=actor:${ACTOR}+created:>=${SINCE}&per_page=100" \
    --jq '.[] | select(.action | test("login|two_factor|saml|session|password")) | {created_at, action, actor, actor_ip, country, user_agent}'
done
```

What to inspect:
- Unknown IP addresses, VPN/hosting ASNs, or unfamiliar countries (especially any session correlating with payload pushes).
- `two_factor_authentication.*` disable/recovery-code regeneration or session hijacking indicators.

### 3.2 Personal Access Tokens (PATs), Fine-Grained Tokens & OAuth / App Authorizations
UI filter: `actor:<ACTOR> created:>=<YYYY-MM-DD>` + `include=all` (REST API `include=all` returns both web and git/API token events on Enterprise Cloud)

```bash
for ACTOR in "<GITHUB_HANDLE_1>" "<GITHUB_HANDLE_2>"; do
  echo "=== TOKENS & APPS: ${ACTOR} ==="
  gh api "/orgs/${ORG}/audit-log?include=all&phrase=actor:${ACTOR}+created:>=${SINCE}&per_page=100" \
    --jq '.[] | select((.action | test("token|oauth|integration|secret|workflow|environment")) or .hashed_token != null) | {created_at, action, actor, repo, actor_ip, token_id: .personal_access_token_id, hashed_token}'
done
```

What to inspect:
- Creation, scope escalation, or off-hours usage of **Classic PATs**, **Fine-grained PATs**, or **OAuth app authorizations**.
- Reads or modifications of GitHub Actions repository/environment secrets (`secret.*`, `environment.*`, `workflows.*`).
- Any token (`hashed_token`) used from an unrecognized IP -> **revoke immediately** in GitHub Org PATs / user settings and follow `docs/SECRETS_AND_ROTATION.md`.

### 3.3 Newly Created Keys, Deploy Keys, Webhooks & Branch Protection Changes
UI filter: `actor:<ACTOR> created:>=<YYYY-MM-DD>` filtering `public_key`, `gpg_key`, `deploy_key`, `hook`, `protected_branch`, `repo.access`.

```bash
for ACTOR in "<GITHUB_HANDLE_1>" "<GITHUB_HANDLE_2>"; do
  echo "=== KEYS, HOOKS & REPO CHANGES: ${ACTOR} ==="
  gh api "/orgs/${ORG}/audit-log?phrase=actor:${ACTOR}+created:>=${SINCE}&per_page=100" \
    --jq '.[] | select(.action | test("key|hook|protected_branch|member|collaborator|transfer")) | {created_at, action, actor, repo, actor_ip, title}'
done
```

Additionally list **current live repository keys and webhooks** directly:

```bash
REPO="<OWNER>/<REPO>"
gh api "/repos/${REPO}/keys" --jq '.[] | {id, title, created_at, read_only, verified}'
gh api "/repos/${REPO}/hooks" --jq '.[] | {id, name, active, events, created_at, updated_at}'
```

---

## 4. Clean Repository Guard Cross-Check

Verify the clean `autopilot` branch contains zero supply-chain loader or auto-run artifacts locally and in CI:

```bash
python3 scripts/check_no_payload.py
python3 -m unittest scripts/test_check_no_payload.py -v
```

CI enforcement: `.github/workflows/payload-guard.yml` and `.github/workflows/secret-scan.yml`.

---

## 5. Sign-Off Checklist (Complete Before Expanding Past Pilot Tenant)

- [ ] Both author GitHub handles from `Autopilot_GoLive_Review.pdf` populated in Section 1.
- [ ] Organization audit logs (web + git/API events) AND both users' personal `/settings/security-log` histories reviewed for the full incident window.
- [ ] **Logins:** Every login IP/ASN verified legitimate; any suspicious sessions revoked and passwords/2FA reset.
- [ ] **Token usage:** Every active PAT / fine-grained token / OAuth authorization inventoried; unused or suspect tokens revoked.
- [ ] **Newly created keys:** All SSH keys, GPG signing keys, and repository deploy keys created during/after the window audited; unauthorized keys removed and webhooks verified clean.
- [ ] **Downstream secret rotation:** All secrets accessible during an unexpected token/login session rotated per [SECRETS_AND_ROTATION.md](SECRETS_AND_ROTATION.md).
- [ ] **Clean tree verified:** `scripts/check_no_payload.py` exits `0` on `autopilot` and `payload-guard.yml` is green.

| Sign-Off Field | Value |
|---|---|
| Reviewed By (GitHub Org Owner / Security Lead) | `__________________________` |
| Review Date (UTC) | `__________________________` |
| Findings Summary / Tokens or Keys Revoked | `__________________________` |
| Approved to Expand Past Pilot (`YES` / `NO`) | `__________________________` |
