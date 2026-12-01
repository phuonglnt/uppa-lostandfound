import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedRequest, JwtPayload } from '../jwt-payload';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    // The expected header is: Authorization: Bearer <token>
    // "Bearer" means whoever carries the token is treated as its owner, which
    // is why the token must never be put in a URL or logged.
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    try {
      // verifyAsync recomputes the signature with JWT_SECRET and checks "exp".
      // A tampered payload or an expired token both end up here as a throw.
      request.user = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      // The underlying message ("invalid signature", "jwt expired") is not
      // passed on: it would tell an attacker which part of the forgery failed.
      throw new UnauthorizedException('Invalid or expired token.');
    }

    // Note what this guard does NOT do: it never queries the database. That is
    // the whole point of a stateless token, and also its limit — an account
    // deleted or demoted a minute ago still has a working token until it
    // expires. Short lifetimes are the mitigation.
    return true;
  }
}
