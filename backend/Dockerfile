# Stage 1: build the website
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: the API, which also serves the built website (one address for the whole app)
FROM python:3.13-slim
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ /app/backend/
# Seed geography, demo proof photos and the municipal data module's inputs
COPY data/ /app/data/
COPY --from=web /web/dist /app/frontend/dist
ENV INFRAPATH_WEB_DIST=/app/frontend/dist
EXPOSE 8000
# Hosts such as Render set PORT; locally it stays 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
