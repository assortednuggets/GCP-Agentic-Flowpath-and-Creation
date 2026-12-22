-- BigQuery Log Analytics / Log Sink dataset & partitioned table for long-term agent trajectories
CREATE SCHEMA IF NOT EXISTS `adrian-cole-demo.agent_telemetry`
OPTIONS (
  location = "europe-west2",
  description = "Long-term warehouse for HydroOps LSTM Agent logs, traces, cost attribution, and drift analytics"
);

CREATE TABLE IF NOT EXISTS `adrian-cole-demo.agent_telemetry.agent_runs` (
  event_ts TIMESTAMP,
  trace_id STRING,
  scenario_id STRING,
  client_id STRING,
  user_tier STRING,
  model STRING,
  basin_id STRING,
  input_tokens INT64,
  output_tokens INT64,
  estimated_cost_usd FLOAT64,
  total_latency_ms FLOAT64,
  lstm_inference_ms FLOAT64,
  guardrail_action STRING,
  gcs_offload_bytes INT64,
  has_error BOOL,
  eval_groundedness FLOAT64,
  eval_tool_accuracy FLOAT64,
  eval_coherence FLOAT64
)
PARTITION BY DATE(event_ts)
CLUSTER BY client_id, model, scenario_id;
