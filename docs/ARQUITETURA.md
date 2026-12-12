# Arquitetura

```
 App do cliente (Expo) ──┐
 Painel web (Next.js) ───┼──► API NestJS ──► PostgreSQL (razão + lotes)
 Balcão PWA (Next.js) ───┤        │
 Maquininha c/ API ──────┘        └──► Redis/BullMQ (expiração de reservas e de saldo)
   (adaptador por fornecedor)
```

## Princípios

- **Saldo = razão contábil.** Todo movimento é um `LedgerEntry` (CREDIT, REDEMPTION, EXPIRATION, ADJUSTMENT, REVERSAL) com `balanceAfter`.
- **Créditos em lotes (`CreditLot`)** com validade própria; resgates consomem primeiro o que vence antes (FIFO).
- **Dinheiro em centavos (int) e percentuais em basis points** (300 = 3%). Nada de float.
- **Concorrência:** toda operação de saldo roda em transação com `SELECT … FOR UPDATE` na carteira, evitando resgate duplo.
- **Resgate em duas etapas:** `RESERVED` (código 6 dígitos, expira em N min) → `CONFIRMED` com valor pago e nº do cupom, ou `CANCELLED`/`EXPIRED` (valor volta ao saldo automaticamente, pois só reservas ativas contam como "reservado").
- **Agnóstico de POS:** a regra vive na API; o modo manual usa a tela Balcão, o automático usa `/pos/:provider/*` com um adaptador por fornecedor e chave por dispositivo. Idempotência por `posTransactionId`.

## Módulos da API (`apps/api/src`)

| Módulo | Rotas | Quem usa |
| --- | --- | --- |
| `auth` | `POST /auth/admin/login`, `/auth/operator/login`, `/auth/customer/otp`, `/auth/customer/verify` | todos |
| `balcao` | `GET /balcao/lookup`, `POST /balcao/redemptions`, `…/:id/confirm`, `…/:id/cancel`, `POST /balcao/sales`, `POST /balcao/customers` | operador |
| `admin` | `/admin/stores/:id/{dashboard,reconciliation(.csv),settings,rules,customers,sales,operators}` | dono/gerente |
| `customer` | `GET /me`, `/me/qr`, `/me/statement`, `/me/redemptions/pending`, `POST /me/redemptions/:id/confirm` | app do cliente |
| `pos` | `POST /pos/:provider/redemptions`, `/confirm`, `/redemptions/:id/cancel` | maquininha |
| `wallet` | núcleo: reserva, confirmação, crédito, ajuste, estorno, expiração | interno |
| `jobs` | BullMQ: `expire-reservations` (1 min), `expire-credits` (1 h) | interno |

Documentação interativa: `http://localhost:3333/docs` (Swagger).

## Segurança e LGPD

- Operador entra com PIN (bcrypt, único por loja); tudo registra operador e horário.
- Cliente entra com celular + código (OTP de 6 dígitos, 10 min, 5 tentativas); QR do app é um token de 5 min.
- Rate limit global e mais restrito no login.
- Consentimento LGPD no cadastro; painel exporta e anonimiza os dados do cliente (o razão é mantido sem dados pessoais).

## Próximos passos

- Plugar WhatsApp Business/SMS em `NotificationsService` e Expo Push.
- App Kotlin para Cielo LIO usando `/pos/cielo-lio/*` (modo automático).
- Crédito pela leitura do QR Code da NFC-e, níveis e campanhas.
- Deploy: API no Railway/Render (Dockerfile em `apps/api`), web na Vercel, banco no Neon/Supabase.
