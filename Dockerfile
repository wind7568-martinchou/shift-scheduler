# Build the React frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY shift_scheduler/frontend/package*.json ./
RUN npm ci
COPY shift_scheduler/frontend/ ./
RUN npm run build

# Build the Python backend
FROM python:3.11-slim
WORKDIR /app

# Install Python dependencies
COPY shift_scheduler/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend code
COPY shift_scheduler/ ./

# Copy built frontend into a folder FastAPI will serve as static files
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Create data directory for the SQLite database
RUN mkdir -p /app/data

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
