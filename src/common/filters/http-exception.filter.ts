import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

interface ErrorResponse {
  code: string;
  message: string;
  traceId: string;
  timestamp: string;
  path: string;
  details?: any;
  fieldErrors?: Array<{
    field: string;
    issue: string;
    rejectedValue: any;
  }>;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const traceId = uuidv4();
    const timestamp = new Date().toISOString();
    const path = request.url;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorResponse: ErrorResponse;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (status === HttpStatus.UNPROCESSABLE_ENTITY) {
        const exceptionData = exceptionResponse as any;
        if (exceptionData.errors && Array.isArray(exceptionData.errors)) {
          errorResponse = {
            code: 'DSL_VALIDATION_FAILED',
            message: exceptionData.message || 'DSL expression is invalid',
            traceId,
            timestamp,
            path,
            details: {
              errors: exceptionData.errors,
            },
          };
        } else {
          const messages = Array.isArray(exceptionData.message)
            ? exceptionData.message
            : [];
          const fieldErrors = this.formatValidationErrors(messages, request);

          errorResponse = {
            code: 'VALIDATION_FAILED',
            message: 'Некоторые поля не прошли валидацию',
            traceId,
            timestamp,
            path,
            fieldErrors,
          };
        }
      } else if (status === HttpStatus.CONFLICT) {
        const message = (exceptionResponse as any).message || '';
        if (message.includes('email') || message.includes('Email')) {
          errorResponse = {
            code: 'EMAIL_ALREADY_EXISTS',
            message: 'Пользователь с таким email уже существует',
            traceId,
            timestamp,
            path,
            details: {
              field: 'email',
              value: this.extractEmailFromRequest(request),
            },
          };
        } else {
          errorResponse = {
            code: 'CONFLICT',
            message: message || 'Resource already exists',
            traceId,
            timestamp,
            path,
          };
        }
      } else if (status === HttpStatus.BAD_REQUEST) {
        const message = (exceptionResponse as any).message || 'Bad Request';
        if (Array.isArray(message)) {
          const fieldErrors = this.formatValidationErrors(message, request);
          errorResponse = {
            code: 'VALIDATION_FAILED',
            message: 'Некоторые поля не прошли валидацию',
            traceId,
            timestamp,
            path,
            fieldErrors,
          };
          status = HttpStatus.UNPROCESSABLE_ENTITY;
        } else {
          const text = String(message);
          const isUnsupportedContentType =
            text.toLowerCase().includes('unsupported content-type') ||
            text.toLowerCase().includes('content-type');

          errorResponse = {
            code: 'BAD_REQUEST',
            message: isUnsupportedContentType
              ? 'Неподдерживаемый Content-Type'
              : 'Невалидный JSON',
            traceId,
            timestamp,
            path,
            details: {
              hint: isUnsupportedContentType
                ? 'Content-Type должен быть application/json'
                : 'Проверьте запятые/кавычки',
            },
          };
        }
      } else if (status === HttpStatus.LOCKED) {
        errorResponse = {
          code: 'USER_INACTIVE',
          message: 'Пользователь деактивирован',
          traceId,
          timestamp,
          path,
        };
      } else if (status === HttpStatus.UNAUTHORIZED) {
        const message = (exceptionResponse as any).message || 'Unauthorized';
        const loginMessage =
          message.includes('email') || message.includes('пароль')
            ? 'Неверный email или пароль'
            : 'Токен отсутствует или невалиден';

        errorResponse = {
          code: 'UNAUTHORIZED',
          message: loginMessage,
          traceId,
          timestamp,
          path,
        };
      } else if (status === HttpStatus.FORBIDDEN) {
        errorResponse = {
          code: 'FORBIDDEN',
          message:
            (exceptionResponse as any).message ||
            'Недостаточно прав для выполнения операции',
          traceId,
          timestamp,
          path,
        };
      } else if (status === HttpStatus.NOT_FOUND) {
        const message = (exceptionResponse as any).message || 'Resource not found';
        const details = (exceptionResponse as any).details;
        let userMessage = message;
        if (message.includes('User')) {
          userMessage = 'User not found';
        } else if (message.includes('Fraud rule') || message.includes('rule')) {
          userMessage = 'Правило не найдено';
        } else if (message.includes('Transaction')) {
          userMessage = 'Транзакция не найдена';
        }

        errorResponse = {
          code: 'NOT_FOUND',
          message: userMessage,
          traceId,
          timestamp,
          path,
          ...(details && { details }),
        };
      } else {
        errorResponse = {
          code: this.getErrorCode(status),
          message:
            typeof exceptionResponse === 'string'
              ? exceptionResponse
              : (exceptionResponse as any).message || 'Error',
          traceId,
          timestamp,
          path,
        };
      }
    } else {
      errorResponse = {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        traceId,
        timestamp,
        path,
      };
    }

    response.status(status).json(errorResponse);
  }

  private formatValidationErrors(
    messages: string[],
    request: Request,
  ): Array<{
    field: string;
    issue: string;
    rejectedValue: any;
  }> {
    const body = request.body || {};

    return messages.map((message) => {
      let field = 'unknown';
      let rejectedValue: any = undefined;

      const propertyMatch = message.match(/property ([\w.]+)/i);
      const fieldMatch = message.match(/([\w.]+) must/i);
      const fieldNameMatch = message.match(/^([\w.]+)/i);
      const nestedPropertyMatch = message.match(/property (\w+)\.(\w+)/i);

      if (nestedPropertyMatch) {
        field = `${nestedPropertyMatch[1]}.${nestedPropertyMatch[2]}`;
        if (body[nestedPropertyMatch[1]] && body[nestedPropertyMatch[1]][nestedPropertyMatch[2]] !== undefined) {
          rejectedValue = body[nestedPropertyMatch[1]][nestedPropertyMatch[2]];
        }
      } else if (propertyMatch) {
        field = propertyMatch[1];
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (body[parent] && body[parent][child] !== undefined) {
            rejectedValue = body[parent][child];
          }
        } else if (body[field] !== undefined) {
          rejectedValue = body[field];
        }
      } else if (fieldMatch) {
        field = fieldMatch[1].toLowerCase();
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (body[parent] && body[parent][child] !== undefined) {
            rejectedValue = body[parent][child];
          }
        } else if (body[field] !== undefined) {
          rejectedValue = body[field];
        }
      } else if (fieldNameMatch) {
        field = fieldNameMatch[1].toLowerCase();
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (body[parent] && body[parent][child] !== undefined) {
            rejectedValue = body[parent][child];
          }
        } else if (body[field] !== undefined) {
          rejectedValue = body[field];
        }
      }

      if (rejectedValue === undefined) {
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (body[parent] && body[parent][child] !== undefined) {
            rejectedValue = body[parent][child];
          }
        } else if (body[field] !== undefined) {
          rejectedValue = body[field];
        } else if (body['e-mail'] !== undefined && field === 'email') {
          rejectedValue = body['e-mail'];
        }
      }

      return {
        field,
        issue: message,
        rejectedValue: rejectedValue !== undefined ? rejectedValue : null,
      };
    });
  }

  private extractEmailFromRequest(request: Request): string | null {
    const body = request.body || {};
    return body.email || body['e-mail'] || null;
  }

  private getErrorCode(status: number): string {
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'VALIDATION_FAILED',
      423: 'LOCKED',
      500: 'INTERNAL_SERVER_ERROR',
    };
    return codes[status] || 'UNKNOWN_ERROR';
  }
}
