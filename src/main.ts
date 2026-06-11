/**
 * @file main.ts
 * @description Punto de entrada principal de la aplicación NestJS.
 * Configura el servidor para usar NestExpressApplication, lo que permite
 * servir archivos estáticos (frontend) directamente desde NestJS sin
 * necesitar un servidor web externo (como Nginx o Apache).
 *
 * También verifica y crea la carpeta `uploads` si no existe al arrancar,
 * garantizando que Multer siempre tenga un destino válido donde guardar
 * las imágenes subidas por los usuarios.
 */

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { join } from 'path';
import * as fs from 'fs';

async function bootstrap() {
  // Crear la aplicación usando NestExpressApplication para acceder
  // a las capacidades de Express, incluido el servicio de archivos estáticos.
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // ─── Verificar y crear la carpeta de uploads ────────────────────────────────
  // La carpeta `uploads` se usa como destino temporal para las imágenes que
  // procesa Multer antes de pasarlas al pipeline de OpenCV + Tesseract.
  const uploadsDir = join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
    console.log(`📁 Carpeta "uploads" creada en: ${uploadsDir}`);
  }

  // ─── Servir archivos estáticos desde la carpeta `public` ───────────────────
  // Esto permite que el frontend (index.html, CSS, JS) sea accesible
  // directamente en http://localhost:3000 sin rutas adicionales.
  app.useStaticAssets(join(process.cwd(), 'public'));

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  console.log(`\n🚀 Servidor OCR de Escáneres de Red corriendo en: http://localhost:${port}`);
  console.log(`📡 Frontend disponible en:              http://localhost:${port}/index.html`);
  console.log(`🔌 Endpoint de extracción:              POST http://localhost:${port}/ocr/extract\n`);
}

bootstrap();
