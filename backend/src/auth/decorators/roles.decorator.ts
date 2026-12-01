import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../entities/user.entity';

// The key under which the allowed roles are stored. RolesGuard reads it back
// with the Reflector, so both sides must agree on this exact string.
export const ROLES_KEY = 'roles';

// Usage: @Roles(UserRole.ADMIN) on a controller method or a whole controller.
// The decorator only records the requirement as metadata; RolesGuard is what
// enforces it. Without the guard in @UseGuards, this annotation does nothing.
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
