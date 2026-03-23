# Production Dockerfile for Synology NAS
# Uses a pre-built frontend to bypass npm building failures on NAS

# Build the Python backend
FROM public.ecr.aws/docker/library/python:3.11-slim
WORKDIR /app

# Install Python dependencies
COPY shift_scheduler/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend code
COPY shift_scheduler/ ./

# Copy PRE-BUILT frontend from the local dist folder
# Ensure you run 'npm run build' in shift_scheduler/frontend/ before building the image
COPY shift_scheduler/frontend/dist ./frontend/dist

# Create data directory for the SQLite database
RUN mkdir -p /app/data

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
