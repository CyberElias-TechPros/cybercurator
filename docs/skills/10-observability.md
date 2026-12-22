# Skill 10 — Observability

**Purpose:** know *why* a run was slow or a provider started failing,
without scraping server logs by hand. Metrics, tracing, and SLOs.

## Reference repos (techniques synthesized)
- `@opentelemetry/node` — distributed traces, spans, trace_id propagation
- `prom-client` — Prometheus metrics (counters, histograms, gauges)
- `grafana` / `loki` — dashboards + log aggregation
- `slo` patterns (SRE Book) — error budgets, burn-rate alerts
- `pino` + `pino-pretty` — structured logs with request context
- `healthchecks.io` — dead-man's-switch heartbeat
- `statsig` / `amplitude` — product analytics (posts read, CTR)
- `node-rdkafka` / `otel-collector` — ship traces to a backend
- `datadog`/`grafana` APM — RUM + APM correlation
- `open-telemetry` JS SDK — resource attributes (service.version)
- `prometheus` recording rules — derived SLO metrics

## Harmonized techniques
1. **Metrics that matter.** Counters: `runs_total{status}`, `spins_total{provider,status}`,
   `images_localized_total`, `deduped_total`. Histograms: `run_duration_ms`,
   `spin_ms{provider}`. Gauges: `active_feeds`, `queue_depth`.
2. **Traces.** One trace per feed run; spans for fetch → dedupe → extract →
   spin (per provider attempt) → localize → publish. `trace_id` in logs.
3. **SLOs.** E.g. "95% of runs complete within 5 min" and "spin success
   rate ≥ 90%". Burn-rate alerts feed the Telegram/webhook alerter.
4. **Health.** `/api/health` (liveness + DB ping) and `/api/ready`.
5. **RUM.** `web-vitals` on the blog for LCP/INP + a "read post" event.

## CyberCurator: apply
- `provider_stats` is already a mini-metric store. **Add:** a lightweight
  in-process metrics module (counters + duration histograms), a
  `/api/metrics` Prometheus endpoint, trace-ish `runId` correlation on
  structured logs, and wire the SLO burn-rate into the existing alerter.
