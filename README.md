# Adrian Cole — Interactive AI, GCP Agent Observability & Geospatial Portfolio

**Live Portfolio:** https://adrian-cole-demo.web.app  
**Featured Demo (`#01`):** https://adrian-cole-demo.web.app/demos/gcp-observability/index.html

This repository contains both the **live Firebase Hosting showcase (`public/`)** and the **full Python + Google Cloud source code, architecture PRD, and IaC (`gcp-agent-observability/`)** behind Demo `#01`.

---

## Featured Architecture: Agentic Flow Through the GCP Stack (`#01`)

> *See what the agents are doing, what their costs are, and how accurate they are.*

Instead of stitching together separate self-hosted OSS observability tools, this build instruments a multi-step Python AI agent (**FastAPI + LangGraph + MCP tool calls + real UK-LSTM ONNX model**) with **OpenTelemetry GenAI semantic conventions** and routes telemetry natively into **Google Cloud Observability**, **Cloud Storage**, **Model Armor / Cloud DLP**, **Vertex AI Evaluation**, and **BigQuery**.

```mermaid
flowchart LR
    P["1. Prompt<br/>Client + Metadata"] --> G["2. Safety Checks<br/>Model Armor & Cloud DLP"]
    G --> A["3. Agent Runtime<br/>Cloud Run / GKE<br/>FastAPI + LangGraph + OTel"]
    A --> T["4. Model & Data Tools<br/>MCP Tool Calls +<br/>UK-LSTM ONNX Model"]
    A --> TR["5. Trace & Logs<br/>Cloud Trace + Cloud Logging<br/>& Error Reporting"]
    T --> GCS["Large Files (>256 KB)<br/>Cloud Storage (GCS)"]
    A --> M["6. Monitoring<br/>Cloud Monitoring +<br/>Managed Prometheus (GMP)"]
    TR --> E["7. Scoring<br/>Vertex AI Evaluation"]
    GCS --> E
    TR --> BQ["8. Analytics<br/>BigQuery Log Sink<br/>Cost & Speed Drift"]
    E --> BQ
```

### How It Was Thought Out, Built & Shipped (Paper → Code → GCP → GitHub)

| Stage | What Was Done | Key Files in This Repo |
|---|---|---|
| **1. Architecture & PRD** | Defined the 4-layer GCP observability stack, 4 incident/workflow scenarios, and a **£0/mo zero-abuse** hosting strategy (Cloud Run scale-to-zero + captured real telemetry on Firebase Hosting instead of leaving an open public LLM endpoint). | [`gcp-agent-observability/PRD.md`](gcp-agent-observability/PRD.md) |
| **2. Safety & Privacy First** | Built an inline guardrail node (`Model Armor` + `Cloud DLP`) as the first step in the LangGraph state machine to mask personal data and block prompt-injection attacks *before* any LLM tokens are spent. | [`app/guardrails/model_armor_dlp.py`](gcp-agent-observability/app/guardrails/model_armor_dlp.py) |
| **3. Agent + Real Model MCP Tools** | Wired a LangGraph workflow (`Safety check → Plan → MCP tool calls → Write answer`) that runs the real **UK-LSTM ONNX** river-flow model on CPU (~30 ms) and handles upstream API 504 timeouts with retries. | [`app/agent/graph.py`](gcp-agent-observability/app/agent/graph.py)<br/>[`app/tools/lstm_onnx.py`](gcp-agent-observability/app/tools/lstm_onnx.py)<br/>[`app/tools/mcp_hydrology.py`](gcp-agent-observability/app/tools/mcp_hydrology.py) |
| **4. OpenTelemetry & GCS Offload** | Instrumented every LLM and MCP tool call with OpenTelemetry GenAI semantic conventions, live `CloudTraceSpanExporter`, trace-linked Cloud Logging + Error Reporting, Prometheus `/metrics`, and automatic **GCS payload offloading** when tool data exceeds Cloud Logging's 256 KB cap. | [`app/telemetry/otel_setup.py`](gcp-agent-observability/app/telemetry/otel_setup.py)<br/>[`app/telemetry/gcs_offload.py`](gcp-agent-observability/app/telemetry/gcs_offload.py)<br/>[`app/telemetry/logging_setup.py`](gcp-agent-observability/app/telemetry/logging_setup.py)<br/>[`app/telemetry/metrics.py`](gcp-agent-observability/app/telemetry/metrics.py) |
| **5. Production GCP Infra & Analytics** | Added scale-to-zero **Cloud Run** config, **GKE** Deployment + **Managed Prometheus (`PodMonitoring`)** manifests, **Cloud Monitoring** PromQL alert policy, **Vertex AI Evaluation** scorer, and **BigQuery** cost-attribution SQL. | [`infra/cloudrun/service.yaml`](gcp-agent-observability/infra/cloudrun/service.yaml)<br/>[`infra/gke/pod_monitoring.yaml`](gcp-agent-observability/infra/gke/pod_monitoring.yaml)<br/>[`eval/vertex_eval.py`](gcp-agent-observability/eval/vertex_eval.py)<br/>[`infra/bigquery/cost_drift_queries.sql`](gcp-agent-observability/infra/bigquery/cost_drift_queries.sql) |
| **6. Live GCP Capture & Interactive Showcase** | Executed 6 multi-scenario runs (32 traced steps, 28 correlated logs) exported live to `adrian-cole-demo` Cloud Trace & Cloud Logging, froze the sanitized telemetry into an interactive 5-tab Google Cloud Architecture Blueprint, and deployed to Firebase Hosting + GitHub. | [`scripts/capture_telemetry.py`](gcp-agent-observability/scripts/capture_telemetry.py)<br/>[`public/demos/gcp-observability/`](public/demos/gcp-observability/index.html)<br/>[`gcp-agent-observability/PRESENTATION.md`](gcp-agent-observability/PRESENTATION.md) |

👉 Read the full technical walkthrough in [`gcp-agent-observability/README.md`](gcp-agent-observability/README.md).

---

## All Portfolio Demos (`01`–`06`)

| # | Demo | Live Link | Focus |
|---|---|---|---|
| **01** | **GCP Agent Observability Studio** | [Launch Blueprint](https://adrian-cole-demo.web.app/demos/gcp-observability/index.html) | OpenTelemetry GenAI, Cloud Trace, GCS >256 KB offload, Model Armor/DLP, GMP PromQL, Vertex Eval & BigQuery |
| **02** | **LoRAcle Studio** | [Launch Demo](https://adrian-cole-demo.web.app/demos/loracle/index.html) | Hybrid Full-Text (SQLite FTS5) + Vector (LanceDB) RAG, 2D PCA embeddings & Apple MLX LoRA ([Full Repo](https://github.com/assortednuggets/LoRAcle-Studio)) |
| **03** | **UK River Flow Simulator** | [Launch Demo](https://adrian-cole-demo.web.app/demos/uk-lstm/index.html) | NeuralHydrology LSTM across 200 UK catchments running live in-browser via ONNX Runtime Web (~18 ms) |
| **04** | **Land-Use Change Runoff Simulator** | [Launch Demo](https://adrian-cole-demo.web.app/demos/scs/index.html) | Grid-based NRCS SCS Curve Number (Weighted-Q) & Unit Hydrograph simulator on Google Maps |
| **05** | **Post-Fire Debris Flow Hazard Map** | [Launch Demo](https://adrian-cole-demo.web.app/debris-flow.html) | Staley (2017), Gartner (2014) & Cannon (2010) debris-flow hazard dashboard for Dungeness Watershed |
| **06** | **Peatland Soil Moisture Monitoring** | [Launch Gallery](https://adrian-cole-demo.web.app/peatland.html) | Multi-year (2018–2024) Sentinel-2 OPTRAM remote-sensing assessment across 79 satellite scenes |

---

## Local Preview & Firebase Deployment

```bash
# Preview the portfolio locally
python3 -m http.server 8766 --directory public

# Deploy static showcase to Firebase Hosting
firebase deploy --only hosting
```
