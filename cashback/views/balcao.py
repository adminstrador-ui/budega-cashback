"""Tela Balcão: celular/tablet do caixa. Operador entra com PIN."""
from functools import wraps

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .. import services as S
from ..models import Customer, Operator, Redemption, Sale
from ..utils import default_store, parse_brl


def operator_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        store = default_store()
        op = Operator.objects.filter(id=request.session.get("operator_id"), store=store, active=True).first()
        if not op:
            return redirect("balcao:pin")
        request.store, request.operator = store, op
        return view(request, *args, **kwargs)
    return wrapper


def pin(request):
    store = default_store()
    error = None
    if request.method == "POST":
        op = S.operator_by_pin(store, request.POST.get("pin", ""))
        if op:
            request.session["operator_id"] = op.id
            return redirect("balcao:inicio")
        error = "PIN incorreto."
    return render(request, "balcao/pin.html", {"store": store, "error": error})


def sair(request):
    request.session.pop("operator_id", None)
    return redirect("balcao:pin")


@operator_required
def inicio(request):
    error = None
    q = request.GET.get("q", "").strip()
    compra = request.GET.get("compra", "")
    if q:
        try:
            c = S.find_customer(q)
        except S.CashbackError as e:
            c, error = None, e.message
        if c:
            url = reverse("balcao:cliente", args=[c.id])
            return redirect(f"{url}?compra={compra}" if compra else url)
        if not error:
            digits = S.only_digits(q)
            params = f"?fone={digits}" if len(digits) in (10, 11, 13) and not S.valid_cpf(digits) else f"?cpf={digits}"
            messages.info(request, "Cliente não encontrado. Faça o cadastro rápido.")
            return redirect(reverse("balcao:cadastro") + params + (f"&compra={compra}" if compra else ""))
    pend = Redemption.objects.filter(store=request.store, status=Redemption.RESERVED,
                                     expires_at__gt=timezone.now()).select_related("wallet__customer")[:5]
    return render(request, "balcao/inicio.html", {"error": error, "q": q, "pendentes": pend})


@operator_required
def cadastro(request):
    form = {"fone": request.GET.get("fone", ""), "cpf": request.GET.get("cpf", ""), "nome": "",
            "compra": request.GET.get("compra", "")}
    error = None
    if request.method == "POST":
        form.update({k: request.POST.get(k, "") for k in ("fone", "cpf", "nome", "compra")})
        try:
            c = S.register_customer(form["fone"], form["nome"], form["cpf"], request.POST.get("lgpd") == "on")
            S.get_or_create_wallet(request.store, c)
            messages.success(request, "Cliente cadastrado.")
            url = reverse("balcao:cliente", args=[c.id])
            return redirect(f"{url}?compra={form['compra']}" if form["compra"] else url)
        except S.CashbackError as e:
            error = e.message
    return render(request, "balcao/cadastro.html", {"form": form, "error": error})


@operator_required
def cliente(request, customer_id):
    c = get_object_or_404(Customer, id=customer_id)
    w = S.get_or_create_wallet(request.store, c)
    compra = parse_brl(request.GET.get("compra", ""))
    data = S.summary(w, compra or None)
    pct, rule = S.effective_percent_bps(request.store)
    return render(request, "balcao/cliente.html", {
        "c": c, "w": w, "s": data, "compra": compra, "pct": pct, "rule": rule,
        "reason": S.REASON_TEXT.get(data["quote"].reason) if compra else None,
        "cashback_previsto": S.calc_cashback(compra, pct, request.store.min_purchase_cents,
                                            request.store.max_cashback_per_purchase_cents) if compra else 0,
    })


@operator_required
@require_POST
def reservar(request, customer_id):
    c = get_object_or_404(Customer, id=customer_id)
    w = S.get_or_create_wallet(request.store, c)
    compra = parse_brl(request.POST.get("compra"))
    valor = parse_brl(request.POST.get("valor")) or None
    try:
        r = S.reserve_redemption(request.store, w, compra, valor, operator=request.operator)
    except S.CashbackError as e:
        messages.error(request, e.message)
        return redirect(reverse("balcao:cliente", args=[c.id]) + f"?compra={request.POST.get('compra', '')}")
    return redirect("balcao:resgate", r.id)


@operator_required
def resgate(request, redemption_id):
    r = get_object_or_404(Redemption.objects.select_related("wallet__customer"), id=redemption_id, store=request.store)
    if r.status == Redemption.RESERVED and r.expires_at <= timezone.now():
        r.status = Redemption.EXPIRED
        r.save(update_fields=["status"])
    error = None
    if request.method == "POST" and r.status == Redemption.RESERVED:
        try:
            sale = S.confirm_redemption(r, parse_brl(request.POST.get("pago")), request.POST.get("cupom"),
                                        operator=request.operator)
            return redirect("balcao:pronto", sale.id)
        except S.CashbackError as e:
            error = e.message
            r.refresh_from_db()
    return render(request, "balcao/resgate.html", {
        "r": r, "c": r.wallet.customer, "error": error,
        "pago_sugerido": r.purchase_cents - r.amount_cents,
        "segundos": max(0, int((r.expires_at - timezone.now()).total_seconds())),
    })


@operator_required
@require_POST
def cancelar(request, redemption_id):
    r = get_object_or_404(Redemption, id=redemption_id, store=request.store)
    S.cancel_redemption(r)
    messages.info(request, "Resgate cancelado. Lembre de tirar o desconto no SmartPos, se já lançou.")
    return redirect("balcao:cliente", r.wallet.customer_id)


@operator_required
@require_POST
def acumular(request, customer_id):
    c = get_object_or_404(Customer, id=customer_id)
    w = S.get_or_create_wallet(request.store, c)
    try:
        sale = S.register_sale(request.store, w, parse_brl(request.POST.get("valor")),
                               receipt_number=request.POST.get("cupom", "").strip(), operator=request.operator)
    except S.CashbackError as e:
        messages.error(request, e.message)
        return redirect("balcao:cliente", c.id)
    return redirect("balcao:pronto", sale.id)


@operator_required
def pronto(request, sale_id):
    sale = get_object_or_404(Sale.objects.select_related("wallet__customer"), id=sale_id, store=request.store)
    data = S.summary(sale.wallet)
    return render(request, "balcao/pronto.html", {"sale": sale, "c": sale.wallet.customer, "s": data})
