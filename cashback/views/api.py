"""
API JSON para maquininhas com API (modo automático, futuro: Cielo LIO, Stone, PagBank).
Autenticação: cabeçalhos X-Device-Serial e X-Api-Key de um PosDevice ativo.
"""
import json
from functools import wraps

from django.contrib.auth.hashers import check_password
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .. import services as S
from ..models import PosDevice, Redemption, Sale


def device_required(view):
    @csrf_exempt
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        dev = PosDevice.objects.filter(serial=request.headers.get("X-Device-Serial", ""), active=True).select_related("store").first()
        if not dev or not check_password(request.headers.get("X-Api-Key", ""), dev.api_key_hash):
            return JsonResponse({"error": "UNAUTHORIZED"}, status=401)
        if not dev.store.mode_automatic:
            return JsonResponse({"error": "AUTOMATIC_MODE_OFF", "message": "Modo automático desligado na loja."}, status=403)
        request.device = dev
        try:
            request.data = json.loads(request.body or b"{}") if request.method == "POST" else {}
        except json.JSONDecodeError:
            return JsonResponse({"error": "INVALID_JSON"}, status=400)
        try:
            return view(request, *args, **kwargs)
        except S.CashbackError as e:
            return JsonResponse({"error": e.code, "message": e.message}, status=422)
    return wrapper


def health(request):
    return JsonResponse({"ok": True})


@device_required
@require_GET
def lookup(request):
    c = S.find_customer(request.GET.get("q", ""))
    if not c:
        return JsonResponse({"error": "NOT_FOUND"}, status=404)
    w = S.get_or_create_wallet(request.device.store, c)
    purchase = int(request.GET.get("purchaseCents") or 0)
    data = S.summary(w, purchase or None)
    out = {"customer": {"id": c.id, "name": c.name}, "availableCents": data["available_cents"]}
    if purchase:
        q = data["quote"]
        out["quote"] = {"maxCents": q.max_cents, "reason": q.reason}
    return JsonResponse(out)


@device_required
@require_POST
def reserve(request):
    c = S.find_customer(str(request.data.get("customer", "")))
    if not c:
        return JsonResponse({"error": "NOT_FOUND"}, status=404)
    w = S.get_or_create_wallet(request.device.store, c)
    r = S.reserve_redemption(request.device.store, w, int(request.data["purchaseCents"]),
                             request.data.get("amountCents"), mode="AUTOMATIC")
    return JsonResponse({"redemptionId": r.id, "code": r.code, "amountCents": r.amount_cents,
                         "expiresAt": r.expires_at.isoformat()})


@device_required
@require_POST
def confirm(request):
    r = Redemption.objects.get(id=request.data["redemptionId"], store=request.device.store)
    sale = S.confirm_redemption(r, int(request.data["paidCents"]), str(request.data.get("transactionId", "")))
    sale.source, sale.pos_transaction_id = Sale.POS, str(request.data.get("transactionId", ""))
    sale.save(update_fields=["source", "pos_transaction_id"])
    return JsonResponse({"saleId": sale.id, "cashbackCents": sale.cashback_cents})


@device_required
@require_POST
def sale(request):
    """Venda sem uso de saldo (só acumula)."""
    c = S.find_customer(str(request.data.get("customer", "")))
    if not c:
        return JsonResponse({"error": "NOT_FOUND"}, status=404)
    w = S.get_or_create_wallet(request.device.store, c)
    s = S.register_sale(request.device.store, w, int(request.data["grossCents"]), source=Sale.POS,
                        receipt_number=str(request.data.get("transactionId", "")),
                        pos_transaction_id=str(request.data.get("transactionId", "")))
    return JsonResponse({"saleId": s.id, "cashbackCents": s.cashback_cents})


@device_required
@require_POST
def cancel(request):
    r = Redemption.objects.get(id=request.data["redemptionId"], store=request.device.store)
    S.cancel_redemption(r)
    return JsonResponse({"ok": True})
