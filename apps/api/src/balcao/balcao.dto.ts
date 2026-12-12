import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class RegisterCustomerDto {
  @IsString() phone: string;
  @IsOptional() @IsString() cpf?: string;
  @IsOptional() @IsString() name?: string;
  @IsBoolean() lgpdConsent: boolean;
}

export class ReserveDto {
  @IsString() customerId: string;
  /** Total da compra em centavos, antes do desconto. */
  @IsInt() @Min(1) @Max(10_000_000) purchaseCents: number;
  /** Opcional: usar menos que o máximo permitido. */
  @IsOptional() @IsInt() @Min(1) amountCents?: number;
}

export class ConfirmDto {
  /** Valor que o cliente pagou no ERP, já com o desconto. */
  @IsInt() @Min(0) paidCents: number;
  /** Nº do cupom/NFC-e no ERP, para conferência. */
  @IsString() receiptNumber: string;
  @IsOptional() @IsString() paymentMethod?: string;
}

export class CreditSaleDto {
  @IsString() customerId: string;
  @IsInt() @Min(1) paidCents: number;
  @IsString() receiptNumber: string;
  @IsOptional() @IsString() paymentMethod?: string;
}
