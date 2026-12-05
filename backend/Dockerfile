FROM python:3.13-slim
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ /app/backend/
# Seed geography, demo proof photos and the municipal data module's inputs
COPY data/ /app/data/
EXPOSE 8000
# Hosts such as Render set PORT; locally it stays 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
