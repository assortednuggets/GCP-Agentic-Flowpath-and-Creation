"""Structured JSON logging with Cloud Logging trace_id correlation & Error Reporting."""
from __future__ import annotations

import traceback
from datetime import datetime, timezone
from typing import Any

from app.config import settings
from app.telemetry.otel_setup import current_trace_context


class StructuredCloudLogger:
    """Writes GCP-formatted structured JSON logs and mirrors them to Cloud Logging."""

    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []
        self.error_events: list[dict[str, Any]] = []
        self._gcp_logger = None
        self.gcp_logging_enabled = False

        if settings.export_to_gcp:
            try:
                from google.cloud import logging as gcp_logging

                client = gcp_logging.Client(project=settings.gcp_project_id)
                self._gcp_logger = client.logger(settings.service_name)
                self.gcp_logging_enabled = True
            except Exception:
                self._gcp_logger = None
                self.gcp_logging_enabled = False

    def log(
        self,
        severity: str,
        message: str,
        component: str,
        extra: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        trace_id, span_id = current_trace_context()
        entry: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "severity": severity.upper(),
            "message": message,
            "component": component,
            "service": settings.service_name,
            "logging.googleapis.com/trace": f"projects/{settings.gcp_project_id}/traces/{trace_id}",
            "logging.googleapis.com/spanId": span_id,
            "logging.googleapis.com/trace_sampled": True,
            "trace_id": trace_id,
            "span_id": span_id,
        }
        if extra:
            entry["jsonPayload"] = extra

        self.entries.append(entry)

        if self._gcp_logger is not None:
            try:
                self._gcp_logger.log_struct(
                    {
                        "message": message,
                        "component": component,
                        "service": settings.service_name,
                        **(extra or {}),
                    },
                    severity=severity.upper(),
                    trace=f"projects/{settings.gcp_project_id}/traces/{trace_id}",
                    span_id=span_id,
                    trace_sampled=True,
                )
            except Exception:
                pass
        return entry

    def log_exception(
        self,
        exc: BaseException,
        component: str,
        http_path: str = "/agent/run",
        extra: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Emit Cloud Error Reporting compatible structured error log with stack trace."""
        trace_id, span_id = current_trace_context()
        stack = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
        error_payload = {
            "@type": "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent",
            "serviceContext": {
                "service": settings.service_name,
                "version": settings.service_version,
            },
            "message": stack,
            "context": {
                "httpRequest": {"method": "POST", "url": http_path, "responseStatusCode": 504},
                "reportLocation": {"filePath": f"app/{component}.py", "functionName": "execute_tool"},
            },
            "error_type": type(exc).__name__,
            "error_message": str(exc),
            **(extra or {}),
        }
        entry = self.log("ERROR", f"{type(exc).__name__}: {exc}", component, error_payload)
        self.error_events.append(
            {
                "group_id": f"err_{type(exc).__name__.lower()}_ea_ingest",
                "error_type": type(exc).__name__,
                "error_message": str(exc),
                "trace_id": trace_id,
                "span_id": span_id,
                "timestamp": entry["timestamp"],
                "stack_trace": stack,
                "service": settings.service_name,
                "version": settings.service_version,
            }
        )
        return entry


cloud_logger = StructuredCloudLogger()
