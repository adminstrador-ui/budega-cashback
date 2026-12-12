import { Type } from 'class-transformer';
import {
  ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf,
} from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional() @IsInt() @Min(0) @Max(5000) cashbackPercentBps?: number;
  @IsOptional() @IsInt() @Min(1) @Max(3650) validityDays?: number;
  @IsOptional() @IsInt() @Min(0) minPurchaseCents?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) maxCashbackPerPurchaseCents?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(10000) maxRedeemPercentBps?: number;
  @IsOptional() @IsInt() @Min(0) minRedeemCents?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) maxRedeemPerDayCents?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(120) reservationTtlMinutes?: number;
  @IsOptional() @IsArray() @ArrayNotEmpty() @IsIn(['MANUAL', 'AUTOMATIC'], { each: true })
  redemptionModes?: ('MANUAL' | 'AUTOMATIC')[];
  @IsOptional() @IsBoolean() requireCustomerConfirmation?: boolean;
}

export class RuleDto {
  @IsString() name: string;
  @IsInt() @Min(0) @Max(5000) percentBps: number;
  @IsArray() @IsInt({ each: true }) weekdays: number[];
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) startTime?: string;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) endTime?: string;
  @IsOptional() @IsInt() priority?: number;
  @IsOptional() @Type(() => Date) validFrom?: Date;
  @IsOptional() @Type(() => Date) validUntil?: Date;
}

export class AdjustDto {
  @IsInt() amountCents: number;
  @IsString() @Length(3, 200) note: string;
}

export class OperatorDto {
  @IsString() name: string;
  @Matches(/^\d{4,6}$/) pin: string;
  @IsOptional() @IsIn(['CASHIER', 'MANAGER']) role?: 'CASHIER' | 'MANAGER';
}

export class AdminSaleDto {
  @IsString() customerId: string;
  @IsInt() @Min(1) paidCents: number;
  @IsOptional() @IsString() receiptNumber?: string;
}
