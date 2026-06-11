# =============================================================================
# NetScan OCR — Dockerfile (Multi-stage)
# =============================================================================

# ─── Etapa 1: Builder (Compilación de TypeScript) ─────────────────────────────
FROM node:20-bullseye AS builder

WORKDIR /usr/src/app

COPY package*.json ./

# Instalamos TODAS las dependencias (incluyendo devDependencies como Nest CLI y TypeScript)
# omitiendo scripts para evitar la compilación de bindings nativos en esta etapa.
RUN npm install --ignore-scripts

COPY . .

# Compilamos la aplicación a JavaScript
RUN npm run build


# ─── Etapa 2: Runner (Entorno de producción) ──────────────────────────────────
FROM node:20-bullseye

# OPENCV4NODEJS_DISABLE_AUTOBUILD=1 le indica a @u4/opencv4nodejs que NO
# intente descargar ni compilar OpenCV desde fuente. En su lugar, usará la
# instalación de libopencv-dev del sistema instalada en la capa anterior.
#
# DEBIAN_FRONTEND=noninteractive evita prompts interactivos durante apt-get.
ENV OPENCV4NODEJS_DISABLE_AUTOBUILD=1 \
    DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production

# Instalar dependencias nativas del sistema necesarias para OCR y OpenCV
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-spa \
    tesseract-ocr-eng \
    libopencv-dev \
    build-essential \
    python3 \
    pkg-config \
    cmake \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

# Copiamos archivos necesarios para dependencias de producción
COPY package*.json patch-opencv.js ./

# Instalamos SOLO dependencias de producción, omitiendo scripts automáticos
# (evita que se compile @u4/opencv4nodejs antes de ser parchado).
RUN npm install --omit=dev --ignore-scripts

# Parcheamos el binding de OpenCV para omitir el módulo tracking
RUN node patch-opencv.js

# Compilamos manualmente el binding nativo de OpenCV con las variables correctas
RUN OPENCV_LIB_DIR=$(pkg-config --variable=libdir opencv4 2>/dev/null || echo "/usr/lib/x86_64-linux-gnu") \
    OPENCV_INCLUDE_DIR=$(pkg-config --variable=includedir opencv4 2>/dev/null || echo "/usr/include/opencv4") \
    npm rebuild @u4/opencv4nodejs

# Copiamos el código compilado desde la etapa anterior (builder)
COPY --from=builder /usr/src/app/dist ./dist

# Copiamos los archivos estáticos requeridos en producción
COPY public ./public

# Crear directorio de uploads
RUN mkdir -p /usr/src/app/uploads

EXPOSE 3000

CMD ["npm", "run", "start:prod"]
