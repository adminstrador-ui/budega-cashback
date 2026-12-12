# Arquitetura (v0.2, Python + HTML)

## Visão geral

Um único servidor Django atende quatro áreas:

| Área | Caminho | Quem usa | Autenticação |
|---|---|---|---|
| Painel | `/painel/` | dono, gerente | usuário e senha (Django auth) |
| Balcão | `/balcao/` | operador do caixa | PIN do operador (sessão) |
| App do cliente | `/app/` | cliente | celular + código de 6 dígitos (sessão de 90 dias) |
| API | `/api/v1/` | maquininhas com API (futuro) | `X-Device-Serial` + `X-Api-Key` |

As páginas são HTML gerado no servidor, com um pouco de JavaScript só onde ajuda (teclado do PIN, contagem regressiva do código, leitura de QR pela câmera). O banco padrão é SQLite (um arquivo); PostgreSQL é opcional.

## Regras de cashback

- Valores em centavos inteiros e percentuais em pontos-base (300 = 3%).
- Cashback = piso(valor pago × percentual), com compra mínima e teto por compra opcionais. A parte paga com saldo não gera cashback.
- Regras especiais por dia da semana e horário substituem o percentual padrão (vale a de maior prioridade).
- Cada cashback vira um **lote de crédito** com validade. O uso consome primeiro o lote que vence antes.
- Saldo disponível = lotes válidos − resgates reservados.
- Máximo de uso = menor entre saldo e % máximo da compra, respeitando resgate mínimo e limite diário.
- Todo movimento vai para o **extrato** (crédito, uso, vencimento, ajuste, estorno) com o saldo depois.
- Operações de saldo rodam em transação com a carteira travada, para impedir uso em dobro.

## Fluxo do Balcão (modo manual)

1. Operador entra com PIN.
2. Identifica o cliente por CPF, celular ou QR do app (`BDG:` + token assinado que vale 5 minutos). Se não existe, cadastro rápido com aceite LGPD.
3. Informa o valor da compra e vê quanto pode usar.
4. **Usar saldo:** gera código de 6 dígitos (vale 15 min) e reserva o valor. O operador lança o desconto no SmartPos, finaliza e confirma no Balcão com valor pago e nº do cupom.
5. **Só acumular:** registra o valor pago (e o cupom, se quiser).
6. No Painel, a **Conferência** lista as vendas do dia por cupom, com planilha CSV, para comparar com o relatório de descontos do SmartPos. Erros são corrigidos com **estorno** (tira o cashback gerado e devolve o saldo usado).

## Modelo de dados

`Store` (configuração) · `StoreUser` · `CashbackRule` · `Operator` · `Customer` · `Wallet` · `CreditLot` · `LedgerEntry` · `Sale` · `Redemption` · `OtpCode` · `PosDevice`.

## Modo automático (futuro)

A API `/api/v1/pos/` (`lookup`, `reserve`, `confirm`, `cancel`, `sale`) permite que um app na maquininha (ex.: Cielo LIO, em Kotlin) aplique o desconto sem digitação. Fica desligado até ser ativado em Regras.

## LGPD

Aceite registrado no cadastro, exportação dos dados do cliente em JSON e anonimização (mantém o histórico financeiro).
