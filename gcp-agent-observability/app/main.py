"""FastAPI entrypoint for Cloud Run / GKE deployment."""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from app.agent.graph import run_agent_invocation
from app.telemetry.metrics import render_prometheus_metrics
from app.telemetry.otel_setup import init_telemetry

init_telemetry()

app = FastAPI(
    title="HydroOps LSTM Agent — GCP Observability Stack",
    version="1.0.0",
)


class AgentRequest(BaseModel):
    prompt: str
    scenario_id: str = "custom"
    client_id: str = "env-agency-uk"
    user_tier: str = "enterprise"
    basin_id: str = "39001"
    rain_scale_pct: float = 25.0
    temp_shift_c: float = 1.0
    urban_shift_pct: float = 0.0
    include_large_bundle: bool = False
    simulate_timeout: bool = False


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "hydroops-lstm-agent"}


@app.get("/metrics", response_class=PlainTextResponse)
def metrics() -> str:
    """Scraped by Google Cloud Managed Service for Prometheus (GMP)."""
    return render_prometheus_metrics()


@app.post("/agent/run")
def run_agent(req: AgentRequest) -> dict:
    return dict(run_agent_invocation(req.model_dump()))
