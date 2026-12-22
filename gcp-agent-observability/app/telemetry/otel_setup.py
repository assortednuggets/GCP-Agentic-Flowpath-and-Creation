"""OpenTelemetry + GenAI Semantic Conventions + Google Cloud Trace setup."""
from __future__ import annotations

import logging
from typing import Any, Sequence

from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export import (
    BatchSpanProcessor,
    SimpleSpanProcessor,
    SpanExporter,
    SpanExportResult,
)

from app.config import settings

logger = logging.getLogger(__name__)


class CaptureSpanExporter(SpanExporter):
    """Captures exact OTel ReadableSpans in JSON-serializable form alongside GCP export."""

    def __init__(self) -> None:
        self.spans: list[dict[str, Any]] = []

    def export(self, spans: Sequence[ReadableSpan]) -> SpanExportResult:
        for span in spans:
            ctx = span.get_span_context()
            parent = span.parent
            trace_id_hex = f"{ctx.trace_id:032x}"
            span_id_hex = f"{ctx.span_id:016x}"
            parent_id_hex = f"{parent.span_id:016x}" if parent else None
            duration_ms = round((span.end_time - span.start_time) / 1_000_000.0, 2)

            events = []
            for ev in span.events:
                events.append(
                    {
                        "name": ev.name,
                        "timestamp_ns": ev.timestamp,
                        "attributes": dict(ev.attributes) if ev.attributes else {},
                    }
                )

            self.spans.append(
                {
                    "trace_id": trace_id_hex,
                    "span_id": span_id_hex,
                    "parent_span_id": parent_id_hex,
                    "name": span.name,
                    "kind": str(span.kind).split(".")[-1],
                    "start_time_ns": span.start_time,
                    "end_time_ns": span.end_time,
                    "duration_ms": duration_ms,
                    "status": span.status.status_code.name,
                    "status_description": span.status.description or "",
                    "attributes": dict(span.attributes) if span.attributes else {},
                    "events": events,
                }
            )
        return SpanExportResult.SUCCESS

    def shutdown(self) -> None:
        return None


capture_exporter = CaptureSpanExporter()
_provider_initialized = False
_gcp_trace_enabled = False


def init_telemetry() -> tuple[trace.Tracer, bool]:
    """Initialize OTel TracerProvider with Cloud Trace + in-memory capture."""
    global _provider_initialized, _gcp_trace_enabled
    if not _provider_initialized:
        resource = Resource.create(
            {
                "service.name": settings.service_name,
                "service.version": settings.service_version,
                "cloud.provider": "gcp",
                "cloud.platform": "gcp_cloud_run",
                "cloud.region": settings.gcp_region,
                "gcp.project_id": settings.gcp_project_id,
                "telemetry.sdk.language": "python",
            }
        )
        provider = TracerProvider(resource=resource)
        provider.add_span_processor(SimpleSpanProcessor(capture_exporter))

        if settings.export_to_gcp:
            try:
                from opentelemetry.exporter.cloud_trace import CloudTraceSpanExporter

                gcp_exporter = CloudTraceSpanExporter(project_id=settings.gcp_project_id)
                provider.add_span_processor(BatchSpanProcessor(gcp_exporter))
                _gcp_trace_enabled = True
            except Exception as exc:  # pragma: no cover - fallback when ADC absent
                logger.warning("CloudTraceSpanExporter unavailable: %s", exc)
                _gcp_trace_enabled = False

        trace.set_tracer_provider(provider)
        _provider_initialized = True

    return trace.get_tracer("hydroops.agent", settings.service_version), _gcp_trace_enabled


def flush_telemetry() -> None:
    provider = trace.get_tracer_provider()
    if hasattr(provider, "force_flush"):
        provider.force_flush(timeout_millis=10_000)


def current_trace_context() -> tuple[str, str]:
    span = trace.get_current_span()
    ctx = span.get_span_context()
    if ctx and ctx.trace_id:
        return f"{ctx.trace_id:032x}", f"{ctx.span_id:016x}"
    return "0" * 32, "0" * 16
