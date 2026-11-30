import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { RegisterDto } from './dto/register.dto';

// Cost factor for bcrypt: each +1 doubles the hashing time.
// 10 is the usual trade-off between safety and login latency.
const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.users.findOne({
      where: { email: dto.email },
    });

    // Skip creation silently when the address is already taken, so that the
    // response cannot be used to discover which accounts exist.
    if (!existing) {
      const user = this.users.create({
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        // One-time secret that will be emailed to the student. The account
        // stays inactive until this token comes back (US 2).
        verificationToken: randomBytes(32).toString('hex'),
        isVerified: false,
      });
      await this.users.save(user);
    }

    // Same answer in both branches: created, or already existing.
    return {
      message: 'If email is valid, you will receive a verification link shortly.',
    };
  }
}