import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import * as jwt from 'jsonwebtoken';
import { AppConfig } from '@photopi/config';
import { APP_CONFIG } from '../../config/app-config.module';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export interface JwtTokenPayload {
  sub: string;
  email: string;
  name: string;
}

export function verifyJwtToken(
  token: string,
  secret: string,
): AuthenticatedUser {
  try {
    const decoded = jwt.verify(token, secret) as JwtTokenPayload;
    if (!decoded || typeof decoded.sub !== 'string') {
      throw new UnauthorizedException('Invalid authentication token');
    }
    return {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
    };
  } catch (err) {
    if (err instanceof UnauthorizedException) {
      throw err;
    }
    throw new UnauthorizedException('Invalid or expired authentication token');
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token.trim();
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<FastifyRequest & { user?: AuthenticatedUser }>();

    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    request.user = verifyJwtToken(token, this.config.jwtSecret);
    return true;
  }
}
