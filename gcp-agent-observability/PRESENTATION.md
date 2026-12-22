# Presentation Deck & Speaker Notes
## GCP Agent Observability Studio — End-to-End OpenTelemetry & Google Cloud Production Stack

**Live Demo URL:** `https://adrian-cole-demo.web.app/demos/gcp-observability/index.html`  
**Portfolio URL:** `https://adrian-cole-demo.web.app` (Demo `#01`)  
**Target Duration:** 8–12 minutes (plus Q&A)  
**Blueprint Image Asset:** `public/assets/previews/gcp_observability_preview.svg`

---

## Slide 1 — Title & Executive Problem Statement

### Visual to Show
- Portfolio Hero / Card `#01` preview image (`gcp_observability_preview.svg`) or live landing view of **Tab 1**.

### On-Slide Bullets
- **Title:** Production AI Agent Observability on Google Cloud
- **Subtitle:** Native OpenTelemetry GenAI Semantic Conventions wrapping a Real UK-LSTM ONNX Model & Hydrologic MCP Tools
- **The Problem:** Most agent demos stitch together 4–5 separate self-hosted OSS tools (Jaeger + Prometheus + Grafana + ELK + Langfuse) — creating ops overhead, broken trace correlation, and blind spots on prompt payloads and cost.
- **The GCP Solution:** Instrument once with **OpenTelemetry (OTel) GenAI Semantic Conventions** and route telemetry natively into **Google Cloud Observability**, **GCS**, **Model Armor/DLP**, **Vertex AI Evaluation**, and **BigQuery**.

### Speaker Notes (What to Say)
> "When you move an AI agent from a notebook to production, the hardest part isn't the prompt — it's knowing *why* an agent was slow, *what* a tool returned, *whether* PII leaked, *how much* each client is costing you, and *whether* answer quality is drifting.
>
> Instead of stitching together five separate open-source containers, Google Cloud has consolidated agent telemetry around native **OpenTelemetry GenAI semantic conventions**. To prove this end-to-end, I built **HydroOps LSTM Agent** — a FastAPI + LangGraph agent that wraps my actual 332 KB fine-tuned UK-LSTM ONNX rainfall-runoff model and hydrologic data-ingestion MCP tools — ran 6 real multi-scenario traces exported live to my `adrian-cole-demo` GCP project, and built an interactive blueprint to walk through every single component."

---

## Slide 2 — The Complete GCP Architecture Blueprint (Part-by-Part Walkthrough)

### Visual to Show
- **Tab 1: Interactive Google Cloud Architecture Blueprint** (`All Stack Layers` active) — or static diagram `gcp_observability_preview.svg`.
- *Live Tip:* Hover over each icon as you mention it so the dark tooltip pops up with live captured metrics; click **▶ Play Trace Flow** to animate a request across the servers, disks, and shields.

### Explaining Every Component in the Diagram (Left → Right)

| # | Diagram Icon / Component | What It Is in GCP | How It Works in This Actual Build |
|---|---|---|---|
| **1** | **HydroOps Client** *(Laptop/Terminal)* | Ingress / API Caller | Sends `POST /agent/run` with `client_id` (e.g., `env-agency-uk`), `user_tier`, catchment `basin_id`, and storm perturbation (`+25% rain, +1°C`). Tags propagate all the way into BigQuery cost attribution. |
| **2** | **Model Armor + Cloud DLP** *(Red Security Shield)* | Inline Guardrail Layer | Runs as the very first LangGraph node *before* any LLM or MCP tool fires. Cloud DLP redacts PII (`EMAIL_ADDRESS`, `PHONE_NUMBER`, `API_KEY`); Model Armor scores prompt-injection risk and short-circuits attacks. |
| **3** | **Cloud Run / GKE** *(Blue Server Rack)* | Container Runtime + OTel SDK | Hosts FastAPI + LangGraph `StateGraph` instrumented with OTel GenAI Semantic Conventions (`gen_ai.system`, `gen_ai.usage.*`). Cloud Run scales to zero (`$0` idle); GKE manifests + GMP `PodMonitoring` are included in `infra/gke/` for enterprise parity. |
| **4** | **MCP Tools + UK-LSTM ONNX** *(Teal AI Chip)* | Data Ingestion & Fine-Tuned Model Hook | Executes two real MCP tools: `ingest_ea_telemetry` (2,922 daily CAMELS-GB v2 records) and `invoke_finetuned_lstm`, which runs the **real 332 KB `uk_lstm.onnx` model** on CPU in ~31 ms (`$0` GPU cost). |
| **5** | **Cloud Trace** *(Blue Waterfall Tree)* | Distributed Agent Tracing | Receives live OTLP spans via `CloudTraceSpanExporter(project_id='adrian-cole-demo')`. Visualizes the exact parent-child tree across planner LLM, guardrails, MCP tools, and synthesizer LLM. |
| **6** | **Cloud Storage (GCS)** *(Amber Storage Disk)* | Large / Multimodal Payload Store | Cloud Logging has a hard **256 KiB** entry limit. Any tool/prompt payload ≥200 KiB (like Scenario C's WFD Cycle 3 GeoJSON bundle) is automatically offloaded to `gs://.../traces/<trace_id>/<span_id>.json` with a SHA-256 hash and 30-day lifecycle/GDPR deletion policy. |
| **7** | **Cloud Monitoring + GMP** *(Green Gauge)* | AI Dashboards & Managed Prometheus | Auto-derives token burn, p95 latency, and error-rate dashboards, while **Google Cloud Managed Service for Prometheus (GMP)** scrapes `/metrics` using standard PromQL without managing Prometheus servers. |
| **8** | **Cloud Logging + Error Reporting** *(Red Log Sheet)* | Correlated Logs & Stack Grouping | Emits structured JSON logs tagged with `logging.googleapis.com/trace` so every log line clicks straight back to its trace. Python exceptions emit `ReportedErrorEvent` payloads so Error Reporting groups stack traces automatically. |
| **9** | **Vertex AI GenAI Evaluation** *(Purple Spark)* | Managed Offline & Online Evals | Scores logged traces and GCS payloads on **Groundedness, Tool-Use Accuracy, Coherence, and Safety** (1–5 scale) to detect regressions and tool-failure quality drops. |
| **10** | **BigQuery Log Analytics** *(Blue Warehouse Cylinder)* | Long-Term Analytics & FinOps | Ingests structured logs via Log Sinks into a partitioned/clustered warehouse (`agent_telemetry.agent_runs`) for SQL cost attribution per client/model, p95 latency trends, and drift analysis. |

### Speaker Notes (What to Say)
> "This blueprint is laid out like a Google Cloud Architecture Center manual in four vertical zones: **Ingress**, **Runtime & Guardrails**, **Google Cloud Observability**, and **Evaluation & Warehouse Analytics**.
>
> A request enters from the client on the left, immediately hits **Model Armor and Cloud DLP** to strip PII and block prompt injections, then enters our **Cloud Run** container running FastAPI and LangGraph. The agent calls our **MCP tools** — including real CPU inference on the 332 KB UK-LSTM ONNX model.
>
> Every step emits standardized **OpenTelemetry GenAI** telemetry: spans go to **Cloud Trace**, payloads over 256 KiB offload to **Cloud Storage**, Prometheus histograms are scraped by **Managed Prometheus (GMP)** into **Cloud Monitoring**, and structured JSON logs with the exact same `trace_id` flow into **Cloud Logging** and **Error Reporting**. Finally, **Vertex AI Evaluation** scores trace quality and **BigQuery** aggregates long-term cost and drift by client."

---

## Slide 3 — Tab 2: Cloud Trace Explorer, Real UK-LSTM Inference & GCS Payload Offload

### Visual to Show
- **Screenshot / Live View of Tab 2 (`Cloud Trace Explorer & GCS Offload`)**:
  - First with **Scenario A (Thames 39001)** selected → shows the 6-span waterfall, OTel GenAI attributes (`gen_ai.usage.input_tokens`, `ml.inference.latency_ms`), and the **real UK-LSTM Storm Ciara hydrograph** (`4.248` → `5.673 mm/d`, `+33.54%` in `30.87 ms`).
  - Second with **Scenario C (Large WFD GeoJSON Bundle)** selected → shows the amber **`OFFLOADED TO GCS`** card comparing payload size against Cloud Logging's 256 KiB cap.

### On-Slide Bullets
- **End-to-End Span Waterfall:** Root `agent.invoke.hydroops_lstm` → `guardrail.model_armor_and_dlp` → `gen_ai.chat.planner` → `mcp.tool.ingest_ea_telemetry` → `mcp.tool.invoke_finetuned_lstm` → `gen_ai.chat.synthesizer`.
- **Standardized OTel GenAI Attributes:** `gen_ai.system=gcp.vertex_ai`, `gen_ai.request.model=gemini-2.5-flash`, input/output tokens, finish reasons — works identically for **LangGraph (OpenLLMetry)** or **Google ADK**.
- **Real Model Execution:** `mcp.tool.invoke_finetuned_lstm` ran the real `uk_lstm.onnx` weights in `30.87 ms` on CPU.
- **Avoiding the 256 KiB Logging Trap:** Large geospatial/multimodal tool outputs automatically offload to **GCS** (`gs://adrian-cole-demo-agent-payloads/traces/<trace_id>/...`), leaving only a lightweight URI + SHA-256 pointer in Cloud Trace and Cloud Logging.

### Speaker Notes (What to Say)
> "Here in Tab 2, you're looking at a real OpenTelemetry waterfall exported live to `adrian-cole-demo` Cloud Trace. Every single bar is a real span with millisecond offsets. Clicking `gen_ai.chat.planner` shows the exact OTel GenAI semantic conventions — model name, temperature, input/output tokens — and clicking `mcp.tool.invoke_finetuned_lstm` shows the real UK-LSTM ONNX hydrograph where +25% Storm Ciara rainfall pushed Thames peak discharge up 33.54% in 31 milliseconds.
>
> Now watch what happens when we switch to **Scenario C**, where the agent ingests a large DEFRA WFD Cycle 3 GeoJSON water-body bundle. Cloud Logging drops or truncates entries over **256 KiB**. Our middleware catches anything over 200 KiB, writes the raw payload to **Cloud Storage** with a SHA-256 hash and a 30-day GDPR deletion policy, and logs only the `gs://` pointer in the trace."

---

## Slide 4 — Tab 3: Inline Guardrails — Model Armor & Cloud DLP

### Visual to Show
- **Screenshot / Live View of Tab 3 (`Model Armor & Cloud DLP Guardrails`)**:
  - Select **Scenario B (`Prompt Injection + PII Redaction`)** → shows red `BLOCK` badge (`injection_score: 0.96`), side-by-side raw vs. DLP-sanitized prompt with highlighted `[REDACTED:EMAIL_ADDRESS]`, `[REDACTED:PHONE_NUMBER]`, `[REDACTED:API_KEY]` tags, and the structured security audit log.
  - Mention **Scenario B2 (`DLP Redacted · Allowed`)** → shows `REDACT_AND_ALLOW` where PII is safely stripped while the valid Severn `54001` forecast still succeeds.

### On-Slide Bullets
- **Defense in Depth Before the LLM:** Runs inline before the planner LLM or any MCP tool executes.
- **Cloud DLP:** Detects and masks `EMAIL_ADDRESS`, `PHONE_NUMBER`, and `API_KEY` infoTypes *before* prompts ever reach Cloud Logging or Gemini.
- **Model Armor:** Scores prompt-injection / secret-exfiltration attempts (`0.96`) and blocks execution — saving LLM tokens and preventing tool abuse.
- **Full Auditability:** Every verdict emits a `WARNING` structured audit log tied to the exact `trace_id`.

### Speaker Notes (What to Say)
> "In production, you cannot let raw user prompts land in your logs or reach your tools unchecked. In **Scenario B**, an external contractor submits a prompt containing an email, mobile number, and live API key — *plus* an embedded prompt injection trying to dump internal GCS credentials.
>
> **Cloud DLP** redacts all three PII entities immediately, **Model Armor** scores the injection at 0.96 and returns `BLOCK`, and the LangGraph router short-circuits the graph. Zero LLM tokens are wasted, zero MCP tools fire, and security gets a clean structured audit log correlated by `trace_id`. In **Scenario B2**, when a legitimate operator accidentally includes their email and phone number without an attack, DLP redacts the PII and allows the Severn catchment forecast to complete normally."

---

## Slide 5 — Tab 4: Cloud Monitoring, Managed Prometheus (GMP), Logs & Error Reporting

### Visual to Show
- **Screenshot / Live View of Tab 4 (`Monitoring, GMP PromQL & Error Reporting`)** with **Scenario D (`Upstream EA API 504 Timeout`)** selected:
  - Left pane: Interactive **PromQL query presets** (`histogram_quantile(0.95, ...)`) + real scraped Prometheus `/metrics` output.
  - Right pane: Trace-correlated **Cloud Logging** JSON entries + red **Cloud Error Reporting** grouped Python `IngestionTimeoutError` stack trace.

### On-Slide Bullets
- **Managed Service for Prometheus (GMP):** Scrapes FastAPI's `/metrics` endpoint via GKE `PodMonitoring` CRD (`infra/gke/pod_monitoring.yaml`) — standard PromQL alerting with zero Prometheus servers to manage.
- **Automatic `trace_id` Log Correlation:** Every structured JSON log includes `logging.googleapis.com/trace` and `logging.googleapis.com/spanId`.
- **Cloud Error Reporting:** Scenario D simulates an Environment Agency API `HTTP 504` outage. After 2 exponential-backoff retries, the agent logs a `ReportedErrorEvent` JSON payload so GCP automatically groups the Python stack trace and triggers an actionable alert.

### Speaker Notes (What to Say)
> "When an incident happens at 2 AM, engineers need metrics, logs, and stack traces connected — not siloed. On the left, our FastAPI service exposes real Prometheus histograms at `/metrics` for **Google Cloud Managed Service for Prometheus (GMP)**, so we can run standard PromQL queries like p95 MCP tool latency or error rate alerts without running a Prometheus cluster.
>
> On the right, look at **Scenario D**: the upstream Environment Agency API returns HTTP 504. Our MCP tool retries twice with backoff, records the exception on the OTel span, and emits a structured `ReportedErrorEvent` to **Cloud Logging**. **Cloud Error Reporting** automatically groups the Python stack trace, while the agent safely skips LSTM inference instead of hallucinating a flood forecast on stale data."

---

## Slide 6 — Tab 5: Vertex AI GenAI Evaluation & BigQuery FinOps Analytics

### Visual to Show
- **Screenshot / Live View of Tab 5 (`Vertex AI Evaluation & BigQuery Analytics`)**:
  - Top: **Vertex AI Evaluation Scorecard** comparing Scenario A (`4.95/5 PASS`) vs. Scenario D (`Tool-Use Accuracy 2.3/5 WARN_DEGRADED`).
  - Bottom: **BigQuery Cost Attribution SQL** + live aggregated table by `client_id` (`env-agency-uk`, `defra-flood-ops`, `severn-trent-water`, `external-contractor-portal`), tokens, p95 latency, GCS offload KiB, and USD cost.

### On-Slide Bullets
- **Closed-Loop Quality Monitoring (Vertex AI Evaluation):** Runs managed offline batch evaluations against logged traces & GCS payloads on 4 criteria: **Groundedness**, **Tool-Use Accuracy**, **Coherence**, and **Safety**.
- **Catches Silent Regressions:** Immediately flags Scenario D's degraded tool-use accuracy (`2.3/5`) even though the fallback message remained coherent (`4.5/5`).
- **BigQuery Log Analytics & FinOps:** Log Sinks stream structured telemetry into a partitioned/clustered BigQuery table (`agent_telemetry.agent_runs`), enabling SQL chargebacks by `client_id`, model cost tracking, and long-term latency/quality drift analysis.

### Speaker Notes (What to Say)
> "Traces tell you *what* ran; **Vertex AI Evaluation** tells you *whether the answer was actually good*. Running offline batch evaluations against logged traces keeps costs at pennies while scoring Groundedness, Tool-Use Accuracy, Coherence, and Safety. Notice how Scenario A scores 4.95/5 because the synthesis matches our real UK-LSTM output to two decimal places, whereas Scenario D immediately flags `WARN_DEGRADED` on Tool-Use Accuracy.
>
> Below that, **BigQuery** via Cloud Logging Log Sinks turns operational telemetry into FinOps and product intelligence — letting leadership query exact token burn, p95 latency, GCS offload volume, and USD cost per client with standard SQL."

---

## Slide 7 — Production Architecture, Cost Engineering & Interview Q&A Cheat Sheet

### Visual to Show
- Top KPI strip showing **`$0.00 / mo`** ongoing portfolio cost + `infra/cloudrun/service.yaml` vs. `infra/gke/deployment.yaml` comparison.

### On-Slide Bullets
- **Smart Compute Choice:** Deployed via **Cloud Run** (`minScale: 0`, scale-to-zero) instead of an always-on GKE cluster (saves ~\$73+/mo idle control-plane cost), while providing full GKE + GMP `PodMonitoring` YAML in `infra/gke/` for enterprise workloads.
- **Zero-Abuse Portfolio Pattern:** Captured 6 authentic multi-scenario runs live against `adrian-cole-demo` Cloud Trace & Cloud Logging, froze the sanitized artifacts into Firebase Hosting, and kept public LLM endpoints off — **\$0.00/mo ongoing cost** and zero bot-abuse risk.
- **GCP Free-Tier Scaling Math:** Cloud Trace (2.5M spans/mo), Cloud Logging (50 GiB/mo), GMP (150 MiB/mo), BigQuery (10 GB / 1 TB queries/mo), and Cloud Run (2M req/mo) keep low-to-medium production pilots near **\$0–\$5/mo**.

### Likely Interview Questions & Crisp Answers
1. **"Why OpenTelemetry instead of LangSmith / Langfuse?"**
   > *"OTel GenAI semantic conventions avoid vendor lock-in and unify LLM traces with infrastructure traces (Cloud Run, MCP servers, databases) inside Google Cloud Observability — one `trace_id` connects Trace, Logging, Error Reporting, and BigQuery."*
2. **"Why offload payloads to GCS instead of putting full prompts in Cloud Logging?"**
   > *"Cloud Logging enforces a 256 KiB entry limit and isn't designed for granular per-user GDPR deletion of multimodal/GeoJSON payloads. Writing payloads ≥200 KiB to GCS with a SHA-256 URI pointer keeps logs fast, cheap, and compliant."*
3. **"How would this change if we moved from LangGraph to Google ADK?"**
   > *"The observability backend doesn't change at all — Google ADK emits the exact same OTel GenAI semantic conventions directly to `telemetry.googleapis.com`, so Cloud Trace, Cloud Monitoring, Vertex Eval, and BigQuery work identically."*
