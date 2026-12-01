import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../entities/user.entity';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { AuthenticatedRequest } from '../jwt-payload';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Look for @Roles on the method first, then on the controller class, so a
    // controller-wide rule can be overridden on a single route.
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No @Roles on the route means "any authenticated user". JwtAuthGuard has
    // already established who that is; there is nothing left to check here.
    if (!required?.length) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // The role comes from the signed token, never from the request body, so a
    // caller cannot grant it to themselves.
    if (!user || !required.includes(user.role)) {
      // 403 and not 401: the caller is correctly identified, they simply are
      // not allowed. Answering 401 would suggest signing in again would help.
      throw new ForbiddenException(
        'This action is restricted to administrators.',
      );
    }

    return true;
  }
}
