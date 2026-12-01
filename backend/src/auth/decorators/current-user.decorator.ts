import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest, JwtPayload } from '../jwt-payload';

// Reads the payload that JwtAuthGuard attached to the request, so controllers
// never have to touch the raw request object:
//
//   myClaims(@CurrentUser() user: JwtPayload)   -> the whole payload
//   myClaims(@CurrentUser('sub') userId: number) -> just one field
//
// Only meaningful behind @UseGuards(JwtAuthGuard). On an unguarded route the
// request carries no user and this returns undefined.
export const CurrentUser = createParamDecorator(
  (field: keyof JwtPayload | undefined, context: ExecutionContext) => {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return field ? user?.[field] : user;
  },
);
