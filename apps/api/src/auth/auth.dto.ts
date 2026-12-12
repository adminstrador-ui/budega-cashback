import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';

export class AdminLoginDto {
  @IsEmail() email: string;
  @IsString() @Length(6, 200) password: string;
}

export class OperatorLoginDto {
  @IsString() storeSlug: string;
  @Matches(/^\d{4,6}$/) pin: string;
}

export class RequestOtpDto {
  @IsString() phone: string;
}

export class VerifyOtpDto {
  @IsString() phone: string;
  @Matches(/^\d{6}$/) code: string;
  @IsOptional() @IsString() name?: string;
}
