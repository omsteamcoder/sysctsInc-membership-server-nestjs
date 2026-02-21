import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import * as dotenv from "dotenv";
import { ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import { NestExpressApplication } from "@nestjs/platform-express"; // <-- import this
import { join } from "path";
import express from "express";

dotenv.config();

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule); // <-- cast here
  const allowedOrigins = process.env.FRONTEND_URLS
    ? process.env.FRONTEND_URLS.split(",").map((url) => url.trim())
    : [];

  const corsCredentials = process.env.CORS_CREDENTIALS === "true";
  const corsMaxAge = parseInt(process.env.CORS_MAX_AGE || "86400", 10);
  const appEnv = process.env.APP_ENV;
  // CORS configuration
  const corsOptions = {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Allow requests without origin (mobile apps, curl, etc.)
      if (!origin) return callback(null, true);

      // Always allow in development
      if (appEnv === "development") return callback(null, true);

      // Check against .env origins
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        console.warn(`🚫 CORS blocked: ${origin}`);
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: corsCredentials,
    maxAge: corsMaxAge,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
    allowedHeaders: [
      "Origin",
      "X-Requested-With",
      "Content-Type",
      "Accept",
      "Authorization",
      "X-API-Key",
      "X-CSRF-Token",
      "Access-Control-Allow-Headers",
      "Access-Control-Allow-Origin",
      "X-Requested-With",
      "X-HTTP-Method-Override",
      "Cache-Control",
      "Pragma",
      "If-Match",
      "If-Modified-Since",
      "If-None-Match",
      "If-Unmodified-Since",
    ],
    exposedHeaders: [
      "Authorization",
      "X-API-Key",
      "X-Total-Count",
      "Content-Range",
      "Content-Length",
      "ETag",
    ],
    preflightContinue: false,
    optionsSuccessStatus: 204,
  };

  app.enableCors(corsOptions);
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));

  app.disable("etag");
  // Security middleware
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          scriptSrc: ["'self'"],
        },
      },
    }),
  );

  app.useStaticAssets(join(__dirname, "..", "uploads"), {
    prefix: "/uploads/", // now /uploads/* maps to your filesystem
  });

  // Global pipes and settings
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: false,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global prefix
  app.setGlobalPrefix("api");

  const port = process.env.PORT || 5000;
  const APP_URL = process.env.APP_URL;
  const instanceId = process.env.INSTANCE_ID || "primary";

  await app.listen(port);

  console.log(`🚀 Server instance ${instanceId} running at ${APP_URL}`);
  console.log(
    `🌐 CORS configured for environment: ${
      process.env.APP_ENV || "development"
    }`,
  );
  console.log(`🔒 Security headers enabled`);
}

bootstrap();
