import { BadRequestException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

@Injectable()
export class RequireJsonMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const method = req.method.toUpperCase();
    if (!['POST', 'PUT', 'PATCH'].includes(method)) {
      return next();
    }

    const contentLengthHeader = req.headers['content-length'];
    const contentLength =
      typeof contentLengthHeader === 'string'
        ? Number.parseInt(contentLengthHeader, 10)
        : 0;
    const hasBody =
      (Number.isFinite(contentLength) && contentLength > 0) ||
      req.headers['transfer-encoding'] !== undefined;

    if (!hasBody) {
      return next();
    }

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isJson =
      contentType.includes('application/json') || contentType.includes('+json');

    if (!isJson) {
      throw new BadRequestException('Unsupported Content-Type');
    }

    return next();
  }
}

