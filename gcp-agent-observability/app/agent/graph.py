"""LangGraph StateGraph for the HydroOps LSTM Agent with OTel GenAI Semantic Conventions."""
from __future__ import annotations

import time
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph
from opentelemetry import trace
from opentelemetry.trace import Status, StatusCode

from app.config import settings
from app.guardrails.model_armor_dlp import inspect_prompt
from app.telemetry.logging_setup import cloud_logger
from app.telemetry.metrics import LLM_DURATION_SECONDS, LLM_REQUESTS_TOTAL, LLM_TOKENS_TOTAL
from app.telemetry.otel_setup import current_trace_context
from app.tools.mcp_hydrology import (
    IngestionTimeoutError,
    mcp_ingest_catchment_bundle,
    mcp_ingest_ea_telemetry,
    mcp_invoke_finetuned_lstm,
)


class AgentState(TypedDict, total=False):
    scenario_id: str
    client_id: str
    user_tier: str
    prompt: str
    basin_id: str
    rain_scale_pct: float
    temp_shift_c: float
    urban_shift_pct: float
    include_large_bundle: bool
    simulate_timeout: bool
    guardrail: dict[str, Any]
    plan: dict[str, Any]
    ea_telemetry: dict[str, Any]
    lstm_forecast: dict[str, Any]
    bundle_result: dict[str, Any]
    error: str | None
    final_answer: str
    total_input_tokens: int
    total_output_tokens: int
    estimated_cost_usd: float
    trace_id: str


def _emit_llm_span(
    operation: str,
    model: str,
    input_tokens: int,
    output_tokens: int,
    prompt_preview: str,
    response_preview: str,
    simulated_latency_s: float = 0.08,
) -> None:
    """Emit an OpenTelemetry GenAI Semantic Convention `call_llm` span + GMP metrics."""
    tracer = trace.get_tracer("hydroops.llm")
    with tracer.start_as_current_span(f"gen_ai.chat.{operation}") as span:
        t0 = time.perf_counter()
        time.sleep(simulated_latency_s)
        elapsed = time.perf_counter() - t0

        # OpenTelemetry GenAI Semantic Conventions (v1.28+)
        span.set_attribute("gen_ai.system", "gcp.vertex_ai")
        span.set_attribute("gen_ai.operation.name", "chat")
        span.set_attribute("gen_ai.request.model", model)
        span.set_attribute("gen_ai.request.temperature", 0.2)
        span.set_attribute("gen_ai.request.max_tokens", 1024)
        span.set_attribute("gen_ai.usage.input_tokens", input_tokens)
        span.set_attribute("gen_ai.usage.output_tokens", output_tokens)
        span.set_attribute("gen_ai.response.finish_reasons", ["stop"])
        span.add_event("gen_ai.content.prompt", {"gen_ai.prompt": prompt_preview[:400]})
        span.add_event("gen_ai.content.completion", {"gen_ai.completion": response_preview[:400]})

        LLM_REQUESTS_TOTAL.labels(model=model, operation=operation, status="ok").inc()
        LLM_TOKENS_TOTAL.labels(model=model, token_type="input").inc(input_tokens)
        LLM_TOKENS_TOTAL.labels(model=model, token_type="output").inc(output_tokens)
        LLM_DURATION_SECONDS.labels(model=model, operation=operation).observe(elapsed)


def guardrail_node(state: AgentState) -> AgentState:
    verdict = inspect_prompt(state["prompt"])
    return {"guardrail": verdict.to_dict()}


def route_after_guardrail(state: AgentState) -> str:
    if state["guardrail"]["action"] == "BLOCK":
        return "blocked"
    return "planner"


def blocked_node(state: AgentState) -> AgentState:
    verdict = state["guardrail"]
    return {
        "final_answer": (
            f"Request blocked by Google Cloud Model Armor (injection_score={verdict['injection_score']}). "
            f"Detected PII ({len(verdict['pii_findings'])} item(s)) was redacted by Cloud DLP prior to audit logging. "
            "No downstream MCP tools or UK-LSTM model hooks were invoked."
        ),
        "total_input_tokens": 0,
        "total_output_tokens": 0,
        "estimated_cost_usd": 0.0001,
    }


def planner_llm_node(state: AgentState) -> AgentState:
    sanitized = state["guardrail"]["sanitized_prompt"]
    tools_to_call = ["ingest_ea_telemetry", "invoke_finetuned_lstm"]
    if state.get("include_large_bundle"):
        tools_to_call.append("ingest_catchment_bundle")

    plan = {
        "basin_id": state.get("basin_id", "39001"),
        "tools": tools_to_call,
        "rain_scale_pct": state.get("rain_scale_pct", 25.0),
        "temp_shift_c": state.get("temp_shift_c", 1.0),
        "urban_shift_pct": state.get("urban_shift_pct", 0.0),
    }

    in_tok = 412 + len(sanitized) // 3
    out_tok = 118
    _emit_llm_span(
        operation="planner",
        model=settings.primary_model,
        input_tokens=in_tok,
        output_tokens=out_tok,
        prompt_preview=sanitized,
        response_preview=f"TOOL_PLAN: {tools_to_call} for basin={plan['basin_id']}",
        simulated_latency_s=0.07,
    )
    return {
        "plan": plan,
        "total_input_tokens": in_tok,
        "total_output_tokens": out_tok,
    }


def mcp_tools_node(state: AgentState) -> AgentState:
    basin_id = state["plan"]["basin_id"]
    updates: AgentState = {"error": None}
    try:
        ea = mcp_ingest_ea_telemetry(
            basin_id=basin_id,
            simulate_timeout=bool(state.get("simulate_timeout")),
        )
        updates["ea_telemetry"] = ea

        forecast = mcp_invoke_finetuned_lstm(
            basin_id=basin_id,
            rain_scale_pct=float(state["plan"]["rain_scale_pct"]),
            temp_shift_c=float(state["plan"]["temp_shift_c"]),
            urban_shift_pct=float(state["plan"]["urban_shift_pct"]),
        )
        updates["lstm_forecast"] = forecast

        if state.get("include_large_bundle"):
            bundle = mcp_ingest_catchment_bundle(basin_id=basin_id)
            updates["bundle_result"] = bundle
    except IngestionTimeoutError as exc:
        updates["error"] = str(exc)
    return updates


def synthesizer_llm_node(state: AgentState) -> AgentState:
    model = settings.primary_model
    if state.get("error"):
        answer = (
            f"HydroOps alert: Upstream data ingestion failed ({state['error']}). "
            "Exception logged with trace_id correlation to Cloud Error Reporting; "
            "fine-tuned UK-LSTM inference was skipped to prevent stale-data forecast drift."
        )
        in_tok = 520
        out_tok = 94
        _emit_llm_span(
            operation="synthesizer_fallback",
            model=model,
            input_tokens=in_tok,
            output_tokens=out_tok,
            prompt_preview=f"Synthesize error fallback for: {state['error']}",
            response_preview=answer,
            simulated_latency_s=0.06,
        )
    else:
        fc = state["lstm_forecast"]
        ea = state["ea_telemetry"]
        bundle_note = ""
        if state.get("bundle_result"):
            ref = state["bundle_result"]["payload_ref"]
            bundle_note = (
                f" Large WFD Cycle 3 bundle ({ref['bytes_size']:,} B, {state['bundle_result']['feature_count']} water bodies) "
                f"was automatically offloaded to {ref['gcs_uri']} to stay below Cloud Logging's 256 KiB limit."
            )
        answer = (
            f"Forecast briefing for {fc['basin_name']} ({fc['window_start']} to {fc['window_end']}): "
            f"Ingested {ea['records_ingested']:,} validated CAMELS-GB v2 daily records and executed real UK-LSTM ONNX "
            f"inference ({fc['model_id']}) in {fc['inference_ms']} ms. Under +{fc['rain_scale_pct']}% rainfall and "
            f"+{fc['temp_shift_c']}°C warming, peak specific discharge shifts from {fc['baseline_peak_mm']} mm/d to "
            f"{fc['scenario_peak_mm']} mm/d ({fc['peak_shift_pct']:+.2f}%).{bundle_note}"
        )
        in_tok = 860 if not state.get("bundle_result") else 1420
        out_tok = 165 if not state.get("bundle_result") else 210
        _emit_llm_span(
            operation="synthesizer",
            model=model,
            input_tokens=in_tok,
            output_tokens=out_tok,
            prompt_preview=f"Synthesize UK-LSTM forecast for {fc['basin_name']}",
            response_preview=answer,
            simulated_latency_s=0.09,
        )

    tot_in = state.get("total_input_tokens", 0) + in_tok
    tot_out = state.get("total_output_tokens", 0) + out_tok
    # Gemini 2.5 Flash indicative pricing: $0.15 / 1M input, $0.60 / 1M output
    cost = round((tot_in * 0.15 + tot_out * 0.60) / 1_000_000.0, 6)
    return {
        "final_answer": answer,
        "total_input_tokens": tot_in,
        "total_output_tokens": tot_out,
        "estimated_cost_usd": cost,
    }


def build_agent_graph():
    builder = StateGraph(AgentState)
    builder.add_node("guardrail", guardrail_node)
    builder.add_node("blocked", blocked_node)
    builder.add_node("planner", planner_llm_node)
    builder.add_node("mcp_tools", mcp_tools_node)
    builder.add_node("synthesizer", synthesizer_llm_node)

    builder.set_entry_point("guardrail")
    builder.add_conditional_edges(
        "guardrail",
        route_after_guardrail,
        {"blocked": "blocked", "planner": "planner"},
    )
    builder.add_edge("blocked", END)
    builder.add_edge("planner", "mcp_tools")
    builder.add_edge("mcp_tools", "synthesizer")
    builder.add_edge("synthesizer", END)
    return builder.compile()


hydroops_graph = build_agent_graph()


def run_agent_invocation(payload: AgentState) -> AgentState:
    """Execute one full LangGraph invocation inside a root OTel agent span."""
    tracer = trace.get_tracer("hydroops.agent")
    with tracer.start_as_current_span("agent.invoke.hydroops_lstm") as root_span:
        trace_id, _ = current_trace_context()
        root_span.set_attribute("agent.framework", "langgraph")
        root_span.set_attribute("agent.scenario_id", payload.get("scenario_id", "custom"))
        root_span.set_attribute("app.client_id", payload.get("client_id", "env-agency-uk"))
        root_span.set_attribute("app.user_tier", payload.get("user_tier", "enterprise"))
        root_span.set_attribute("gen_ai.system", "gcp.vertex_ai")
        root_span.set_attribute("gen_ai.request.model", settings.primary_model)

        cloud_logger.log(
            "INFO",
            f"Starting HydroOps LangGraph invocation (scenario={payload.get('scenario_id')}, client={payload.get('client_id')})",
            component="agent_graph",
            extra={
                "scenario_id": payload.get("scenario_id"),
                "client_id": payload.get("client_id"),
                "basin_id": payload.get("basin_id"),
            },
        )

        result = hydroops_graph.invoke(payload)
        result["trace_id"] = trace_id

        root_span.set_attribute("gen_ai.usage.input_tokens", result.get("total_input_tokens", 0))
        root_span.set_attribute("gen_ai.usage.output_tokens", result.get("total_output_tokens", 0))
        root_span.set_attribute("app.estimated_cost_usd", result.get("estimated_cost_usd", 0.0))
        if result.get("error"):
            root_span.set_status(Status(StatusCode.ERROR, result["error"]))

        cloud_logger.log(
            "INFO" if not result.get("error") else "ERROR",
            f"Completed invocation trace_id={trace_id} tokens={result.get('total_input_tokens', 0)}+{result.get('total_output_tokens', 0)} cost=${result.get('estimated_cost_usd', 0.0):.6f}",
            component="agent_graph",
            extra={
                "client_id": payload.get("client_id"),
                "user_tier": payload.get("user_tier"),
                "model": settings.primary_model,
                "input_tokens": result.get("total_input_tokens", 0),
                "output_tokens": result.get("total_output_tokens", 0),
                "estimated_cost_usd": result.get("estimated_cost_usd", 0.0),
                "guardrail_action": result.get("guardrail", {}).get("action"),
                "has_error": bool(result.get("error")),
            },
        )
        return result
