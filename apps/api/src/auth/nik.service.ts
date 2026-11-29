import { Inject, Injectable } from '@nestjs/common';
import { nikFingerprint, nikSecret, safeEqual } from '@ticketpay/database';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

/** Turns a NIK into its keyed fingerprint. The NIK itself is never stored or logged. */
@Injectable()
export class NikService {
  private readonly secret: string;

  constructor(@Inject(ENV) env: Env) {
    this.secret = nikSecret({ NIK_HMAC_SECRET: env.NIK_HMAC_SECRET, JWT_SECRET: env.JWT_SECRET });
  }

  fingerprint(nik: string): string {
    return nikFingerprint(nik, this.secret);
  }

  matches(nik: string, fingerprint: string): boolean {
    return safeEqual(this.fingerprint(nik), fingerprint);
  }
}
