import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { MailService } from '../mail/mail.service';
import { RegisterDto } from './dto/register.dto';

// Cost factor for bcrypt: each +1 doubles the hashing time.
// 10 is the usual trade-off between safety and login latency.
const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly mail: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.users.findOne({
      where: { email: dto.email },
    });

    // Skip creation silently when the address is already taken, so that the
    // response cannot be used to discover which accounts exist.
    if (!existing) {
      // One-time secret sent by email. The account stays inactive until
      // this token comes back (US 2).
      const token = randomBytes(32).toString('hex');

      await this.users.save(
        this.users.create({
          email: dto.email,
          passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
          verificationToken: token,
          isVerified: false,
        }),
      );

      // The account is already stored, so an SMTP outage must not turn the
      // request into a failure: log it and let the student ask for a resend.
      try {
        await this.mail.sendVerification(dto.email, token);
      } catch (error) {
        this.logger.error(
          `Could not send the verification email to ${dto.email}`,
          error as Error,
        );
      }
    }

    // Same answer in both branches: created, or already existing.
    return {
      message: 'If email is valid, you will receive a verification link shortly.',
    };
  }
}