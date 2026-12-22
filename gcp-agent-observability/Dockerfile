FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 \
    OTEL_SERVICE_NAME=hydroops-lstm-agent \
    PORT=8080

COPY pyproject.toml ./
RUN pip install --no-cache-dir uv && uv pip install --system --no-cache -r pyproject.toml

COPY app ./app
COPY assets ./assets
COPY eval ./eval

EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
