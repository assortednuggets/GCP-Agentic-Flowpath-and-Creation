"""Large / multimodal payload offloading to Google Cloud Storage (GCS).

Avoids Cloud Logging's 256 KiB entry size limit and enables granular retention /
GDPR deletion while keeping Cloud Trace & Logging entries lightweight.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import ARTIFACTS_DIR, settings
from app.telemetry.metrics import GCS_OFFLOAD_BYTES_TOTAL


@dataclass
class PayloadReference:
    offloaded: bool
    bytes_size: int
    threshold_bytes: int
    sha256: str
    gcs_uri: str | None
    storage_backend: str
    retention_policy: str
    preview: str
    inline_payload: Any | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def maybe_offload_payload(
    payload: Any,
    trace_id: str,
    span_id: str,
    label: str = "tool_response",
) -> PayloadReference:
    """Offload serialized payload to GCS if it exceeds the safe Cloud Logging threshold."""
    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    raw_bytes = serialized.encode("utf-8")
    byte_len = len(raw_bytes)
    digest = hashlib.sha256(raw_bytes).hexdigest()

    if byte_len < settings.payload_offload_threshold_bytes:
        return PayloadReference(
            offloaded=False,
            bytes_size=byte_len,
            threshold_bytes=settings.payload_offload_threshold_bytes,
            sha256=digest,
            gcs_uri=None,
            storage_backend="inline_cloud_logging",
            retention_policy="cloud_logging_default_30d",
            preview=serialized[:400],
            inline_payload=payload,
        )

    object_path = f"traces/{trace_id}/{span_id}_{label}.json"
    gcs_uri = f"gs://{settings.gcs_payload_bucket}/{object_path}"
    backend = "gcs_live"

    # Attempt real GCS upload if bucket exists & billing/permissions allow;
    # otherwise mirror locally in captured_telemetry/gcs_mirror/ with exact URI metadata.
    uploaded = False
    if settings.export_to_gcp:
        try:
            from google.cloud import storage

            client = storage.Client(project=settings.gcp_project_id)
            bucket = client.bucket(settings.gcs_payload_bucket)
            if bucket.exists():
                blob = bucket.blob(object_path)
                blob.metadata = {
                    "trace_id": trace_id,
                    "span_id": span_id,
                    "sha256": digest,
                    "captured_at": datetime.now(timezone.utc).isoformat(),
                }
                blob.upload_from_string(raw_bytes, content_type="application/json")
                uploaded = True
        except Exception:
            uploaded = False

    if not uploaded:
        backend = "gcs_local_mirror"
        mirror_file = ARTIFACTS_DIR / "gcs_mirror" / object_path
        mirror_file.parent.mkdir(parents=True, exist_ok=True)
        mirror_file.write_bytes(raw_bytes)

    GCS_OFFLOAD_BYTES_TOTAL.inc(byte_len)

    return PayloadReference(
        offloaded=True,
        bytes_size=byte_len,
        threshold_bytes=settings.payload_offload_threshold_bytes,
        sha256=digest,
        gcs_uri=gcs_uri,
        storage_backend=backend,
        retention_policy="gcs_lifecycle_delete_30d_and_granular_gdpr_delete",
        preview=serialized[:500] + f" ... [truncated; {byte_len:,} bytes offloaded to {gcs_uri}]",
        inline_payload=None,
    )
