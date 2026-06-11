/**
 * @file app.module.ts
 * @description Módulo raíz de la aplicación NestJS.
 * Registra todos los módulos de la aplicación, incluyendo el OcrModule
 * que maneja el procesamiento de imágenes.
 */

import { Module } from '@nestjs/common';
import { OcrModule } from './ocr/ocr.module';

@Module({
  imports: [OcrModule],
})
export class AppModule {}
