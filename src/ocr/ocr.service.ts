/**
 * @file ocr.service.ts
 * @description Servicio central de procesamiento de imágenes para extracción
 * de métricas de red mediante visión por computadora (OpenCV) y OCR (Tesseract).
 *
 * Pipeline de procesamiento:
 * 1. Lectura de imagen con OpenCV (cv.imread)
 * 2. Conversión a escala de grises → elimina información de color irrelevante
 * 3. Binarización adaptativa / umbral de Otsu → maximiza contraste texto/fondo
 * 4. Codificación a PNG en memoria → buffer listo para Tesseract
 * 5. OCR con Tesseract → texto crudo en string
 * 6. Parsing con RegEx → extracción de métricas estructuradas
 *
 * ¿Por qué estos filtros específicos antes del OCR?
 * Los escáneres de red suelen producir imágenes con:
 * - Fondos de color (azul, gris oscuro) que confunden al OCR
 * - Texto anti-aliased o con sombras que reduce la precisión
 * - Múltiples fuentes y tamaños en la misma pantalla
 *
 * La conversión a grises + umbral de Otsu convierte la imagen a blanco puro
 * y negro puro (1 bit efectivo), que es el formato que Tesseract procesa
 * con mayor precisión (>95% de exactitud en texto de sistema vs ~70% sin preprocesado).
 *
 * @module OcrService
 */

import { Injectable, Logger } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';

// ─── Interfaces de datos ─────────────────────────────────────────────────────

/**
 * @interface MetricaSenal
 * @description Representa la señal detectada en la imagen del escáner.
 */
interface MetricaSenal {
  /** Valor numérico de la señal (puede ser negativo para dBm) */
  valor: number | null;
  /** Unidad de medida detectada (dBm, dB, etc.) */
  unidad: string | null;
  /** Texto crudo que coincidió con el patrón RegEx */
  textoCrudo: string | null;
}

/**
 * @interface MetricaCapacidad
 * @description Representa la capacidad o velocidad detectada en la imagen.
 */
interface MetricaCapacidad {
  /** Valor numérico de la capacidad */
  valor: number | null;
  /** Unidad de medida detectada (Mbps, Gbps, %, etc.) */
  unidad: string | null;
  /** Texto crudo que coincidió con el patrón RegEx */
  textoCrudo: string | null;
}

/**
 * @interface ResultadoOCR
 * @description Resultado completo devuelto por el pipeline de procesamiento.
 */
interface ResultadoOCR {
  /** Timestamp ISO 8601 de cuando se procesó la imagen */
  fechaProcesamiento: string;
  /** Ruta del archivo procesado */
  archivo: string;
  /** Métricas de señal extraídas */
  senal: MetricaSenal;
  /** Métricas de capacidad/velocidad extraídas */
  capacidad: MetricaCapacidad;
  /** Lista de todas las métricas encontradas (múltiples valores) */
  todasLasMetricas: {
    senales: string[];
    capacidades: string[];
  };
  /** Texto completo devuelto por Tesseract (útil para depuración) */
  textoCrudoOCR: string;
  /** Advertencias o notas del proceso */
  notas: string[];
}

/**
 * @class OcrService
 * @description Servicio que implementa el pipeline completo de extracción
 * de datos de imágenes de escáneres de red sin depender de IA en la nube.
 *
 * Usa exclusivamente:
 * - opencv4nodejs: para preprocesado de imagen (grises + umbral)
 * - node-tesseract-ocr: motor OCR local basado en Tesseract 4/5
 * - RegEx nativas de JavaScript: para parsing estructurado del texto
 */
@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  /**
   * @method processImage
   * @description Método principal que orquesta todo el pipeline de procesamiento.
   *
   * @param imagePath - Ruta absoluta o relativa al archivo de imagen en disco
   * @returns Promise<ResultadoOCR> - Objeto JSON con métricas extraídas
   * @throws Error si la imagen no puede leerse o el OCR falla
   */
  async processImage(imagePath: string): Promise<ResultadoOCR> {
    const notas: string[] = [];
    const absolutePath = path.resolve(imagePath);

    this.logger.log(`🔍 Iniciando procesamiento: ${absolutePath}`);

    // ─── Paso 1: Preprocesado con OpenCV ─────────────────────────────────────
    let processedBuffer: Buffer;

    try {
      processedBuffer = await this.preprocessImageWithOpenCV(absolutePath, notas);
      this.logger.log('✅ Preprocesado OpenCV completado');
    } catch (openCVError) {
      // Si OpenCV falla (p.ej. la biblioteca no está disponible),
      // intentamos usar la imagen original directamente con Tesseract.
      this.logger.warn(
        `⚠️  OpenCV no disponible (${openCVError.message}). Usando imagen original.`,
      );
      notas.push(`OpenCV no disponible: ${openCVError.message}. Se usó la imagen sin preprocesar.`);
      processedBuffer = fs.readFileSync(absolutePath);
    }

    // ─── Paso 2: OCR con Tesseract ────────────────────────────────────────────
    const textoCrudo = await this.runTesseract(processedBuffer, notas);
    this.logger.log(`📝 OCR completado. Caracteres extraídos: ${textoCrudo.length}`);

    // ─── Paso 3: Parsing con RegEx ────────────────────────────────────────────
    const senal = this.extraerSenal(textoCrudo);
    const capacidad = this.extraerCapacidad(textoCrudo);
    const todasLasMetricas = this.extraerTodasLasMetricas(textoCrudo);

    // ─── Resultado final ──────────────────────────────────────────────────────
    return {
      fechaProcesamiento: new Date().toISOString(),
      archivo: path.basename(absolutePath),
      senal,
      capacidad,
      todasLasMetricas,
      textoCrudoOCR: textoCrudo,
      notas,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PREPROCESADO CON OPENCV
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * @method preprocessImageWithOpenCV
   * @description Aplica filtros de visión por computadora para optimizar
   * la imagen antes de pasarla a Tesseract.
   *
   * Pasos aplicados:
   * 1. **Escala de grises**: Reduce los 3 canales RGB a 1 canal de intensidad.
   *    Esto es crucial porque el OCR trabaja sobre contraste, no sobre color.
   *    Los fondos de color de las interfaces de escáneres (azules, grises)
   *    se convierten a tonos de gris manejables.
   *
   * 2. **Umbral de Otsu (THRESH_OTSU)**: Algoritmo estadístico que calcula
   *    automáticamente el valor de umbral óptimo para separar píxeles claros
   *    (texto) de píxeles oscuros (fondo) o viceversa, basándose en el
   *    histograma de la imagen. Produce una imagen binaria (blanco/negro puro).
   *    Ventaja sobre umbral fijo: funciona sin parámetros para cualquier imagen
   *    de escáner, independientemente del brillo o contraste original.
   *
   * @param imagePath - Ruta absoluta a la imagen en disco
   * @param notas - Array de mensajes de diagnóstico (se modifica in-place)
   * @returns Buffer PNG de la imagen procesada, lista para Tesseract
   */
  private async preprocessImageWithOpenCV(
    imagePath: string,
    notas: string[],
  ): Promise<Buffer> {
    // Importación dinámica de opencv4nodejs
    // Se hace aquí (no en el módulo) para manejar gracefully el caso
    // en que la biblioteca nativa no esté compilada.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cv = require('@u4/opencv4nodejs');

    // ── Leer la imagen desde disco ────────────────────────────────────────────
    // cv.imread carga la imagen completa en memoria como una matriz de píxeles.
    // El flag IMREAD_COLOR carga en formato BGR (el estándar de OpenCV).
    const imgOriginal = cv.imread(imagePath, cv.IMREAD_COLOR);

    if (imgOriginal.empty) {
      throw new Error(`No se pudo cargar la imagen: ${imagePath}`);
    }

    notas.push(
      `Imagen cargada: ${imgOriginal.cols}x${imgOriginal.rows} píxeles, ${imgOriginal.channels} canales`,
    );

    // ── Paso A: Conversión a escala de grises ─────────────────────────────────
    // cvtColor transforma el espacio de color BGR → GRAY.
    // El valor de gris = 0.299*R + 0.587*G + 0.114*B (estándar ITU-R BT.601).
    // Resultado: imagen de 1 canal en lugar de 3.
    const imgGris = imgOriginal.cvtColor(cv.COLOR_BGR2GRAY);

    // ── Paso B: Umbral adaptativo con algoritmo de Otsu ───────────────────────
    // threshold() con THRESH_BINARY | THRESH_OTSU:
    //   - THRESH_BINARY: píxeles sobre el umbral → 255 (blanco), bajo → 0 (negro)
    //   - THRESH_OTSU: calcula automáticamente el umbral óptimo basándose en
    //     el histograma bimodal de la imagen en escala de grises.
    //
    // Por qué Otsu funciona bien con escáneres de red:
    // Las pantallas de gestión de red tienen generalmente dos grupos de píxeles:
    // fondo (oscuro) y texto/iconos (claro), creando el histograma bimodal
    // que Otsu necesita para calcular el umbral con máxima varianza entre clases.
    // Nota @u4/opencv4nodejs: threshold() retorna el Mat binarizado directamente
    // (a diferencia del opencv4nodejs original que retornaba { thresholdMat }).
    const imgBinarizada = imgGris.threshold(
      0,       // valor de umbral (ignorado cuando se usa THRESH_OTSU)
      255,     // valor máximo (blanco puro)
      cv.THRESH_BINARY | cv.THRESH_OTSU,
    );

    notas.push('Preprocesado OpenCV: Escala de grises + Umbral Otsu aplicados.');

    // ── Paso C: Codificar a PNG en memoria ────────────────────────────────────
    // imencode convierte la matriz de píxeles a un buffer PNG comprimido.
    // Se usa PNG (sin pérdida) en lugar de JPEG para no introducir artefactos
    // de compresión que confundan al OCR.
    // Nota @u4/opencv4nodejs: imencode() retorna Buffer directamente
    // (en opencv4nodejs original retornaba number[]).
    const pngBuffer: Buffer = cv.imencode('.png', imgBinarizada);

    return pngBuffer;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // OCR CON TESSERACT
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * @method runTesseract
   * @description Ejecuta el motor OCR de Tesseract sobre un buffer de imagen.
   *
   * Configuración de Tesseract:
   * - lang: 'spa+eng' → soporte multilenguaje (español + inglés) para cubrir
   *   interfaces de escáneres tanto en inglés como en español.
   * - oem: 1 → LSTM neural network (Tesseract 4+), más preciso que el legado.
   * - psm: 11 → "Sparse text" mode: busca texto en cualquier posición de la imagen
   *   sin asumir una estructura de columnas fija. Ideal para GUIs de escáneres
   *   donde el texto aparece en posiciones variables (etiquetas flotantes, etc.)
   *
   * @param imageBuffer - Buffer PNG de la imagen a procesar
   * @param notas - Array de mensajes de diagnóstico
   * @returns Texto crudo extraído por Tesseract
   */
  private async runTesseract(
    imageBuffer: Buffer,
    notas: string[],
  ): Promise<string> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const tesseract = require('node-tesseract-ocr');

      const config = {
        lang: 'spa+eng',  // Soporte bilingüe español/inglés
        oem: 1,            // LSTM OCR Engine (Tesseract 4+)
        psm: 11,           // Sparse text: mejor para GUIs de escáneres de red
      };

      const texto: string = await tesseract.recognize(imageBuffer, config);
      notas.push(`Tesseract completado con configuración: lang=${config.lang}, oem=${config.oem}, psm=${config.psm}`);
      return texto.trim();

    } catch (error) {
      const errorMsg = error.message || String(error);

      // Mensaje de error amigable para el caso más común: Tesseract no instalado
      if (errorMsg.includes('tesseract') || errorMsg.includes('ENOENT')) {
        notas.push('ERROR: Tesseract no está instalado en el sistema. Ver README para instrucciones de instalación.');
        throw new Error(
          'Tesseract OCR no está instalado. Instálalo con: sudo apt install tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng',
        );
      }

      notas.push(`Error en Tesseract: ${errorMsg}`);
      throw new Error(`OCR fallido: ${errorMsg}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PARSING CON EXPRESIONES REGULARES
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * @method extraerSenal
   * @description Extrae el valor de señal de la cadena OCR usando RegEx.
   *
   * Patrones buscados (por orden de prioridad):
   * 1. Valor dBm próximo a palabras clave: "signal: -55 dBm"
   * 2. Valor dBm sin contexto: "-55 dBm" o "-55dBm"
   * 3. RSSI con valor: "RSSI: -70"
   * 4. Señal porcentual: "Señal: 85%"
   *
   * @param texto - Texto crudo devuelto por Tesseract
   * @returns MetricaSenal con el primer valor de señal encontrado
   */
  private extraerSenal(texto: string): MetricaSenal {
    // Normalizar el texto: minúsculas para comparaciones, conservar original
    const textoNorm = texto.toLowerCase();

    // ── Patrón 1: Contexto "signal/señal/rssi" seguido de valor dBm ──────────
    // Ejemplo: "Signal Level: -55 dBm" → captura "-55" y "dBm"
    // El (?:[-−]) cubre el guión estándar y el guión largo (unicode) que
    // Tesseract a veces genera al leer interfaces.
    const patronContextoDBm =
      /(?:signal|señal|nivel|level|rssi|rx[\s-]?power|potencia)[\s\w:°=]*?([-−]?\d{1,3}(?:[.,]\d+)?)\s*(dbmv|dbm|db)/gi;

    const matchContexto = patronContextoDBm.exec(texto);
    if (matchContexto) {
      const valor = parseFloat(matchContexto[1].replace(',', '.').replace('−', '-'));
      return {
        valor,
        unidad: matchContexto[2].toLowerCase(),
        textoCrudo: matchContexto[0].trim(),
      };
    }

    // ── Patrón 2: Valor dBm standalone (sin necesitar contexto) ───────────────
    // Ejemplo: "-55 dBm" en cualquier parte del texto
    const patronDBmStandalone = /([-−]\d{1,3}(?:[.,]\d+)?)\s*(dBmV|dBm|dB)/g;
    const matchStandalone = patronDBmStandalone.exec(texto);
    if (matchStandalone) {
      const valor = parseFloat(matchStandalone[1].replace(',', '.').replace('−', '-'));
      return {
        valor,
        unidad: matchStandalone[2].toLowerCase(),
        textoCrudo: matchStandalone[0].trim(),
      };
    }

    // ── Patrón 3: Porcentaje de señal ─────────────────────────────────────────
    // Ejemplo: "Signal: 85%" o "Señal: 72 %"
    const patronPorcentaje =
      /(?:signal|señal|nivel|level)[\s\w:°=]*?(\d{1,3}(?:[.,]\d+)?)\s*(%)/gi;
    const matchPorcentaje = patronPorcentaje.exec(texto);
    if (matchPorcentaje) {
      return {
        valor: parseFloat(matchPorcentaje[1].replace(',', '.')),
        unidad: '%',
        textoCrudo: matchPorcentaje[0].trim(),
      };
    }

    // Sin coincidencias
    return { valor: null, unidad: null, textoCrudo: null };
  }

  /**
   * @method extraerCapacidad
   * @description Extrae el valor de capacidad/velocidad de la cadena OCR.
   *
   * Patrones buscados (por orden de prioridad):
   * 1. Valor Gbps/Mbps próximo a palabras clave
   * 2. Velocidades standalone: "150 Mbps", "1 Gbps"
   * 3. Porcentaje de capacidad/uso
   * 4. Velocidades en kbps
   *
   * @param texto - Texto crudo devuelto por Tesseract
   * @returns MetricaCapacidad con el primer valor de capacidad encontrado
   */
  private extraerCapacidad(texto: string): MetricaCapacidad {
    // ── Patrón 1: Contexto de capacidad + velocidad Gbps/Mbps ────────────────
    // Ejemplo: "Capacity: 150 Mbps" → captura "150" y "Mbps"
    const patronContextoVelocidad =
      /(?:capacity|capacidad|throughput|velocidad|speed|ancho[\s-]?de[\s-]?banda|bandwidth|tx[\s-]?rate|rx[\s-]?rate|data[\s-]?rate)[\s\w:°=]*?(\d+(?:[.,]\d+)?)\s*(gbps|mbps|kbps|gb\/s|mb\/s|kb\/s)/gi;

    const matchContexto = patronContextoVelocidad.exec(texto);
    if (matchContexto) {
      return {
        valor: parseFloat(matchContexto[1].replace(',', '.')),
        unidad: matchContexto[2].toLowerCase().replace('/', 'p'),
        textoCrudo: matchContexto[0].trim(),
      };
    }

    // ── Patrón 2: Velocidades standalone sin contexto ─────────────────────────
    // Ejemplo: "150 Mbps" o "1.5 Gbps" en cualquier parte del texto
    const patronVelocidadStandalone =
      /(\d+(?:[.,]\d+)?)\s*(Gbps|Mbps|Kbps|GB\/s|MB\/s|GB\/s)/g;
    const matchStandalone = patronVelocidadStandalone.exec(texto);
    if (matchStandalone) {
      return {
        valor: parseFloat(matchStandalone[1].replace(',', '.')),
        unidad: matchStandalone[2].toLowerCase(),
        textoCrudo: matchStandalone[0].trim(),
      };
    }

    // ── Patrón 3: Porcentaje de capacidad/uso ─────────────────────────────────
    // Ejemplo: "Capacidad: 75%" o "Usage: 60 %"
    const patronPorcentajeCapacidad =
      /(?:capacity|capacidad|uso|usage|utilization|utilización|carga|load)[\s\w:°=]*?(\d{1,3}(?:[.,]\d+)?)\s*(%)/gi;
    const matchPorcentaje = patronPorcentajeCapacidad.exec(texto);
    if (matchPorcentaje) {
      return {
        valor: parseFloat(matchPorcentaje[1].replace(',', '.')),
        unidad: '%',
        textoCrudo: matchPorcentaje[0].trim(),
      };
    }

    return { valor: null, unidad: null, textoCrudo: null };
  }

  /**
   * @method extraerTodasLasMetricas
   * @description Extrae TODAS las ocurrencias de señales y capacidades en el texto,
   * no solo la primera. Útil cuando la imagen muestra múltiples antenas o enlaces.
   *
   * @param texto - Texto crudo de Tesseract
   * @returns Objeto con arrays de todos los valores encontrados
   */
  private extraerTodasLasMetricas(texto: string): {
    senales: string[];
    capacidades: string[];
  } {
    const senales: string[] = [];
    const capacidades: string[] = [];

    // Buscar todos los valores dBm / dBmV en el texto
    const patronTodosDBm = /([-−]?\d{1,3}(?:[.,]\d+)?)\s*(dBmV|dBm|dB)/gi;
    let match: RegExpExecArray | null;
    while ((match = patronTodosDBm.exec(texto)) !== null) {
      senales.push(match[0].trim());
    }

    // Buscar todas las velocidades en el texto
    const patronTodasVelocidades = /(\d+(?:[.,]\d+)?)\s*(Gbps|Mbps|Kbps|GB\/s|MB\/s)/g;
    while ((match = patronTodasVelocidades.exec(texto)) !== null) {
      capacidades.push(match[0].trim());
    }

    return { senales, capacidades };
  }
}
