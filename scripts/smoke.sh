#!/usr/bin/env bash
# Teste de fumaça do fluxo do balcão (modo manual). Requer API rodando + seed.
set -euo pipefail
API=${API:-http://localhost:3333}
j() { curl -fsS -H 'Content-Type: application/json' "$@"; }

OP=$(j -X POST $API/auth/operator/login -d '{"storeSlug":"budega","pin":"1234"}' | jq -r .token)
AUTH=(-H "Authorization: Bearer $OP")

echo "1) Cliente pelo CPF, compra de R\$ 32,00"
j "${AUTH[@]}" "$API/balcao/lookup?q=529.982.247-25&purchaseCents=3200" | jq '{customer, availableCents, maxRedeemableCents}'
CID=$(j "${AUTH[@]}" "$API/balcao/lookup?q=52998224725" | jq -r .customer.id)

echo "2) Reserva o resgate (código de 6 dígitos)"
R=$(j "${AUTH[@]}" -X POST $API/balcao/redemptions -d "{\"customerId\":\"$CID\",\"purchaseCents\":3200}")
echo "$R" | jq '{code, amountCents, expiresAt}'
RID=$(echo "$R" | jq -r .id)

echo "3) Operador lança o desconto no ERP e confirma com valor pago + cupom"
j "${AUTH[@]}" -X POST $API/balcao/redemptions/$RID/confirm -d '{"paidCents":1600,"receiptNumber":"NFC-000123","paymentMethod":"PIX"}' | jq

echo "4) Venda só creditando cashback"
j "${AUTH[@]}" -X POST $API/balcao/sales -d "{\"customerId\":\"$CID\",\"paidCents\":5000,\"receiptNumber\":\"NFC-000124\"}" | jq '{cashbackCents, balanceCents}'

echo "5) Conferência do dia no painel"
ADM=$(j -X POST $API/auth/admin/login -d '{"email":"dono@budega.local","password":"budega123"}' | jq -r .token)
DAY=$(TZ=America/Sao_Paulo date +%F)
j -H "Authorization: Bearer $ADM" "$API/admin/stores/store_budega/reconciliation?day=$DAY" | jq .totals
j -H "Authorization: Bearer $ADM" "$API/admin/stores/store_budega/dashboard?days=30" | jq '{generatedCents, redeemedCents, outstandingCents, activeCustomers}'
echo OK
