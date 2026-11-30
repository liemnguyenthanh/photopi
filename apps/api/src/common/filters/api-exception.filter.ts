import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { ApiErrorResponse } from '@photopi/contracts';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<FastifyReply>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message: string | string[] = 'An unexpected error occurred';
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'string') {
        message = response;
        error = exception.name.replace(/Exception$/, '');
      } else if (typeof response === 'object' && response !== null) {
        const resObj = response as Record<string, unknown>;
        message =
          (resObj.message as string | string[] | undefined) ??
          exception.message;
        error =
          (resObj.error as string | undefined) ??
          exception.name.replace(/Exception$/, '');
        if (resObj.details !== undefined) {
          details = resObj.details;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Unknown exception', String(exception));
    }

    const body: ApiErrorResponse = {
      statusCode,
      error,
      message,
      ...(details !== undefined ? { details } : {}),
    };

    void reply.status(statusCode).send(body);
  }
}
