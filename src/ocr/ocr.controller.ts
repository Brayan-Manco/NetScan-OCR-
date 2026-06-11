/**
 * @file ocr.controller.ts
 * @description Controlador HTTP para el endpoint de extracción OCR.
 *
 * Expone el endpoint `POST /ocr/extract` que acepta una imagen
 * en formato multipart/form-data bajo el campo "image".
 *
 * Responsabilidades:
 * 1. Recibir el archivo mediante FileInterceptor (Multer).
 * 2. Validar que el archivo fue adjuntado correctamente.
 * 3. Delegar el procesamiento al OcrService.
 * 4. Retornar el resultado JSON al cliente o un error apropiado.
 *
 * @module OcrController
 */

import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { OcrService } from './ocr.service';

/**
 * @class OcrController
 * @description Controlador que gestiona las peticiones HTTP de OCR.
 * Usa Multer con diskStorage para persistir la imagen en disco antes
 * de procesarla, lo que permite que OpenCV lea el archivo directamente
 * desde el sistema de archivos (cv.imread).
 */
@Controller('ocr')
export class OcrController {
  /** Logger de NestJS para registrar eventos del controlador */
  private readonly logger = new Logger(OcrController.name);

  constructor(private readonly ocrService: OcrService) {}

  /**
   * @method extractData
   * @description Endpoint principal de extracción de datos.
   * Acepta imágenes PNG, JPG, BMP, TIFF, etc. vía multipart/form-data.
   *
   * Flujo:
   * 1. Multer intercepta la petición y guarda la imagen en `uploads/`
   *    con el formato: escaner-{timestamp}.{extensión}
   * 2. El archivo guardado se pasa al OcrService para su procesamiento.
   * 3. El resultado (métricas extraídas + texto crudo) se devuelve como JSON.
   *
   * @param file - Archivo de imagen subido por el usuario (Express.Multer.File)
   * @returns Objeto JSON con métricas de red extraídas y metadata de procesamiento
   * @throws HttpException 400 si no se adjunta ningún archivo
   * @throws HttpException 500 si el procesamiento OCR falla
   */
  @Post('extract')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: diskStorage({
        /**
         * Destino del archivo en disco.
         * La carpeta `uploads` es relativa al directorio de trabajo del proceso,
         * que en desarrollo es la raíz del proyecto.
         */
        destination: join(process.cwd(), 'uploads'),

        /**
         * Genera un nombre único para cada archivo usando un timestamp Unix.
         * Formato: escaner-1718123456789.png
         * Esto previene colisiones si múltiples usuarios suben archivos
         * simultáneamente y facilita la auditoría cronológica.
         */
        filename: (_req, file, callback) => {
          const timestamp = Date.now();
          const extension = extname(file.originalname).toLowerCase();
          const uniqueName = `escaner-${timestamp}${extension}`;
          callback(null, uniqueName);
        },
      }),

      /**
       * Filtro de tipos de archivo permitidos.
       * Solo acepta imágenes para prevenir subidas maliciosas.
       */
      fileFilter: (_req, file, callback) => {
        const allowedMimeTypes = /^image\/(jpeg|jpg|png|bmp|tiff|webp|gif)$/;
        if (allowedMimeTypes.test(file.mimetype)) {
          callback(null, true);
        } else {
          callback(
            new HttpException(
              `Tipo de archivo no permitido: ${file.mimetype}. Solo se aceptan imágenes.`,
              HttpStatus.BAD_REQUEST,
            ),
            false,
          );
        }
      },

      /** Límite de 20MB para imágenes de alta resolución de escáneres */
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  async extractData(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<object> {
    // Validar que el archivo fue adjuntado
    if (!file) {
      throw new HttpException(
        'No se adjuntó ningún archivo. Usa el campo "image" en el formulario.',
        HttpStatus.BAD_REQUEST,
      );
    }

    this.logger.log(
      `📥 Archivo recibido: ${file.filename} (${(file.size / 1024).toFixed(1)} KB)`,
    );

    try {
      // Delegar el procesamiento completo al servicio
      const result = await this.ocrService.processImage(file.path);
      this.logger.log(`✅ Procesamiento completado para: ${file.filename}`);
      return result;
    } catch (error) {
      this.logger.error(`❌ Error procesando ${file.filename}: ${error.message}`);
      throw new HttpException(
        {
          error: 'Error en el procesamiento de la imagen',
          detalle: error.message,
          archivo: file.originalname,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
