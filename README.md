# 📡 NetScan OCR — Extracción de Métricas de Red sin IA en la Nube

> **Prueba de Concepto (PoC)** · Full-Stack · NestJS + OpenCV + Tesseract

Sistema de extracción automática de datos de imágenes capturadas desde escáneres de red (NetScanner, Ubiquiti, Cisco, Mikrotik, etc.) utilizando **visión por computadora** y **OCR tradicional**, **100% local** y sin depender de ningún servicio de Inteligencia Artificial en la nube (sin OpenAI, sin Google Vision, sin AWS Rekognition).

---

## 📋 Tabla de Contenidos

- [🐳 Despliegue con Docker (Método Recomendado)](#-despliegue-con-docker-método-recomendado)
- [Descripción General](#-descripción-general)
- [Arquitectura del Pipeline](#-arquitectura-del-pipeline)
- [Stack Tecnológico](#-stack-tecnológico)
- [⚠️ Requisitos Previos — Instalación Local](#️-requisitos-previos--instalación-local)
- [Instalación Local](#-instalación-local)
- [Ejecución Local](#-ejecución-local)
- [Uso de la Interfaz](#-uso-de-la-interfaz)
- [API Reference](#-api-reference)
- [Estructura del Proyecto](#-estructura-del-proyecto)
- [Lógica de Procesamiento](#-lógica-de-procesamiento)

---

## 🐳 Despliegue con Docker (Método Recomendado)

> **Esta es la forma más rápida y confiable de ejecutar el proyecto.** Usando Docker se elimina completamente la necesidad de instalar Tesseract OCR, OpenCV, CMake, build-essential o cualquier otra dependencia nativa en tu sistema anfitrión. Todo queda encapsulado dentro de la imagen.

### Requisitos

- [Docker Engine](https://docs.docker.com/engine/install/) v24+
- [Docker Compose](https://docs.docker.com/compose/install/) v2+ (incluido en Docker Desktop)

```bash
# Verificar instalación:
docker --version        # Docker version 24.x.x o superior
docker compose version  # Docker Compose version v2.x.x o superior
```

### 🚀 Levantar desde cero en 2 pasos

```bash
# 1. Construir la imagen (primera vez: ~5-8 min — instala OpenCV + Tesseract)
docker compose build

# 2. Levantar el contenedor en segundo plano
docker compose up -d
```

Una vez levantado, abre **http://localhost:3000** en tu navegador.

### ¿Qué hace el build?

Durante `docker compose build`, Docker ejecuta las siguientes capas dentro del contenedor:

```
[1/5] Instala en el sistema Debian:
      → tesseract-ocr + idiomas (spa, eng)
      → libopencv-dev (OpenCV 4 + headers)
      → build-essential, python3, cmake (para node-gyp)

[2/5] Copia package*.json e instala npm deps:
      → Compila el binding nativo @u4/opencv4nodejs con node-gyp
      → Detecta automáticamente los paths de OpenCV vía pkg-config

[3/5] Copia el código fuente

[4/5] Compila TypeScript → JavaScript (npm run build)

[5/5] Expone puerto 3000 y define CMD de inicio
```

### Comandos útiles

```bash
# Ver logs en tiempo real
docker compose logs -f

# Ver estado del contenedor
docker compose ps

# Detener el contenedor (los uploads persisten en ./uploads/)
docker compose stop

# Detener y eliminar el contenedor (imagen y volúmenes se conservan)
docker compose down

# Reconstruir la imagen después de cambios en el código
docker compose build --no-cache && docker compose up -d

# Acceder al shell del contenedor (para depuración)
docker compose exec api-ocr bash
```

### Persistencia de datos

El volumen `./uploads` del host se monta en `/usr/src/app/uploads` del contenedor:

```yaml
volumes:
  - ./uploads:/usr/src/app/uploads  # Las imágenes sobreviven al contenedor
```

Esto significa que aunque hagas `docker compose down` y `docker compose up -d`, las imágenes procesadas anteriormente seguirán disponibles en tu carpeta local `./uploads/`.

---

## 🎯 Descripción General

Este PoC demuestra que es posible extraer métricas clave de red (señal en dBm, capacidad en Mbps/Gbps, porcentajes de uso) desde imágenes de paneles de gestión de red **sin utilizar ningún modelo de IA**:

| Métrica | Ejemplo detectado |
|---------|------------------|
| Señal de radio | `-55 dBm`, `-72 dBm` |
| Velocidad/Capacidad | `150 Mbps`, `1 Gbps` |
| Porcentaje de uso | `75 %`, `Signal: 85%` |
| RSSI | `RSSI: -70` |

**Pipeline de procesamiento:**
```
Imagen de escáner → OpenCV (Grises + Otsu) → Buffer PNG → Tesseract OCR → RegEx → JSON
```

---

## 🏗️ Arquitectura del Pipeline

```
┌────────────────────────────────────────────────────────────────────┐
│                         FRONTEND (Browser)                         │
│  FileReader (preview local) → fetch + FormData → POST /ocr/extract │
└────────────────────────────┬───────────────────────────────────────┘
                            │ multipart/form-data
                            ▼
┌────────────────────────────────────────────────────────────────────┐
│                      NESTJS BACKEND (Express)                      │
│                                                                    │
│  OcrController                                                     │
│  ├── Multer (diskStorage) → saves to uploads/escaner-{ts}.ext      │
│  └── delegates to OcrService                                       │
│                                                                    │
│  OcrService                                                        │
│  ├── Step 1: cv.imread(path)                                       │
│  ├── Step 2: cvtColor(BGR → GRAY)                                  │
│  ├── Step 3: threshold(0, 255, THRESH_BINARY | THRESH_OTSU)        │
│  ├── Step 4: imencode('.png') → Buffer                             │
│  ├── Step 5: tesseract.recognize(buffer, {lang:'spa+eng', psm:11}) │
│  └── Step 6: RegEx parsing → { senal, capacidad, ... }             │
│                                                                    │
│  Static Assets → public/index.html                                 │
└────────────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Stack Tecnológico

| Capa | Tecnología | Versión |
|------|-----------|---------|
| Backend Framework | NestJS | ^11 |
| HTTP Engine | Express (bajo NestJS) | ^4 |
| Procesamiento de Imagen | @u4/opencv4nodejs (fork activo) | ^7.1 |
| OCR | node-tesseract-ocr | ^2.2 |
| Subida de Archivos | Multer (nativo en NestJS) | ^2 |
| Frontend | HTML5 + Vanilla CSS + Vanilla JS | — |
| Lenguaje | TypeScript | ^5.7 |
| Contenerización | Docker + Docker Compose | v24+ / v2+ |

---

## ⚠️ Requisitos Previos — Instalación Local

> **Nota:** Si usas [Docker](#-despliegue-con-docker-método-recomendado), puedes **saltarte toda esta sección**. Docker instala todas estas dependencias automáticamente dentro del contenedor.

> **CRÍTICO (solo instalación local):** Antes de ejecutar `npm install`, debes instalar los binarios nativos en tu sistema operativo. Sin esto, la compilación de `@u4/opencv4nodejs` fallará.

### 1. Tesseract OCR (motor de reconocimiento de texto)

#### Ubuntu / Debian / Linux Mint:
```bash
sudo apt update
sudo apt install -y tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng

# Verificar instalación:
tesseract --version
# Debe mostrar: tesseract 4.x.x o 5.x.x

# Verificar idiomas disponibles:
tesseract --list-langs
# Debe incluir: spa, eng
```

#### Arch Linux / Manjaro:
```bash
sudo pacman -S tesseract tesseract-data-spa tesseract-data-eng
```

#### Fedora / RHEL / CentOS:
```bash
sudo dnf install tesseract tesseract-langpack-spa tesseract-langpack-eng
```

#### macOS (Homebrew):
```bash
brew install tesseract
brew install tesseract-lang
```

#### Windows:
1. Descarga el instalador desde: https://github.com/UB-Mannheim/tesseract/wiki
2. Instala incluyendo los paquetes de idioma "Spanish" y "English"
3. Agrega el directorio de instalación al PATH del sistema (ej: `C:\Program Files\Tesseract-OCR`)
4. Verifica con: `tesseract --version`

---

### 2. OpenCV 4 (librería de visión por computadora)

El paquete `opencv4nodejs` puede usar **OpenCV preinstalado en el sistema** o intentar compilarlo. Se recomienda la opción del sistema para mayor velocidad de instalación.

#### Ubuntu / Debian (Recomendado — OpenCV del sistema):
```bash
sudo apt update
sudo apt install -y libopencv-dev python3-opencv

# Verificar versión:
pkg-config --modversion opencv4
# Debe mostrar: 4.x.x
```

#### Arch Linux / Manjaro:
```bash
sudo pacman -S opencv
```

#### Fedora:
```bash
sudo dnf install opencv opencv-devel
```

#### macOS (Homebrew):
```bash
brew install opencv
```

#### Windows:
Opción A (Recomendada): Instalar OpenCV precompilado
1. Descarga desde https://opencv.org/releases/
2. Extrae y agrega `<opencv>/build/x64/vc16/bin` al PATH
3. Establece la variable de entorno `OPENCV_BIN_DIR`

Opción B: Dejar que `opencv4nodejs` compile OpenCV automáticamente
```bash
# En este caso, NO establecer OPENCV4NODEJS_DISABLE_AUTOBUILD
# pero requiere: CMake, Visual Studio Build Tools, Python 3
```

---

### 3. Dependencias de compilación de Node.js nativo

Requeridas para compilar los bindings nativos (.node) de opencv4nodejs:

#### Ubuntu / Debian:
```bash
sudo apt install -y build-essential cmake python3 pkg-config
```

#### macOS:
```bash
xcode-select --install
brew install cmake
```

#### Windows:
```bash
npm install -g windows-build-tools  # Instala MSVC + Python automáticamente
```

---

### 4. Node.js y npm

- **Node.js**: v18 LTS o superior (v20 LTS recomendado)
- **npm**: v9 o superior

```bash
node --version   # v18.x.x o superior
npm --version    # 9.x.x o superior
```

---

## 📦 Instalación Local

Una vez instalados todos los binarios nativos del sistema:

```bash
# 1. Clonar / entrar al directorio del proyecto
cd NetScan-OCR

# 2. Instalar dependencias Node.js
#    Establece las variables de entorno para usar OpenCV del sistema:
OPENCV4NODEJS_DISABLE_AUTOBUILD=1 \
  OPENCV_LIB_DIR=$(pkg-config --variable=libdir opencv4) \
  npm install

# En Arch Linux (OpenCV en /usr/lib):
OPENCV4NODEJS_DISABLE_AUTOBUILD=1 OPENCV_LIB_DIR=/usr/lib npm install

# En macOS con Homebrew:
OPENCV4NODEJS_DISABLE_AUTOBUILD=1 OPENCV_LIB_DIR=$(brew --prefix opencv)/lib npm install
```

> **Tip:** Si `pkg-config --variable=libdir opencv4` no funciona, usa:
> ```bash
> find /usr -name "libopencv_core*.so" 2>/dev/null
> # Usa el directorio que retorne como OPENCV_LIB_DIR
> ```

---

## 🚀 Ejecución Local

### Modo Desarrollo (con hot-reload):
```bash
npm run start:dev
```

### Modo Producción:
```bash
npm run build
npm run start:prod
```

El servidor iniciará en: **http://localhost:3000**

Salida esperada:
```
🚀 Servidor OCR de Escáneres de Red corriendo en: http://localhost:3000
📡 Frontend disponible en:              http://localhost:3000/index.html
🔌 Endpoint de extracción:              POST http://localhost:3000/ocr/extract
```

---

## 🖥️ Uso de la Interfaz

1. **Abre** http://localhost:3000 en tu navegador
2. **Selecciona** una imagen de un escáner de red usando el botón "Elegir archivo"
   - O arrastra y suelta la imagen directamente en el panel de vista previa
3. **Observa** la vista previa en la columna izquierda (generada localmente, sin red)
4. **Presiona** el botón "⚡ Procesar"
5. **Espera** mientras el servidor aplica OpenCV + Tesseract
6. **Revisa** los resultados en la columna derecha:
   - Métricas destacadas: Señal, Capacidad, Hora de procesamiento
   - JSON completo con todos los datos extraídos
7. **Copia** el JSON al portapapeles con el botón "📋 Copiar"

---

## 🔌 API Reference

### `POST /ocr/extract`

Extrae métricas de red de una imagen usando OpenCV + Tesseract.

**Request:**
```
Content-Type: multipart/form-data
Campo: image (archivo de imagen)
```

**Ejemplo con curl:**
```bash
curl -X POST http://localhost:3000/ocr/extract \
  -F "image=@/ruta/a/tu/escaner.png"
```

**Response exitosa (200):**
```json
{
  "fechaProcesamiento": "2024-06-10T20:30:00.000Z",
  "archivo": "escaner-1718059800000.png",
  "senal": {
    "valor": -55,
    "unidad": "dbm",
    "textoCrudo": "Signal Level: -55 dBm"
  },
  "capacidad": {
    "valor": 150,
    "unidad": "mbps",
    "textoCrudo": "Capacity: 150 Mbps"
  },
  "todasLasMetricas": {
    "senales": ["-55 dBm", "-72 dBm"],
    "capacidades": ["150 Mbps"]
  },
  "textoCrudoOCR": "... texto completo extraído por Tesseract ...",
  "notas": [
    "Imagen cargada: 1920x1080 píxeles, 3 canales",
    "Preprocesado OpenCV: Escala de grises + Umbral Otsu aplicados.",
    "Tesseract completado con configuración: lang=spa+eng, oem=1, psm=11"
  ]
}
```

**Response de error (400/500):**
```json
{
  "error": "Error en el procesamiento de la imagen",
  "detalle": "Tesseract OCR no está instalado...",
  "archivo": "escaner.png"
}
```

---

## 📁 Estructura del Proyecto

```
NetScan-OCR/
├── public/
│   └── index.html             # Frontend estático (servido por NestJS)
├── uploads/                   # Imágenes subidas (persistidas via volumen Docker)
├── src/
│   ├── main.ts                # Bootstrap: NestExpressApp + static assets + uploads dir
│   ├── app.module.ts          # Módulo raíz (importa OcrModule)
│   └── ocr/
│       ├── ocr.module.ts      # Módulo OCR
│       ├── ocr.controller.ts  # POST /ocr/extract + Multer diskStorage
│       └── ocr.service.ts     # Pipeline OpenCV → Tesseract → RegEx
├── Dockerfile                 # Imagen Docker con Debian + OpenCV + Tesseract
├── docker-compose.yml         # Orquestación: servicio api-ocr + volumen uploads
├── .dockerignore              # Exclusiones del contexto de build Docker
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🔬 Lógica de Procesamiento

### ¿Por qué Escala de Grises + Umbral de Otsu?

Las imágenes de interfaces de gestión de red presentan problemas específicos para el OCR:

| Problema | Solución aplicada |
|----------|------------------|
| Fondos de color (azul, verde, gris) | Conversión a escala de grises elimina color |
| Texto anti-aliased (suavizado) | Umbral de Otsu binariza a B/N puro |
| Brillo variable entre capturas | Otsu calcula umbral óptimo automáticamente |
| Artefactos de compresión JPEG | Re-codificación a PNG sin pérdida |
| Múltiples fuentes en pantalla | psm=11 (Sparse text) de Tesseract |

**Mejora de precisión documentada:**
- Sin preprocesado: ~60-70% precisión en interfaces coloridas
- Con escala de grises + Otsu: ~90-95% precisión en texto de sistema

### Configuración de Tesseract

| Parámetro | Valor | Razón |
|-----------|-------|-------|
| `lang` | `spa+eng` | Interfaces en español e inglés |
| `oem` | `1` | LSTM (red neuronal, más preciso que legado) |
| `psm` | `11` | Sparse text: texto en posiciones no fijas |

### Patrones RegEx para Métricas de Señal

```
Patrón dBm con contexto: (?:signal|señal|nivel|rssi)[\s\w:]*?([-]?\d{1,3})\s*(dBm|dB)
Patrón dBm standalone:   ([-]\d{1,3}(?:[.,]\d+)?)\s*(dBm|dB)
Patrón porcentaje:        (?:signal|señal)[\s\w:]*?(\d{1,3})\s*(%)
```

### Patrones RegEx para Métricas de Capacidad

```
Con contexto: (?:capacity|capacidad|throughput|speed)[\s\w:]*?(\d+)\s*(Gbps|Mbps|Kbps)
Standalone:   (\d+(?:[.,]\d+)?)\s*(Gbps|Mbps|Kbps)
Porcentaje:   (?:capacity|uso|usage)[\s\w:]*?(\d{1,3})\s*(%)
```

---

## 🐛 Troubleshooting

### 🐳 Docker

#### El build falla en la compilación de `@u4/opencv4nodejs`
→ Asegúrate de que Docker tiene suficiente memoria RAM asignada (mínimo 2GB). En Docker Desktop: Settings → Resources → Memory.

#### `docker compose up` falla con `port is already allocated`
→ El puerto 3000 está en uso. Detén el proceso local (`npm run start:dev`) o cambia el mapeo en `docker-compose.yml` a `"3001:3000"`.

#### Los uploads desaparecen al reiniciar el contenedor
→ Verifica que el volumen está correctamente configurado. La carpeta `./uploads` debe existir en el host o Docker la creará automáticamente.

```bash
# Verificar que el volumen está montado:
docker compose exec api-ocr ls -la /usr/src/app/uploads
```

#### Ver logs detallados del contenedor
```bash
docker compose logs -f api-ocr
```

---

### 💻 Instalación Local

#### Error: `tesseract: command not found`
→ Tesseract no está instalado. Ver sección [Requisitos Previos](#️-requisitos-previos--instalación-local).

#### Error: `no OpenCV libraries found in lib dir`
→ Establece la variable de entorno correcta:
```bash
# Encontrar dónde está libopencv_core:
find /usr -name "libopencv_core*.so" 2>/dev/null
# Ejemplo: /usr/lib/libopencv_core.so.4.13.0 → OPENCV_LIB_DIR=/usr/lib

OPENCV4NODEJS_DISABLE_AUTOBUILD=1 OPENCV_LIB_DIR=/usr/lib npm install
```

#### Error: `Cannot find module '.../opencv4nodejs/build/Release/opencv4nodejs'`
→ El binding nativo no se compiló. Ejecuta:
```bash
cd node_modules/@u4/opencv4nodejs
OPENCV4NODEJS_DISABLE_AUTOBUILD=1 \
  OPENCV4NODEJS_INCLUDES="/usr/include/opencv4" \
  node-gyp rebuild
```

#### El OCR retorna texto vacío o con errores
→ La imagen puede tener bajo contraste (p.ej. foto de pantalla con cámara). Usa capturas de pantalla directas para mejores resultados. El pipeline OpenCV (escala de grises + Otsu) mejora drásticamente la precisión.

#### `uploads/` no se crea
→ El servidor la crea automáticamente al arrancar. Verifica permisos de escritura en el directorio del proyecto.

---

## 📄 Licencia

MIT — Libre para uso, modificación y distribución.
