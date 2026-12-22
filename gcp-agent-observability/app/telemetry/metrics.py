"""Prometheus metrics scraped by Google Cloud Managed Service for Prometheus (GMP)."""
from __future__ import annotations

from prometheus_client import Counter, Histogram, generate_latest

LLM_REQUESTS_TOTAL = Counter(
    "hydroops_llm_requests_total",
    "Total LLM calls executed by the HydroOps agent",
    ["model", "operation", "status"],
)

LLM_TOKENS_TOTAL = Counter(
    "hydroops_llm_tokens_total",
    "Total prompt and completion tokens consumed",
    ["model", "token_type"],
)

LLM_DURATION_SECONDS = Histogram(
    "hydroops_llm_duration_seconds",
    "LLM call latency in seconds",
    ["model", "operation"],
    buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0),
)

MCP_TOOL_DURATION_SECONDS = Histogram(
    "hydroops_mcp_tool_duration_seconds",
    "MCP tool execution latency in seconds",
    ["tool_name", "status"],
    buckets=(0.005, 0.015, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5),
)

GUARDRAIL_EVENTS_TOTAL = Counter(
    "hydroops_guardrail_events_total",
    "Model Armor and Cloud DLP guardrail verdicts",
    ["service", "verdict"],
)

GCS_OFFLOAD_BYTES_TOTAL = Counter(
    "hydroops_gcs_offload_bytes_total",
    "Total payload bytes offloaded to Cloud Storage (>256 KiB protection)",
)


def render_prometheus_metrics() -> str:
    return generate_latest().decode("utf-8")
