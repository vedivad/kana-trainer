FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng build-essential && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir "kokoro>=0.9.4" "misaki[ja]" soundfile
RUN python -m unidic download
WORKDIR /work
