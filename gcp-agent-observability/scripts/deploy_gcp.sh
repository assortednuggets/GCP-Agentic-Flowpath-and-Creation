#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-adrian-cole-demo}"
REGION="${GCP_REGION:-europe-west2}"
SERVICE_NAME="hydroops-lstm-agent"

echo "Deploying ${SERVICE_NAME} to Cloud Run (scale-to-zero, max-instances=1)..."
gcloud run deploy "${SERVICE_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --source="." \
  --min-instances=0 \
  --max-instances=1 \
  --memory=1Gi \
  --cpu=1 \
  --labels="app=gcp-agent-obs-demo" \
  --set-env-vars="GCP_PROJECT_ID=${PROJECT_ID},GCP_REGION=${REGION},OTEL_SERVICE_NAME=${SERVICE_NAME},EXPORT_TO_GCP=true" \
  --no-allow-unauthenticated
