# Iris Incident Response Playbook

One-pager. Keep this file short, correct, and actionable — if it's long
nobody reads it when they need to.

## On-call

| Role | Primary | Backup |
|---|---|---|
| Security + Infra | Waiz | — |
| Clinical (PHI) | Waiz | — |

Update this table when the team grows. An incident caller must reach a
human on the phone within 15 minutes of page.

---

## Severity definitions

| Severity | Trigger | Response SLA |
|---|---|---|
| **SEV-1** | Suspected PHI breach, active unauthorized data access, ransomware | Page immediately, 24/7 |
| **SEV-2** | Production outage, auth system compromise, >50 patients impacted | Page during business hours |
| **SEV-3** | Single-patient bug with PHI risk, failed dep vuln scan, gitleaks alert | Next business day |
| **SEV-4** | Non-PHI bug, degraded performance | Normal queue |

---

## Kill switches (in priority order)

### 1. Global safe-mode — all patient responses become canned hold string
```
Enable:
  curl -s -X POST $BACKEND/api/provider/sentry/safe-mode/activate \
    -H "Authorization: Bearer $ADMIN_API_KEY"

Disable:
  curl -s -X POST $BACKEND/api/provider/sentry/safe-mode/deactivate \
    -H "Authorization: Bearer $ADMIN_API_KEY"

Backend log confirmation:
  [FALLBACK FIRED] preflight safe mode active — every reply is the canned hold string
```

### 2. Revoke every active session (force re-auth on all users)
```sql
UPDATE public.api_sessions
   SET revoked_at = NOW()
 WHERE revoked_at IS NULL;
```

### 3. Tighten CORS / block non-allowlisted origins
Already enforced. To further constrain, set `LEGACY_HEADER_AUTH_ENABLED=false`
on Railway to require session tokens for all routes.

### 4. Stop the chat loop entirely (last resort)
```
railway down --service backend
```
All requests 502 until reversed. Use only when active exfil is suspected.

---

## Breach detection signals

Watch for in Railway logs:
- `[AUTH]` — spikes in legacy-header usage or 401s.
- `[SENTRY]` — spikes in `evaluation_failed` + `safe_fallback`.
- `[RLS]` Postgres errors (`42501`) suddenly appearing.
- `X-RateLimit-Remaining: 0` bursts from a single ID.
- Gitleaks / dependabot / CodeQL alerts on GitHub.

Postgres queries to run on suspicion:
```sql
-- Anomalous session activity (same token, multiple IPs)
SELECT principal->>'userId' AS uid, COUNT(DISTINCT ip_hint) AS ip_count, COUNT(*) AS sessions
FROM public.api_sessions
WHERE revoked_at IS NULL AND last_seen_at > NOW() - INTERVAL '1 hour'
GROUP BY uid HAVING COUNT(DISTINCT ip_hint) > 2;

-- Failed login storms
SELECT email_lower, COUNT(*) AS fails
FROM public.login_attempts
WHERE succeeded = false AND attempted_at > NOW() - INTERVAL '1 hour'
GROUP BY email_lower HAVING COUNT(*) > 10;

-- Audit chain gaps (tampering signal)
SELECT day_bucket, COUNT(*) FROM public.audit_events
WHERE created_at > NOW() - INTERVAL '24 hours'
GROUP BY day_bucket ORDER BY day_bucket;
```

---

## First-hour checklist on SEV-1

1. **Acknowledge + assign IC.** Incident Commander owns comms.
2. **Create a running timeline doc.** Plain markdown, append-only, timestamped every action.
3. **Stop the bleeding:**
   - If unauthorized access is ACTIVE → flip kill switch #1 (safe-mode) + #2 (session revoke).
   - If specific accounts are compromised → revoke just theirs via `api_sessions`.
4. **Preserve evidence.** Dump the relevant Supabase tables + Railway logs to S3 bucket before anything is modified.
5. **Notify leadership.** Phone call, not Slack.
6. **Begin root cause.** Do NOT fix while still investigating scope.

## HIPAA breach notification

If PHI was or may have been accessed by an unauthorized party:

- **<500 individuals:** notify affected individuals "without unreasonable delay" and no later than **60 calendar days** after discovery. Notify HHS via annual report.
- **≥500 individuals:** notify affected individuals + HHS + prominent media outlets in affected state within **60 days**. HHS notification is same as individual notification.
- **Business Associates:** notify covered entity within **60 days**.

Template letters: HHS provides at https://www.hhs.gov/hipaa/for-professionals/breach-notification/.

Document every step in the timeline doc. Retain for **6 years**.

---

## Post-incident (within 7 days of resolution)

1. Write a blameless postmortem (root cause, timeline, impact, remediation).
2. Update this playbook with anything we learned.
3. Update runbooks / monitoring to prevent recurrence.
4. If a control failed, add an automated test.
5. Share the postmortem internally.

## Contact list

- Supabase support: <support@supabase.com> (BAA customers get priority).
- Railway: Discord / support@railway.app.
- Google Cloud (Gemini): via cloud console support channel.
- Legal (HIPAA / breach counsel): TBD — retain before you need them.
