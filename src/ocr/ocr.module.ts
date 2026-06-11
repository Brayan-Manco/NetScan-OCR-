/**
 * @file ocr.module.ts
 * @description Módulo NestJS que agrupa todos los componentes relacionados
 * con el procesamiento OCR de imágenes de escáneres de red.
 *
 * Este módulo encapsula:
 * - OcrController: maneja la recepción del archivo vía HTTP multipart/form-data
 * - OcrService: ejecuta el pipeline OpenCV → Tesseract → RegEx
 *
 * Al registrarlo en AppModule, NestJS inyecta las dependencias automáticamente.
 */

import { Module } from '@nestjs/common';
import { OcrController } from './ocr.controller';
import { OcrService } from './ocr.service';

@Module({
  controllers: [OcrController],
  providers: [OcrService],
})
export class OcrModule {}
