# Observability

Xero ERP ships three complementary signals out of the box: health probes, Prometheus metrics and structured request logs with correlation ids. Everything is dependency-free so it works in any environment.

## Liveness and readiness

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/health/live` | Process liveness. Always `200` while the process is running. |
| `GET /api/v1/health` | Readiness. Returns `200` when PostgreSQL **and** Redis respond; `503` otherwise, reporting which dependency is down. |

Both are public and excluded from throttling.

## Prometheus metrics

Scrape `GET /api/v1/metrics` (public, `text/plain; version=0.0.4`). The endpoint is excluded from Swagger and gated by `METRICS_ENABLED` (returns `404` when disabled). Restrict it at the network/reverse-proxy layer so only your monitoring system can reach it, and/or set `METRICS_AUTH_TOKEN` so the endpoint also requires `Authorization: Bearer <token>`.

| Metric | Type | Labels | Meaning |
|---|---|---|---|
| `http_requests_total` | counter | `method`, `route`, `status` | Requests processed, by normalized route and status. |
| `http_request_duration_seconds` | histogram | `method`, `route`, `le` | Request latency distribution (default buckets `0.005 … 10s`). |
| `erp_queue_jobs` | gauge | `queue`, `state` | BullMQ job counts by queue and state (`waiting`, `active`, `completed`, `failed`, `delayed`, `paused`). |
| `process_uptime_seconds` | gauge | — | Process uptime. |
| `process_resident_memory_bytes` | gauge | — | Resident memory size. |

`erp_queue_jobs` is collected on scrape from Redis via the `erp-email` and `erp-reports` queues. When Redis is not ready the gauges are simply omitted and the rest of the endpoint still responds. Routes are normalized (UUID/numeric segments become `:id`), so cardinality is bounded.

A ready-to-adapt scrape configuration ships in [`deploy/observability/prometheus.yml`](../deploy/observability/prometheus.yml):

```yaml
scrape_configs:
  - job_name: xero-erp
    metrics_path: /api/v1/metrics
    authorization:
      credentials_file: /etc/prometheus/metrics_token
    static_configs:
      - targets: ['erp-api.internal:3001']
```

## Structured logging

With `LOG_FORMAT=json` (the production default) the API and worker emit one JSON object per line:

```json
{"timestamp":"2026-12-03T10:00:00.000Z","level":"log","context":"HTTP","message":"GET /api/v1/customers 200 12ms rid=6f4a... trace=4bf9..."}
```

Set `LOG_FORMAT=text` for the human-readable Nest format (the development default). The `context` field identifies the emitter; access-log lines include `rid=<request id>` and, when present, `trace=<trace id>`. Health and metrics paths are excluded from the access log to reduce noise.

## Correlation and tracing

- Every request gets an `x-request-id` (an inbound value is honoured) echoed back in the response header.
- An inbound W3C `traceparent` header is parsed; its trace id is reflected as `x-trace-id` and included in the access log, so traces line up when a proxy or OpenTelemetry Collector injects context.

To add full span tracing, install the OpenTelemetry Node SDK in the API and worker entry points (`src/main.ts`, `src/worker.ts`) and start it before `NestFactory.create`. The existing `traceparent` propagation and request log will correlate with the emitted spans.

## Alerting and dashboards

Observability is not complete without something that fires. This repository ships:

- [`deploy/observability/alerts.yml`](../deploy/observability/alerts.yml) — Prometheus alerting rules covering API downtime (`up`), 5xx error rate, p95 latency, queue backlog/failures, memory pressure and unexpected restarts. Load it via `rule_files:`.
- [`deploy/observability/prometheus.yml`](../deploy/observability/prometheus.yml) — example scrape + rule-file configuration.
- [`deploy/observability/grafana-dashboard.json`](../deploy/observability/grafana-dashboard.json) — importable Grafana dashboard ("Xero ERP — API overview") with request rate, latency, error-ratio, queue and memory panels.

Point the alerts at your Alertmanager (or Grafana unified alerting) and route `severity: critical` to whoever is on call. The rules assume the metrics above; extend them as you add endpoints.
