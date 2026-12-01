import type { Request } from 'express';
import { UserRole } from '../entities/user.entity';

// What login() puts inside the token, and therefore everything the rest of
// the application can learn about the caller without touching the database.
// "sub" (subject) is the registered JWT claim for the account the token
// belongs to; "iat" and "exp" are added by @nestjs/jwt on its own.
export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}

// JwtAuthGuard attaches the verified payload to the request so that the
// decorators and guards further down the chain can read it. Declaring the
// shape here keeps that contract in one place instead of casting at each use.
export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}
