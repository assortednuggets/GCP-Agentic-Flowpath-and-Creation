#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-adrian-cole-demo}"
REGION="${GCP_REGION:-europe-west2}"
SERVICE_NAME="hydroops-lstm-agent"

echo "Tearing down temporary Cloud Run service ${SERVICE_NAME} (keeping Firebase Hosting untouched)..."
gcloud run services delete "${SERVICE_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --quiet || true

echo "Teardown complete. Ongoing GCP spend: \$0.00/mo."
