# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install system dependencies and Terraform once during build
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends \
    wget \
    unzip \
    && wget -q https://releases.hashicorp.com/terraform/1.10.5/terraform_1.10.5_linux_amd64.zip -O /tmp/tf.zip \
    && unzip -q -o /tmp/tf.zip -d /usr/local/bin/ \
    && rm -f /tmp/tf.zip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Cache Python dependencies in the Docker image
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --timeout 300 --retries 10 -r requirements.txt

# Copy application source code
COPY . .

