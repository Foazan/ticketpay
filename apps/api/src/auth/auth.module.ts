import { Global, Module } from '@nestjs/common';
import { AccountController } from './account.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { NikService } from './nik.service';

@Global()
@Module({ controllers: [AuthController, AccountController], providers: [AuthService, NikService], exports: [AuthService, NikService] })
export class AuthModule {}
