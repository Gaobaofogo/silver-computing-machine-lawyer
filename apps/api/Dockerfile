FROM python:3.15-slim

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Código-fonte no mesmo caminho usado pelos imports do projeto (apps.api.src.*)
COPY src /app/apps/api/src
COPY alembic /app/apps/api/alembic
COPY alembic.ini /app/apps/api/alembic.ini

ENV PYTHONPATH=/app

EXPOSE 8000
CMD ["sh", "-c", "alembic -c apps/api/alembic.ini upgrade head && uvicorn apps.api.src.main:app --host 0.0.0.0 --port 8000"]
