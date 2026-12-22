"""MCP-style Hydrology & Fine-Tuned UK-LSTM Tools with OTel + GCS Offload + Error Reporting."""
from __future__ import annotations

import json
import time
from dataclasses import asdict
from typing import Any

from opentelemetry import trace
from opentelemetry.trace import Status, StatusCode

from app.config import ASSETS_DIR
from app.telemetry.gcs_offload import maybe_offload_payload
from app.telemetry.logging_setup import cloud_logger
from app.telemetry.metrics import MCP_TOOL_DURATION_SECONDS
from app.telemetry.otel_setup import current_trace_context
from app.tools.lstm_onnx import UkLstmOnnxEngine

_lstm_engine: UkLstmOnnxEngine | None = None


def get_lstm_engine() -> UkLstmOnnxEngine:
    global _lstm_engine
    if _lstm_engine is None:
        _lstm_engine = UkLstmOnnxEngine()
    return _lstm_engine


class IngestionTimeoutError(TimeoutError):
    """Raised when the upstream Environment Agency Hydrology API times out (HTTP 504)."""


def mcp_ingest_ea_telemetry(
    basin_id: str,
    simulate_timeout: bool = False,
) -> dict[str, Any]:
    """MCP Tool 1: Ingest recent catchment rainfall & gauge telemetry."""
    tracer = trace.get_tracer("hydroops.mcp")
    with tracer.start_as_current_span("mcp.tool.ingest_ea_telemetry") as span:
        t0 = time.perf_counter()
        span.set_attribute("mcp.server", "hydrology-data-mcp")
        span.set_attribute("mcp.tool.name", "ingest_ea_telemetry")
        span.set_attribute("hydrology.basin_id", basin_id)
        span.set_attribute("hydrology.source", "EA_Hydrology_API+CAMELS_GB_v2")

        if simulate_timeout:
            # Simulate retry + exponential backoff before failing cleanly
            time.sleep(0.18)
            span.add_event("retry_attempt", {"attempt": 1, "backoff_ms": 120, "http.status_code": 504})
            time.sleep(0.14)
            span.add_event("retry_attempt", {"attempt": 2, "backoff_ms": 240, "http.status_code": 504})
            err = IngestionTimeoutError(
                f"Upstream EA Hydrology API timed out (HTTP 504) fetching gauge station for basin {basin_id} after 2 retries"
            )
            span.record_exception(err)
            span.set_status(Status(StatusCode.ERROR, str(err)))
            elapsed = time.perf_counter() - t0
            MCP_TOOL_DURATION_SECONDS.labels(tool_name="ingest_ea_telemetry", status="error").observe(elapsed)
            cloud_logger.log_exception(err, component="mcp_hydrology", extra={"basin_id": basin_id, "retries": 2})
            raise err

        basin_path = ASSETS_DIR / "basins" / f"{basin_id}.json"
        with basin_path.open("r", encoding="utf-8") as fh:
            basin = json.load(fh)

        recent_precip = [p for p in basin["precip"][-30:] if p is not None]
        recent_temp = [t for t in basin["temp"][-30:] if t is not None]
        result = {
            "basin_id": basin_id,
            "records_ingested": len(basin["dates"]),
            "date_range": [basin["dates"][0], basin["dates"][-1]],
            "mean_recent_precip_mm": round(sum(recent_precip) / max(1, len(recent_precip)), 2),
            "mean_recent_temp_c": round(sum(recent_temp) / max(1, len(recent_temp)), 2),
            "static_features_count": len(basin["static_raw"]),
            "quality_flag": "VALIDATED_CAMELS_GB_V2",
        }

        elapsed = time.perf_counter() - t0
        MCP_TOOL_DURATION_SECONDS.labels(tool_name="ingest_ea_telemetry", status="ok").observe(elapsed)
        span.set_attribute("hydrology.records_ingested", result["records_ingested"])
        cloud_logger.log(
            "INFO",
            f"Ingested {result['records_ingested']} daily records for basin {basin_id}",
            component="mcp_hydrology",
            extra=result,
        )
        return result


def mcp_invoke_finetuned_lstm(
    basin_id: str,
    rain_scale_pct: float = 25.0,
    temp_shift_c: float = 1.0,
    urban_shift_pct: float = 0.0,
) -> dict[str, Any]:
    """MCP Tool 2: Execute the REAL 332 KB fine-tuned UK-LSTM ONNX model."""
    tracer = trace.get_tracer("hydroops.mcp")
    with tracer.start_as_current_span("mcp.tool.invoke_finetuned_lstm") as span:
        t0 = time.perf_counter()
        span.set_attribute("mcp.server", "hydrology-model-mcp")
        span.set_attribute("mcp.tool.name", "invoke_finetuned_lstm")
        span.set_attribute("ml.model.name", "uk_lstm.onnx")
        span.set_attribute("ml.model.runtime", "onnxruntime-cpu")
        span.set_attribute("hydrology.basin_id", basin_id)
        span.set_attribute("hydrology.rain_scale_pct", rain_scale_pct)

        engine = get_lstm_engine()
        forecast = engine.run_forecast(
            basin_id=basin_id,
            rain_scale_pct=rain_scale_pct,
            temp_shift_c=temp_shift_c,
            urban_shift_pct=urban_shift_pct,
        )
        result = asdict(forecast)

        elapsed = time.perf_counter() - t0
        MCP_TOOL_DURATION_SECONDS.labels(tool_name="invoke_finetuned_lstm", status="ok").observe(elapsed)
        span.set_attribute("ml.inference.latency_ms", forecast.inference_ms)
        span.set_attribute("hydrology.peak_shift_pct", forecast.peak_shift_pct)
        span.set_attribute("hydrology.scenario_peak_mm", forecast.scenario_peak_mm)

        cloud_logger.log(
            "INFO",
            f"Executed real UK-LSTM ONNX inference for {forecast.basin_name}: peak shift {forecast.peak_shift_pct:+.2f}% in {forecast.inference_ms:.1f} ms",
            component="lstm_onnx",
            extra={
                "basin_id": basin_id,
                "model_id": forecast.model_id,
                "baseline_peak_mm": forecast.baseline_peak_mm,
                "scenario_peak_mm": forecast.scenario_peak_mm,
                "peak_shift_pct": forecast.peak_shift_pct,
                "inference_ms": forecast.inference_ms,
            },
        )
        return result


def mcp_ingest_catchment_bundle(basin_id: str) -> dict[str, Any]:
    """MCP Tool 3: Load large multi-catchment WFD Cycle 3 GeoJSON + timeseries (>256 KiB).

    Demonstrates automatic GCS payload offloading to avoid Cloud Logging's 256 KiB entry cap.
    """
    tracer = trace.get_tracer("hydroops.mcp")
    with tracer.start_as_current_span("mcp.tool.ingest_catchment_bundle") as span:
        t0 = time.perf_counter()
        span.set_attribute("mcp.server", "hydrology-data-mcp")
        span.set_attribute("mcp.tool.name", "ingest_catchment_bundle")
        span.set_attribute("hydrology.basin_id", basin_id)

        wfd_path = ASSETS_DIR / "wfd_sample.json"
        with wfd_path.open("r", encoding="utf-8") as fh:
            wfd_raw = json.load(fh)

        # Build a realistic ~350 KiB multimodal/geospatial bundle (>256 KiB Cloud Logging limit)
        features = wfd_raw.get("features", [])[:120] if isinstance(wfd_raw, dict) else []
        bundle_payload = {
            "basin_id": basin_id,
            "source": "DEFRA_WFD_Cycle3_OGC_API",
            "feature_count": len(features),
            "features": features,
        }

        trace_id, span_id = current_trace_context()
        ref = maybe_offload_payload(
            payload=bundle_payload,
            trace_id=trace_id,
            span_id=span_id,
            label="wfd_catchment_bundle",
        )

        span.set_attribute("payload.bytes", ref.bytes_size)
        span.set_attribute("payload.offloaded_to_gcs", ref.offloaded)
        if ref.gcs_uri:
            span.set_attribute("gcs.payload.uri", ref.gcs_uri)
            span.set_attribute("gcs.payload.sha256", ref.sha256)
            span.add_event(
                "gcs.payload_offloaded",
                {
                    "gcs.uri": ref.gcs_uri,
                    "payload.bytes": ref.bytes_size,
                    "cloud_logging.limit_bytes": 262144,
                    "retention_policy": ref.retention_policy,
                },
            )

        elapsed = time.perf_counter() - t0
        MCP_TOOL_DURATION_SECONDS.labels(tool_name="ingest_catchment_bundle", status="ok").observe(elapsed)

        cloud_logger.log(
            "INFO",
            f"Offloaded {ref.bytes_size:,} B WFD GeoJSON bundle (>256 KiB limit) to {ref.gcs_uri}",
            component="gcs_offload",
            extra={
                "gcs_uri": ref.gcs_uri,
                "bytes_size": ref.bytes_size,
                "sha256": ref.sha256,
                "storage_backend": ref.storage_backend,
                "retention_policy": ref.retention_policy,
                "feature_count": len(features),
            },
        )
        return {
            "basin_id": basin_id,
            "feature_count": len(features),
            "payload_ref": ref.to_dict(),
        }
