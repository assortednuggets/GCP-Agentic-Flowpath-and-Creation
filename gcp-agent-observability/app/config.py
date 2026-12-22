"""Central configuration for the GCP Agent Observability stack."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = BASE_DIR / "assets" / "uk_lstm"
ARTIFACTS_DIR = BASE_DIR / "captured_telemetry"


@dataclass(frozen=True)
class Settings:
    gcp_project_id: str = os.getenv("GCP_PROJECT_ID", "adrian-cole-demo")
    gcp_region: str = os.getenv("GCP_REGION", "europe-west2")
    service_name: str = os.getenv("OTEL_SERVICE_NAME", "hydroops-lstm-agent")
    service_version: str = os.getenv("SERVICE_VERSION", "1.0.0")
    gcs_payload_bucket: str = os.getenv(
        "GCS_PAYLOAD_BUCKET", "adrian-cole-demo-agent-payloads"
    )
    # Cloud Logging entry limit is 256 KiB; offload anything >= 200 KiB safely
    payload_offload_threshold_bytes: int = int(
        os.getenv("PAYLOAD_OFFLOAD_THRESHOLD_BYTES", str(200 * 1024))
    )
    export_to_gcp: bool = os.getenv("EXPORT_TO_GCP", "true").lower() == "true"
    primary_model: str = os.getenv("PRIMARY_LLM_MODEL", "gemini-2.5-flash")
    lstm_model_id: str = "uk-lstm-camels-gb-v2-epoch015"


settings = Settings()
