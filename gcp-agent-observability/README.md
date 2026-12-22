# GCP Agent Observability Studio — End-to-End Engineering Walkthrough

**Live Interactive Blueprint:** https://adrian-cole-demo.web.app/demos/gcp-observability/index.html  
**Design Spec:** [PRD.md](PRD.md) · **Slide Script:** [PRESENTATION.md](PRESENTATION.md)

This folder contains the real Python agent, OpenTelemetry instrumentation, guardrail middleware, Vertex AI evaluation runner, and Google Cloud infrastructure files behind Demo `#01`.

---

## 1. End-to-End Agentic Flow

```
Prompt
  → Safety checks (Model Armor + Cloud DLP)
  → Agent runtime (Cloud Run / GKE: FastAPI + LangGraph + OpenTelemetry)
  → Model & data tools (MCP tool calls: EA river telemetry + UK-LSTM ONNX)
  → Trace & logs (Cloud Trace + Cloud Logging + Error Reporting + GCS >256 KB offload)
  → Monitoring (Cloud Monitoring + Managed Service for Prometheus)
  → Scoring (Vertex AI GenAI Evaluation)
  → Analytics (BigQuery Log Sink: cost per client & quality drift)
```

---

## 2. How Each File Maps to the Stack

| Folder / File | Role in the GCP Stack |
|---|---|
| `app/main.py` | FastAPI entrypoint exposing `/agent/run`, `/health`, and `/metrics` (scraped by Managed Prometheus). |
| `app/agent/graph.py` | LangGraph `StateGraph` (`guardrail → planner → mcp_tools → synthesizer`) emitting OpenTelemetry GenAI semantic conventions (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.*`). |
| `app/guardrails/model_armor_dlp.py` | Inline PII redaction (`EMAIL_ADDRESS`, `PHONE_NUMBER`, `API_KEY`) and prompt-injection blocking before LLM or MCP tools execute. |
| `app/tools/lstm_onnx.py` | Runs the real UK-LSTM ONNX rainfall-runoff model on CPU via `onnxruntime` (~30 ms, £0 GPU cost). |
| `app/tools/mcp_hydrology.py` | MCP tool calls for river telemetry ingestion, UK-LSTM inference, large WFD GeoJSON bundles (>256 KB), and simulated HTTP 504 timeout retries. |
| `app/telemetry/otel_setup.py` | Configures `TracerProvider` with `CloudTraceSpanExporter` for live GCP Cloud Trace export. |
| `app/telemetry/gcs_offload.py` | Detects payloads approaching Cloud Logging's 256 KB entry limit, writes them to GCS (`gs://...`) with SHA-256 hash & 30-day lifecycle metadata, and logs only the pointer. |
| `app/telemetry/logging_setup.py` | Emits Cloud Logging JSON tagged with `logging.googleapis.com/trace` and formats exceptions as Cloud Error Reporting `ReportedErrorEvent` payloads. |
| `app/telemetry/metrics.py` | Prometheus counters & histograms for p95 tool latency, token burn, guardrail verdicts, and GCS offload bytes. |
| `eval/vertex_eval.py` | Offline batch evaluation rubric scoring Groundedness, Tool-Use Accuracy, Coherence, and Safety (1–5). |
| `infra/cloudrun/service.yaml` | Scale-to-zero Cloud Run definition (`minScale: 0`, £0 idle cost). |
| `infra/gke/` | Enterprise GKE `Deployment` + Managed Prometheus `PodMonitoring` CRD. |
| `infra/bigquery/` | Partitioned & clustered BigQuery Log Sink DDL + per-client cost attribution & drift SQL. |
| `infra/monitoring/alert_policy.json` | PromQL alert policy for p95 MCP tool latency and error rate spikes. |
| `scripts/capture_telemetry.py` | Runs all 6 scenarios, exports live spans/logs to GCP, and bundles sanitized telemetry for the £0/mo Firebase portfolio UI. |
| `scripts/deploy_gcp.sh` & `teardown.sh` | One-command Cloud Run deploy and clean teardown scripts. |

---

## 3. Running Locally (Optional)

```bash
uv venv .venv --python 3.12
uv pip install --python .venv/bin/python -r pyproject.toml
# Requires UK-LSTM ONNX model assets from public/demos/uk-lstm/data/
.venv/bin/python scripts/capture_telemetry.py
```
