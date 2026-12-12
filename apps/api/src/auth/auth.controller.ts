import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminLoginDto, OperatorLoginDto, RequestOtpDto, VerifyOtpDto } from './auth.dto';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('admin/login')
  admin(@Body() dto: AdminLoginDto) {
    return this.auth.adminLogin(dto.email, dto.password);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('operator/login')
  operator(@Body() dto: OperatorLoginDto) {
    return this.auth.operatorLogin(dto.storeSlug, dto.pin);
  }

  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('customer/otp')
  otp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('customer/verify')
  verify(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto.phone, dto.code, dto.name);
  }
}
