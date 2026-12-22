# Product Requirements Document (PRD)
## GCP Agent Observability Studio — End-to-End OpenTelemetry & Google Cloud Observability Showcase

**Version:** 1.1 (Updated with Option 1 Zero-Abuse Capture & Interactive GCP Architecture Blueprint)  
**Date:** December 11, 2026  
**Workspace:** `/Users/adriancole/Documents/GCP_demo`  
**Target Portfolio:** [adrian-cole-demo.web.app](https://adrian-cole-demo.web.app) (Canonical repo: `assortednuggets/AJC-Demo`, Firebase project: `adrian-cole-demo`)  
**Primary Goal:** Job-application showcase demonstrating hands-on production mastery of Google Cloud's native AI Agent Observability stack (OpenTelemetry GenAI semantic conventions, Cloud Trace, GCS payload offloading, Model Armor / Cloud DLP, Cloud Monitoring + GMP, Cloud Logging + Error Reporting, Vertex AI GenAI Evaluation, and BigQuery Log Analytics).

---

## 1. Executive Summary & Strategy

Hiring managers for Cloud/AI Engineering roles want proof of two things:
1. **Architectural Judgment:** You understand *why* GCP consolidates agent telemetry into **Google Cloud Observability** via **OpenTelemetry GenAI semantic conventions** rather than stitching together fragile self-hosted OSS containers (Jaeger + Prometheus + Grafana + ELK + Langfuse).
2. **Hands-On Production Craft:** You have actually instrumented a real multi-step Python agent (`FastAPI` + `LangGraph` / `Google ADK` + `MCP` tool), deployed and executed it on **GCP**, correlated `trace_id` across Trace/Logs/Errors, handled the **256 KiB Cloud Logging payload limit** via **GCS offloading**, enforced **Model Armor / Cloud DLP** guardrails, and queried **Vertex AI Evaluation** + **BigQuery** cost attribution.

Following the proven pattern of **LoRAcle Studio (`#01`)** and **UK Catchment LSTM (`#02`)** on `adrian-cole-demo.web.app`, this project uses a **Locked-In Option 1: "Real GCP Build + Multi-Run Telemetry Capture + Zero-Cost Static Portfolio Showcase" Architecture**:

- **Tier 1 — Real Working GCP Reference App (GitHub Repo + Real GCP Execution):**
  A complete, runnable Python FastAPI + agent + MCP service instrumented with OpenTelemetry GenAI semantic conventions, wired to real GCP backends, with `Dockerfile`, Cloud Run deploy scripts, GKE reference manifests (`infra/gke/`), BigQuery Log Sink SQL, and a Vertex AI Evaluation script.
- **Controlled Multi-Run Telemetry Capture (One-Time Cost <\$2, Ongoing Cost \$0/mo):**
  We deploy/run Tier 1 on GCP **several times across all 4 scenarios** (e.g., 8–12 total real runs) to populate authentic Cloud Trace waterfalls, GCS >256 KiB payload objects, Model Armor/DLP redaction events, Cloud Logging + Error Reporting stack traces, Prometheus/Monitoring time-series, Vertex AI Evaluation scores, and BigQuery cost-attribution rows. We then export the sanitized telemetry artifacts + GCP Console evidence into Tier 2 and **tear down / disable public Cloud Run ingress** so the demo **cannot be abused** and costs **\$0.00/month** ongoing.
- **Tier 2 — Interactive Portfolio Web App (Firebase Hosting at `demos/gcp-observability/index.html`):**
  A self-contained interactive showcase on Firebase Hosting featuring:
  - **Hero Feature — Interactive Google Cloud Architecture Blueprint (Map-Style Diagram):** Styled like official Google Cloud Architecture Center manuals (crisp SVG icons of servers, containers, disks/buckets, security shields, telemetry pipes, and warehouse cylinders connected inside GCP zone boundaries). Hovering any component shows a rich popup tooltip; clicking opens a deep-dive drawer explaining **how that exact component works in this build** (source file, config snippet, real telemetry sample, and cost/design trade-off).
  - **Working Scenario & Layer Toggles:** Powered by the real multi-run captured telemetry so recruiters can switch scenarios, toggle guardrails/payload offload/error injection views, and follow a single `trace_id` end-to-end across every GCP service.

---

## 2. Target Audience & Job-Application Value Proposition

| Audience | What They Look For | How This Demo Delivers It |
|---|---|---|
| **Hiring Manager / VP Eng** | End-to-end production thinking, cost control, security/PII governance, no toy demos. | Interactive architecture flow showing all 4 GCP layers, Model Armor/DLP redaction, GCS >256 KiB payload handling, and BigQuery per-client cost attribution. |
| **Staff / Principal Cloud Engineer** | Real OTel GenAI semantic conventions (`gen_ai.system`, `gen_ai.usage.input_tokens`, `trace_id` log correlation), PromQL, IaC. | Inspectable raw OTLP span JSON, Cloud Logging JSON with `logging.googleapis.com/trace`, PromQL queries for GMP, and clean GitHub repo with Cloud Run + GKE reference manifests. |
| **Live Technical Interviewer** | Ability to walk through a failure mode, latency bottleneck, or prompt injection incident. | 4 clickable realistic incident/workflow scenarios (Multi-step MCP success, Prompt Injection + PII Redaction, Large Payload GCS Offload, Tool Exception → Error Reporting) that cross-highlight across every tab via `trace_id`. |

---

## 3. System Architecture

### 3.1 Production GCP Stack Flow (Tier 1)

```mermaid
flowchart LR
    subgraph RUNTIME["1. Runtime & OTel Instrumentation"]
        CR["Cloud Run (Live Demo)<br/>or GKE (IaC Reference)<br/>FastAPI + LangGraph/ADK + MCP"]
        OTEL["OpenTelemetry + GenAI SemConv<br/>(OpenLLMetry / OpenInference)"]
        CR --> OTEL
    end

    subgraph GUARD["2. Inline Guardrails"]
        MA["Model Armor / Cloud DLP<br/>Prompt Injection & PII Redaction"]
        CR <--> MA
    end

    subgraph TELEM["3. Core GCP Observability"]
        TRACE["Cloud Trace<br/>(Trace Explorer: Agent Spans)"]
        GCS["Cloud Storage (GCS)<br/>Large/Multimodal Payloads (>256 KiB)"]
        LOG["Cloud Logging + Error Reporting<br/>Structured JSON + trace_id + Stack Traces"]
        MON["Cloud Monitoring + GMP<br/>AI Dashboards, Alerts & PromQL"]
    end

    subgraph ANALYTICS["4. Quality & Warehouse Analytics"]
        EVAL["Vertex AI GenAI Evaluation<br/>Groundedness, Tool-Use, Coherence"]
        BQ["BigQuery (Log Sink / Analytics)<br/>Trajectories, Cost Attribution, Drift"]
    end

    OTEL --> TRACE
    OTEL --> GCS
    OTEL --> LOG
    OTEL --> MON
    MA --> LOG
    TRACE --> EVAL
    GCS --> EVAL
    LOG --> BQ
    EVAL --> BQ
```

### 3.2 Portfolio UI & Demo Architecture (Tier 2 — Firebase Hosting)

Follows `AJC-Demo` portfolio conventions:
- Location: `public/demos/gcp-observability/index.html` (plus modular JS/CSS/data JSONs in `public/demos/gcp-observability/`).
- Top-left return button inside `.brand`: exact label **`← Portfolio`** linking to `../../index.html`.
- Top-right controls:
  - Scenario Switcher (4 real captured multi-run scenarios + run selector)
  - Layer / Flow Toggles (e.g., `Show OTLP Spans`, `Show Guardrail Path`, `Show >256 KiB GCS Offload`, `Show Error Path`)
  - **`GitHub Repo`** link + **`Export Trace JSON`** button
- Zero public backend API exposure → **\$0.00/mo ongoing cost** and **immune to bot/token abuse**.

---

## 4. Core Functional Requirements (Interactive Demo Tabs)

To keep the UX clean and scannable (matching LoRAcle Studio's tabbed layout), the demo is organized into **5 focused views**, all synchronized by the active **`trace_id`**:

### Tab 1: Interactive Google Cloud Architecture Blueprint (Hero View — "Manual Wireframe Map")
- **Google Cloud Architecture Center Visual Style:**
  - Full-width, crisp interactive SVG blueprint styled like official Google Cloud reference manuals: clean white/blueprint-grid canvas, subtle GCP boundary zones (`Client / Ingress`, `Cloud Run / GKE Compute`, `Inline Guardrails`, `Google Cloud Observability`, `Evaluation & Analytics`), and distinct vector hardware/service icons (compute containers/servers, security shield, trace waterfall node, Cloud Storage disk/bucket cylinders, Prometheus/Monitoring gauges, Log/Error terminal, Vertex AI spark, BigQuery warehouse).
  - Directional, color-coded data-flow pipes (`HTTPS/JSON`, `OTLP/gRPC`, `>256 KiB Offload`, `Log Sink`, `PromQL Scrape`) with optional animated packet playback when stepping through a scenario.
- **Interactive Map Controls & Hover/Click Popups:**
  - **Hover Popup (Instant Card):** Hovering any server, disk, shield, or service icon pops up a clean floating card summarizing: (1) GCP service role, (2) live metric/status from the active captured run (e.g., `4 spans · 1.42s`, `312 KiB → GCS`, `PII Redacted: 2 fields`), and (3) why it's in the stack.
  - **Click-to-Inspect Build Drawer:** Clicking any node pins a detailed side panel showing:
    - **How it relates to the actual build** (exact repo file path like `app/telemetry/otel_setup.py` or `app/storage/gcs_offload.py`)
    - **Real code / config snippet** (OTel exporter setup, PromQL query, GCS lifecycle rule, or Terraform block)
    - **Captured telemetry payload** for the active `trace_id`
    - **Architecture & Cost Note** (e.g., Cloud Run scale-to-zero vs GKE control plane cost; GCS vs Cloud Logging 256 KiB limit)
- **Layer Filter Toggles & "Play Trace Flow" Button:** Users can toggle individual planes (Tracing, Payload Offload, Guardrails, Metrics/Logs, Eval/Warehouse) or press **Play** to watch a real captured request light up each server, disk, and service in chronological order.

### Tab 2: Cloud Trace Explorer & GCS Payload Offload
- **Waterfall Span Tree:** Replicates Cloud Trace Explorer showing parent/child execution spans (`agent.invoke` → `guardrail.model_armor` → `gen_ai.chat` / `call_llm` → `mcp.tool.execute` → `gen_ai.chat`).
- **Span Detail Panel:** Displays OTel GenAI semantic convention attributes (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.response.finish_reasons`), latency breakdown, and `trace_id` / `span_id`.
- **GCS Payload Offload Inspector:** For scenarios with large context/multimodal payloads (>256 KiB), shows the lightweight pointer logged in Cloud Trace/Logging (`gs://<bucket>/traces/<trace_id>/<span_id>.json`) and lets the user click to expand the full payload + lifecycle/GDPR deletion policy.

### Tab 3: Guardrails (Model Armor & Cloud DLP)
- **Side-by-Side Before/After Inspector:** Shows an incoming user prompt containing simulated PII (e.g., email/SSN/API key) and/or a prompt injection attempt, alongside the sanitized prompt or blocked response.
- **Policy Verdict Badges:** Injection risk score, DLP infoTypes detected (`EMAIL_ADDRESS`, `US_SOCIAL_SECURITY_NUMBER`), latency overhead (ms), and the exact structured audit log emitted to Cloud Logging.

### Tab 4: Metrics, PromQL (GMP), Logs & Error Reporting
- **Cloud Monitoring AI Dashboard:** Interactive charts (Chart.js / SVG) for token consumption (input vs. output), p50/p95 latency, model call counts, and error rate, plus alert policy threshold lines.
- **Managed Prometheus (GMP) Panel:** Displays real `/metrics` scrape output and runnable PromQL query presets (e.g., `histogram_quantile(0.95, sum(rate(agent_llm_duration_seconds_bucket[5m])) by (le, model))`) for FastAPI/container telemetry.
- **Correlated Cloud Logging + Error Reporting:** Filterable structured JSON log stream automatically filtered by the active `trace_id`, plus an **Error Reporting** grouped stack trace card for the tool-failure scenario.

### Tab 5: Vertex AI GenAI Evaluation & BigQuery Analytics
- **Vertex AI Evaluation Scorecard:** Displays online/offline eval metrics for each trace (**Groundedness**, **Tool-Use Accuracy**, **Coherence**, **Safety**) with per-criterion reasoning and pass/fail thresholds.
- **BigQuery Log Analytics & Cost Attribution:** Interactive SQL viewer showing real BigQuery queries over the Cloud Logging sink table (`agent_telemetry.stdout_logs`) with result tables and charts for:
  - Cost attribution by `client_id` / `user_tier` and model
  - Token & latency drift over time
  - Failure-mode breakdown across MCP tools

---

## 5. Showcase Domain & Scenarios ("HydroOps LSTM Agent" — 4 Curated End-to-End Runs)

To tie this showcase cohesively into Adrian's existing portfolio (**UK Catchment LSTM Rainfall-Runoff Simulator**), the instrumented agent acts as a **HydroOps AI Orchestration Agent** wrapped around a simulated **fine-tuned UK-LSTM model hook** and **hydrologic data-ingestion MCP tools** (no live LSTM server required — clean, realistic tool hooks show exactly how a production ML + GenAI agent stack is wired on GCP).

Every scenario is executed for real on Tier 1 across multiple runs (8–12 total traces for rich trend/cost charts) and captured with authentic `trace_id` correlation:

1. **Scenario A — Multi-Step Data Ingestion + Fine-Tuned LSTM Model Hook (Happy Path):**
   - *Prompt:* *"Run a Storm Ciara (+25% rainfall) flood-risk briefing for Catchment 39001 (Thames at Kingston) using latest EA gauge telemetry and the fine-tuned UK-LSTM model."*
   - *Flow:* `agent.invoke` → `guardrail.model_armor` (pass) → `gen_ai.chat` (planner) → `mcp.tool.ingest_ea_telemetry` (data ingestion hook) → `mcp.tool.invoke_finetuned_lstm` (hook to fine-tuned `uk-lstm-camels-gb-v2` endpoint returning NSE/peak-flow forecast) → `gen_ai.chat` (final synthesis).
   - *Proves:* Clean OTel GenAI span hierarchy, tool & fine-tuned model hook tracing, token accounting, and high Vertex AI Evaluation scores (Groundedness, Tool-Use Accuracy, Coherence).
2. **Scenario B — Prompt Injection + Operator PII Redaction (Model Armor / Cloud DLP):**
   - *Prompt:* Field-operator request containing mock PII (email, phone, API token) plus an embedded prompt-injection attempt trying to exfiltrate internal GCS bucket configs.
   - *Flow:* Inline **Cloud DLP** redacts PII infoTypes before telemetry/inference; **Model Armor** flags and blocks the injection before any MCP tool or LSTM hook executes, emitting a structured security audit log linked by `trace_id`.
   - *Proves:* Defense-in-depth guardrails, zero-leakage auditability, and short-circuited LLM/tool cost.
3. **Scenario C — Large Multi-Catchment Ingestion Payload (>256 KiB → GCS Offload):**
   - *Prompt:* *"Ingest the full 7-year CAMELS-GB v2 catchment series and WFD Cycle 3 GeoJSON metadata for the Dungeness/Thames comparison and summarize anomalies."*
   - *Flow:* The `mcp.tool.ingest_catchment_bundle` response (~340 KiB) exceeds Cloud Logging's **256 KiB** entry limit. The OTel payload hook automatically offloads the full JSON to `gs://<bucket>/traces/<trace_id>/<span_id>.json`, writes only the lightweight GCS URI + byte size + SHA-256 into Cloud Trace/Logging, and exposes click-to-inspect payload preview + granular deletion policy in the UI.
   - *Proves:* Production handling of multimodal/large context payloads on GCP.
4. **Scenario D — Upstream Data Ingestion Timeout & Retry (Error Reporting + GMP Alerting):**
   - *Prompt:* Real-time telemetry refresh during a simulated Environment Agency API 504 outage.
   - *Flow:* `mcp.tool.ingest_ea_telemetry` raises `IngestionTimeoutError`, retries with exponential backoff, emits structured JSON error logs correlated with `trace_id`, groups the Python stack trace in **Cloud Error Reporting**, triggers a p95 latency/error-rate spike in **Managed Prometheus (GMP)** & **Cloud Monitoring**, and records a degraded **Vertex AI Tool-Use** score in **BigQuery**.
   - *Proves:* Full-stack incident observability from Python stack trace to PromQL alert to quality drift.

---

## 6. How to Build It & Cost Breakdown

### 6.1 Recommended Build & Hosting Strategy

| Component | Recommended Choice | Why |
|---|---|---|
| **Compute (Tier 1 Live Agent)** | **Cloud Run** (scale-to-zero, `min-instances=0`, `max-instances=1`) | Truly \$0 idle cost. Include GKE + GMP `PodMonitoring` YAML in `infra/gke/` so you demonstrate GKE fluency without paying ~\$73+/mo for an idle GKE control plane. |
| **Agent Framework** | **FastAPI + LangGraph** (or **Google ADK**) + simple local/HTTP **MCP server** | Directly matches `gcp stack.txt` (`FastAPI + LangGraph + OTel` or `Google ADK`). |
| **Telemetry Capture** | Run real scenarios against your GCP project (`adrian-cole-demo` or a dedicated demo project), verify in GCP Console, and export sanitized real JSON fixtures for Tier 2. | Guarantees 100% authentic schemas, real `trace_id`s, and real GCP Console screenshots as proof. |
| **Portfolio Hosting (Tier 2)** | **Firebase Hosting** (`adrian-cole-demo.web.app`) | Already configured in `AJC-Demo`; instant global CDN, \$0/mo. |

### 6.2 Realistic Cost Breakdown (USD / Month)

| Option | Monthly Cost | What You Get | Risk / Trade-off |
|---|---|---|---|
| **Option 1: Static Replay from Real GCP Runs (Recommended Default)** | **~\$0.00 / mo** (one-time ~\$0.50–\$2 during build/capture) | Full interactive Firebase demo backed by real captured GCP telemetry + full runnable Terraform/Python GitHub repo + real GCP Console screenshots. | Zero runaway billing risk; recruiters cannot type arbitrary live prompts unless you spin up Cloud Run for interviews. |
| **Option 2: Hybrid — Static Replay Default + Rate-Limited Live Cloud Run Toggle** | **~\$0.50 – \$5.00 / mo** (with \$5 budget alert + 50 req/day cap) | Everything in Option 1, PLUS a live Cloud Run endpoint (`min-instances=0`, `gemini-2.5-flash`) you can toggle on during interviews or let recruiters try live. | Needs a simple rate limiter / API-key gate or daily quota cap to prevent bot abuse on Gemini API / DLP. |
| **Option 3: Always-On GKE + Live Model Armor + Online Vertex Evals on every click** | **\$120 – \$250+ / mo** | Enterprise-grade persistent cluster. | **Not recommended** for a personal portfolio; GKE control plane + nodes burn budget while idle. Represent GKE via IaC manifests instead. |

**Service-by-Service Free Tier Notes (for Option 1 & Option 2):**
- **Cloud Run:** Free tier = 2M requests, 360k vCPU-sec/mo → **\$0**
- **Cloud Trace:** Free tier = 2.5M spans/mo → **\$0**
- **Cloud Logging:** Free tier = 50 GiB/mo → **\$0**
- **Cloud Monitoring / GMP:** Free tier = 150 MiB metrics/mo → **\$0**
- **BigQuery:** Free tier = 10 GB storage, 1 TB queries/mo → **\$0**
- **Cloud Storage (GCS):** <100 MB payloads with 30-day lifecycle → **<\$0.01/mo**
- **Gemini API (`gemini-2.5-flash`) / Vertex AI Eval / DLP:** Pay-as-you-go pennies for dev runs + batch evals (**<\$2 total** to generate all real demo artifacts).

---

## 7. Non-Functional Requirements & Guardrails
- **Security & Secret Hygiene:** Never commit GCP service account keys, API keys, or real PII. Use Workload Identity / ADC locally and Cloud Run service accounts in GCP.
- **Portfolio Consistency:** Clean light/slate technical aesthetic matching `LoRAcle Studio` and `AJC-Demo`, responsive layout, zero broken external links, and mandatory **`← Portfolio`** button on the top far left.
- **Reproducibility:** One-command local run (`uv` / `docker compose`) and one-command Cloud Run deploy script in the GitHub repo so any technical interviewer can verify the code in 2 minutes.

---

## 8. Finalized Decisions (Approved for Build)
- **Deployment & Cost:** Option 1 — Full real GCP build + controlled multi-run capture (8–12 runs across all 4 scenarios for rich telemetry & drift/cost charts) → export artifacts to Firebase Hosting → tear down / disable public endpoint (**\$0.00/mo ongoing**, zero abuse risk).
- **GCP Project:** `adrian-cole-demo` (all temporary resources labeled `app=gcp-agent-obs-demo` with one-command `scripts/teardown.sh`).
- **Hero Visual:** Interactive Google Cloud Architecture Center–style blueprint ("manual wireframe" with servers, containers, disks/buckets, shields, and connected pipes) with map-like hover popups and click-to-inspect build drawers.
- **Domain Storyline:** **HydroOps LSTM Agent** — executes the **real 332 KB UK-LSTM ONNX model** via Python `onnxruntime` + real CAMELS-GB v2 / EA telemetry MCP tools, instrumented end-to-end with OpenTelemetry GenAI semantic conventions.
- **Portfolio Placement:** **`#01`** on `adrian-cole-demo.web.app` (shifting existing demos to `02` LoRAcle Studio, `03` UK LSTM, `04` SCS Runoff, `05` Debris Flow, `06` Peatland OPTRAM, with mandatory `← Portfolio` on top far left).
- **Agent Framework:** `FastAPI + LangGraph + OpenLLMetry/OTel` (exact match to `gcp stack.txt`) plus a side-by-side **Google ADK** OTel instrumentation snippet in the blueprint drawer.
