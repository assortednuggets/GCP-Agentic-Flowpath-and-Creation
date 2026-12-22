-- 1. Cost Attribution & Token Burn per Client / Model
SELECT
  client_id,
  user_tier,
  model,
  COUNT(*) AS total_runs,
  SUM(input_tokens) AS total_input_tokens,
  SUM(output_tokens) AS total_output_tokens,
  ROUND(SUM(estimated_cost_usd), 6) AS total_cost_usd,
  ROUND(APPROX_QUANTILES(total_latency_ms, 100)[OFFSET(95)], 1) AS p95_latency_ms,
  ROUND(AVG(eval_tool_accuracy), 2) AS avg_tool_accuracy,
  COUNTIF(has_error) AS error_count
FROM `adrian-cole-demo.agent_telemetry.agent_runs`
WHERE event_ts >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY client_id, user_tier, model
ORDER BY total_cost_usd DESC;

-- 2. GCS Payload Offload Savings (>256 KiB Protection Audit)
SELECT
  trace_id,
  scenario_id,
  gcs_offload_bytes,
  ROUND(gcs_offload_bytes / 1024.0, 1) AS offload_kib,
  'Offloaded to GCS (avoided 256 KiB Cloud Logging cap)' AS note
FROM `adrian-cole-demo.agent_telemetry.agent_runs`
WHERE gcs_offload_bytes > 0
ORDER BY gcs_offload_bytes DESC;
