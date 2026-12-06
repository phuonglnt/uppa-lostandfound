import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { MailService } from '../mail/mail.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyDto } from './dto/verify.dto';

// Cost factor for bcrypt: each +1 doubles the hashing time.
// 10 is the usual trade-off between safety and login latency.
const BCRYPT_ROUNDS = 10;

// A real hash of a throwaway random string, compared against when the email
// does not exist. Hashing takes about 100 ms, so skipping it for unknown
// addresses would make those requests measurably faster and turn response
// time into a way of discovering which accounts are registered.
const DUMMY_HASH =
  '$2b$10$etEnr/Yv5gKEowCAZTbCvOKgnKRsMtOsEtM5SpxfrGuKvHXj0nFnq';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly mail: MailService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.users.findOne({
      where: { email: dto.email },
    });

    // Three cases, one visible outcome. The response below is identical in
    // all of them, so the endpoint still cannot be used to discover which
    // addresses are registered.
    //
    //   unknown address      -> create the account, send the link
    //   known, not activated -> replace the link, send it again
    //   known and activated  -> do nothing at all
    //
    // The middle case matters: without it, a student who loses the first
    // email is stuck for good. Registering again says nothing, and signing
    // in is refused because the account was never activated.
    if (!existing || !existing.isVerified) {
      // One-time secret sent by email. The account stays inactive until this
      // token comes back (US 2). Issuing a fresh one also retires the
      // previous link, so a resend never leaves two working links behind.
      const token = randomBytes(32).toString('hex');
      // The password is replaced as well, so registering again really does
      // start over. Only whoever can read the mailbox can activate the
      // account, which is what makes this safe: somebody who registered an
      // address that is not theirs cannot keep their own password on it.
      const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

      const user = existing
        ? Object.assign(existing, { passwordHash, verificationToken: token })
        : this.users.create({
            email: dto.email,
            passwordHash,
            verificationToken: token,
            isVerified: false,
          });

      await this.users.save(user);

      // The account is already stored, so an SMTP outage must not turn the
      // request into a failure: log it and let the student try again.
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
      message:
        'If that address is valid, an activation link has been sent to it.',
    };
  }

  async verify(dto: VerifyDto) {
    const user = await this.users.findOne({
      where: { verificationToken: dto.token },
    });

    // The token is cleared the first time it is used, so a missing row covers
    // both cases at once: the token never existed, or it was already spent.
    // Telling the two apart would let an attacker confirm which tokens are
    // real, and there is nothing useful the student could do with the answer.
    if (!user) {
      throw new BadRequestException('Invalid or already used activation token.');
    }

    user.isVerified = true;
    // A one-time secret must not survive its single use: the activation link
    // stays in the mailbox forever, and anyone reading that old message could
    // otherwise replay it.
    user.verificationToken = null;
    await this.users.save(user);

    this.logger.log(`Account activated for ${user.email}`);

    return { message: 'Your account is now active. You can sign in.' };
  }

  async login(dto: LoginDto) {
    const user = await this.users.findOne({ where: { email: dto.email } });

    // Always run one bcrypt comparison, even for an unknown address, so that
    // every rejected login costs the same amount of time (see DUMMY_HASH).
    const passwordMatches = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    // One message for "no such email" and for "wrong password". Saying which
    // one failed would turn this endpoint into a way of testing whether an
    // address is registered.
    if (!user || !passwordMatches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    // Checked only once the password is known to be correct. Reporting it
    // earlier would reveal that the address exists to anyone guessing, while
    // here the caller has already proved the account is theirs (US 2).
    if (!user.isVerified) {
      throw new UnauthorizedException(
        'Account not activated. Check the link sent to your email address.',
      );
    }

    // The payload is base64, not encrypted: anyone holding the token can read
    // it. Only identity goes in, never a secret. "sub" (subject) is the
    // standard claim for the account the token belongs to.
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    this.logger.log(`Successful login for ${user.email}`);

    // The role is returned separately as well, so the frontend can lay out its
    // menus without decoding the token. It is a display hint only: every
    // protected route re-reads the role from the signed token, never from this.
    return {
      access_token: accessToken,
      user: { id: user.id, email: user.email, role: user.role },
    };
  }
}