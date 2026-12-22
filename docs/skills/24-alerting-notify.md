# Skill 24 — Notification / Alerting

**Purpose:** when something breaks (a feed dies, a provider is down, a run
fails), an operator is told — without being spammed.

## Reference repos (techniques synthesized)
- `healthchecks.io` — dead-man's-switch heartbeat (alert if the ping
  stops), grace windows, maintenance silences
- `grafana` / `prometheus` alerting — burn-rate rules, grouping
- `slack-webhooks` / `discord-webhooks` — JSON-POST notification endpoints
- `grammY` / `node-telegram-bot-api` — Telegram bot alerts
- `ntfy.sh` — publish/subscribe push (no account)
- `opsgenie` / `pagerduty` — on-call escalation, incident correlation
- `dedupe` / `fingerprint` — alert fingerprinting + "first + every 30 min"
- `quiet hours` / `maintenance window` — schedule-aware silence
- `alertmanager` — group, inhibit, route by severity
- `sentry` — error-rate alerts with a budget

## Harmonized techniques
1. **Multiple channels, one payload.** Telegram (bot + chat) **and/or** a
   generic JSON webhook (Slack/Discord/ntfy/custom) — `sendAlert()`
   fires both; both optional; the failure still lands in run history.
2. **Fingerprinted dedupe.** Hash `(kind, feedId, provider, reason)`; only
   alert on a *new* fingerprint or after N minutes of silence — no
   per-item spam when a feed errors for every item.
3. **Quiet hours + maintenance.** A silence window; planned maintenance
   suppresses alerts but records them.
4. **Dead man's switch.** The scheduler pings `/api/health` every tick; a
   monitoring endpoint (healthchecks) alerts if pings stop — separate from
   in-app error alerts.
5. **Escalation.** If the same SLO burn stays high, escalate (page the
   operator) rather than repeat the same info-level message.

## CyberCurator: apply
- `sendAlert()` for run failures + Telegram/webhook settings are in place.
  **Add:** alert fingerprinting (dedupe), quiet-hours, and a
  dead-man's-switch health ping so a *silent* scheduler (crashed, not
  erroring) is also caught.
