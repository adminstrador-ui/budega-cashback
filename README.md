# Budega Cashback

Sistema de cashback da **Budega Conveniência**, agnóstico de maquininha/ERP.
O desconto do cashback pode ser lançado **manualmente no ERP** (SmartPos, caminho principal, via tela Balcão)
ou **automaticamente** numa maquininha com API (Cielo LIO, Stone, PagBank — fase futura).

| App | Pasta | Stack | Para quem |
| --- | --- | --- | --- |
| API | `apps/api` | NestJS + Prisma + PostgreSQL + Redis/BullMQ | todos os apps |
| Painel web | `apps/web` (`/dashboard`, `/clientes`…) | Next.js + Tailwind + Recharts | dono/gerente |
| Tela Balcão (PWA) | `apps/web` (`/balcao`) | Next.js instalável no celular/tablet | operador do caixa |
| App do cliente | `apps/mobile` | React Native + Expo Router | cliente final |
| Regras de negócio | `packages/shared` | TypeScript puro + Vitest | API e apps |

## Rodar no seu computador (sem programar)

1. Instale o [Docker Desktop](https://www.docker.com/products/docker-desktop/) e abra o programa (no Windows ele pede para ativar o WSL; aceite e reinicie se pedir).
2. Baixe este projeto: botão verde **Code** → **Download ZIP**, e descompacte numa pasta.
3. Dê dois cliques em **iniciar-windows.bat** (Windows) ou **iniciar-mac.command** (Mac; na primeira vez, clique com o botão direito → Abrir).
4. Na primeira vez leva de 5 a 10 minutos. Quando terminar, o painel abre sozinho no navegador:
   - Painel: http://localhost:3000 — `dono@budega.local` / `budega123`
   - Balcão: http://localhost:3000/balcao — PIN `1234`
   - Para usar o Balcão no celular, na mesma rede Wi-Fi: http://IP-DO-COMPUTADOR:3000/balcao
5. Para desligar: **parar-windows.bat** ou **parar-mac.command**. Os dados ficam guardados para a próxima vez.

## Rodar localmente (desenvolvimento)

Pré-requisitos: Node 22, pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env            # e apps/api/.env.example -> apps/api/.env
pnpm db:up                      # Postgres + Redis no Docker
pnpm --filter @budega/shared build
pnpm db:migrate                 # cria as tabelas
pnpm db:seed                    # loja, regras padrão, usuários e 30 dias de dados de demonstração
pnpm dev                        # API em :3333 (docs em /docs) e web em :3000
```

Acessos do seed:

- Painel: http://localhost:3000 — `dono@budega.local` / `budega123`
- Balcão: http://localhost:3000/balcao — PIN `1234`
- App do cliente: `pnpm dev:mobile`, abra no Expo Go e entre com `(85) 99999-0001`; o código de login aparece no terminal da API (`OTP_PROVIDER=console`).

Seed sem histórico fictício: `DEMO_HISTORY=0 pnpm db:seed`.

## Testes

```bash
pnpm test                        # regras (shared) + utilitários da API
API=http://localhost:3333 ./scripts/smoke.sh   # fluxo completo do balcão contra a API rodando
```

## Configuração por loja (padrões do seed)

Tudo é editável no painel em **Regras e configurações**:

| Configuração | Padrão |
| --- | --- |
| Cashback sobre o valor pago | 3% |
| Validade do saldo | 60 dias |
| Uso máximo do saldo por compra | 50% da compra |
| Resgate mínimo | R$ 5,00 |
| Validade do código de resgate | 15 min |
| Modos de resgate | Manual (Balcão) |
| Regras especiais | ex.: "Sexta em dobro" (6%), criada desativada |

## Fluxo do balcão (modo manual)

1. Operador abre `/balcao`, entra com PIN, digita o valor da compra e identifica o cliente (CPF, celular ou QR do app).
2. Toca em **Usar R$ X de cashback**: a API reserva o valor e gera um código de 6 dígitos válido por 15 min.
3. Operador lança esse desconto no SmartPos e finaliza a venda.
4. Informa valor pago + nº do cupom e confirma: a API debita o saldo (lotes que vencem primeiro) e credita o cashback novo sobre o valor pago.
5. No fim do dia, **Conferência** lista os descontos por cupom para bater com o relatório de descontos do ERP (exporta CSV).

Mais detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).
