"""Painel web do dono/gerente."""
import csv
import json
from datetime import datetime, timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from .. import services as S
from ..models import CashbackRule, CreditLot, Customer, LedgerEntry, Operator, Redemption, Sale, Wallet
from ..templatetags.money import fmt_brl
from ..utils import parse_brl, store_for_user


def _store(request):
    return store_for_user(request.user)


@login_required
def dashboard(request):
    store = _store(request)
    S.expire_all()
    now = timezone.localtime()
    dias = int(request.GET.get("dias", 30)) if request.GET.get("dias") in ("7", "30", "90") else 30
    start = (now - timedelta(days=dias - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    entries = LedgerEntry.objects.filter(wallet__store=store, created_at__gte=start)
    gerado = entries.filter(type=LedgerEntry.CREDIT).aggregate(s=Sum("amount_cents"))["s"] or 0
    usado = -(entries.filter(type=LedgerEntry.REDEMPTION).aggregate(s=Sum("amount_cents"))["s"] or 0)
    vencido = -(entries.filter(type=LedgerEntry.EXPIRATION).aggregate(s=Sum("amount_cents"))["s"] or 0)
    sales = Sale.objects.filter(store=store, created_at__gte=start, reversed_at__isnull=True)
    vendas = sales.aggregate(n=Count("id"), total=Sum("paid_cents"), clientes=Count("wallet", distinct=True))
    aberto = CreditLot.objects.filter(wallet__store=store, expires_at__gt=timezone.now()).aggregate(
        s=Sum("remaining_cents"))["s"] or 0
    vence7 = CreditLot.objects.filter(wallet__store=store, expires_at__gt=timezone.now(),
                                      expires_at__lte=timezone.now() + timedelta(days=7)).aggregate(
        s=Sum("remaining_cents"))["s"] or 0

    # barras por dia (gerado x usado), desenhadas em HTML/CSS pelo servidor
    por_dia = {}
    for e in entries.filter(type__in=[LedgerEntry.CREDIT, LedgerEntry.REDEMPTION]).values("type", "amount_cents", "created_at"):
        d = timezone.localtime(e["created_at"]).date()
        g, u = por_dia.get(d, (0, 0))
        por_dia[d] = (g + e["amount_cents"], u) if e["type"] == LedgerEntry.CREDIT else (g, u - e["amount_cents"])
    days = [(start + timedelta(days=i)).date() for i in range(dias)]
    top = max([max(por_dia.get(d, (0, 0))) for d in days] + [1])
    barras = [{"dia": d, "g": por_dia.get(d, (0, 0))[0], "u": por_dia.get(d, (0, 0))[1],
               "gh": round(por_dia.get(d, (0, 0))[0] * 100 / top), "uh": round(por_dia.get(d, (0, 0))[1] * 100 / top),
               "label": d.strftime("%d/%m") if (dias <= 7 or i % (5 if dias <= 30 else 15) == 0) else ""}
              for i, d in enumerate(days)]
    melhores = (Sale.objects.filter(store=store, created_at__gte=start, reversed_at__isnull=True)
                .values("wallet__customer__id", "wallet__customer__name", "wallet__customer__phone")
                .annotate(total=Sum("paid_cents"), n=Count("id")).order_by("-total")[:5])
    return render(request, "painel/dashboard.html", {
        "store": store, "dias": dias, "gerado": gerado, "usado": usado, "vencido": vencido, "vendas": vendas,
        "aberto": aberto, "vence7": vence7, "barras": barras, "melhores": melhores,
        "retorno": round(usado * 100 / gerado) if gerado else 0,
        "pendentes": Redemption.objects.filter(store=store, status=Redemption.RESERVED, expires_at__gt=timezone.now()).count(),
        "aba": "geral",
    })


@login_required
def clientes(request):
    store = _store(request)
    q = request.GET.get("q", "").strip()
    qs = Customer.objects.filter(wallets__store=store).annotate(
        saldo=Sum("wallets__lots__remaining_cents", filter=Q(wallets__lots__expires_at__gt=timezone.now()))
    ).order_by("name")
    if q:
        d = S.only_digits(q)
        cond = Q(name__icontains=q)
        if d:
            cond |= Q(phone__contains=d) | Q(cpf__contains=d)
        qs = qs.filter(cond)
    return render(request, "painel/clientes.html", {"store": store, "clientes": qs[:200], "q": q, "aba": "clientes"})


@login_required
def cliente(request, customer_id):
    store = _store(request)
    c = get_object_or_404(Customer, id=customer_id)
    w = S.get_or_create_wallet(store, c)
    if request.method == "POST":
        valor = parse_brl(request.POST.get("valor"))
        if request.POST.get("tipo") == "debito":
            valor = -valor
        try:
            S.adjust(w, valor, request.POST.get("motivo", ""), by=request.user.get_username())
            messages.success(request, "Ajuste lançado.")
        except S.CashbackError as e:
            messages.error(request, e.message)
        return redirect("painel:cliente", c.id)
    data = S.summary(w)
    stats = w.sales.filter(reversed_at__isnull=True).aggregate(n=Count("id"), total=Sum("paid_cents"))
    return render(request, "painel/cliente.html", {
        "store": store, "c": c, "s": data, "entries": w.entries.select_related("sale")[:100], "stats": stats,
        "aba": "clientes",
    })


@login_required
def cliente_exportar(request, customer_id):
    store = _store(request)
    c = get_object_or_404(Customer, id=customer_id)
    w = S.get_or_create_wallet(store, c)
    data = {
        "cliente": {"nome": c.name, "celular": c.phone, "cpf": c.cpf, "cadastro": c.created_at.isoformat(),
                    "consentimento_lgpd": c.lgpd_consent_at.isoformat() if c.lgpd_consent_at else None},
        "extrato": [{"data": e.created_at.isoformat(), "tipo": e.get_type_display(), "valor_centavos": e.amount_cents,
                     "saldo_depois": e.balance_after, "obs": e.note} for e in w.entries.all()],
        "compras": [{"data": s.created_at.isoformat(), "valor_pago_centavos": s.paid_cents,
                     "desconto_centavos": s.discount_cents, "cupom": s.receipt_number} for s in w.sales.all()],
    }
    resp = HttpResponse(json.dumps(data, ensure_ascii=False, indent=2), content_type="application/json")
    resp["Content-Disposition"] = f'attachment; filename="cliente-{c.id}.json"'
    return resp


@login_required
@require_POST
def cliente_anonimizar(request, customer_id):
    c = get_object_or_404(Customer, id=customer_id)
    S.anonymize_customer(c)
    messages.success(request, "Dados pessoais removidos (LGPD). O histórico financeiro foi mantido.")
    return redirect("painel:clientes")


def _parse_date(s):
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return timezone.localdate()


def _conferencia_rows(store, dia):
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(dia, datetime.min.time()), tz)
    return (Sale.objects.filter(store=store, created_at__gte=start, created_at__lt=start + timedelta(days=1))
            .select_related("wallet__customer", "operator").order_by("created_at"))


@login_required
def conferencia(request):
    store = _store(request)
    dia = _parse_date(request.GET.get("data"))
    rows = list(_conferencia_rows(store, dia))
    validas = [r for r in rows if not r.reversed_at]
    if request.GET.get("formato") == "csv":
        resp = HttpResponse(content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="conferencia-{dia.isoformat()}.csv"'
        resp.write("﻿")
        wr = csv.writer(resp, delimiter=";")
        wr.writerow(["Hora", "Cupom", "Cliente", "Celular", "Operador", "Valor da compra", "Desconto cashback",
                     "Valor pago", "Cashback gerado", "Situação"])
        for r in rows:
            wr.writerow([timezone.localtime(r.created_at).strftime("%H:%M"), r.receipt_number,
                         r.wallet.customer.name, r.wallet.customer.phone, r.operator.name if r.operator else "",
                         fmt_brl(r.gross_cents), fmt_brl(r.discount_cents), fmt_brl(r.paid_cents),
                         fmt_brl(r.cashback_cents), "Estornada" if r.reversed_at else "OK"])
        return resp
    return render(request, "painel/conferencia.html", {
        "store": store, "dia": dia, "rows": rows, "aba": "conferencia",
        "anterior": dia - timedelta(days=1), "proximo": dia + timedelta(days=1),
        "tot_desc": sum(r.discount_cents for r in validas), "tot_cb": sum(r.cashback_cents for r in validas),
        "tot_pago": sum(r.paid_cents for r in validas), "n_desc": sum(1 for r in validas if r.discount_cents),
    })


@login_required
@require_POST
def estornar(request, sale_id):
    store = _store(request)
    sale = get_object_or_404(Sale, id=sale_id, store=store)
    try:
        S.reverse_sale(sale, by=request.user.get_username())
        messages.success(request, "Venda estornada: cashback retirado e saldo usado devolvido.")
    except S.CashbackError as e:
        messages.error(request, e.message)
    return redirect(f"/painel/conferencia/?data={timezone.localtime(sale.created_at).date().isoformat()}")


FIELDS_BRL = ["min_purchase_cents", "max_cashback_per_purchase_cents", "min_redeem_cents", "max_redeem_per_day_cents"]
DIAS = [(0, "Dom"), (1, "Seg"), (2, "Ter"), (3, "Qua"), (4, "Qui"), (5, "Sex"), (6, "Sáb")]


def _pct_to_bps(v):
    return parse_brl(v)  # "3" -> 300 ; "2,5" -> 250


@login_required
def configuracoes(request):
    store = _store(request)
    if request.method == "POST":
        acao = request.POST.get("acao")
        if acao == "loja":
            store.name = request.POST.get("name", store.name).strip() or store.name
            store.cashback_percent_bps = _pct_to_bps(request.POST.get("cashback_percent"))
            store.max_redeem_percent_bps = min(10000, _pct_to_bps(request.POST.get("max_redeem_percent")))
            store.validity_days = max(1, int(request.POST.get("validity_days") or 60))
            store.reservation_ttl_minutes = max(1, int(request.POST.get("reservation_ttl_minutes") or 15))
            for f in FIELDS_BRL:
                raw = request.POST.get(f, "").strip()
                setattr(store, f, parse_brl(raw) if raw else (0 if f in ("min_purchase_cents", "min_redeem_cents") else None))
            store.mode_manual = request.POST.get("mode_manual") == "on"
            store.mode_automatic = request.POST.get("mode_automatic") == "on"
            store.require_customer_confirmation = request.POST.get("require_customer_confirmation") == "on"
            if not (store.mode_manual or store.mode_automatic):
                store.mode_manual = True
            store.save()
            messages.success(request, "Configurações salvas.")
        elif acao == "nova_regra":
            CashbackRule.objects.create(
                store=store, name=request.POST.get("nome", "").strip() or "Regra especial",
                percent_bps=_pct_to_bps(request.POST.get("percent")),
                weekdays=",".join(request.POST.getlist("dias")),
                start_time=request.POST.get("inicio") or None, end_time=request.POST.get("fim") or None,
                priority=int(request.POST.get("prioridade") or 10))
            messages.success(request, "Regra criada.")
        elif acao in ("alternar_regra", "excluir_regra"):
            r = get_object_or_404(CashbackRule, id=request.POST.get("id"), store=store)
            if acao == "excluir_regra":
                r.delete()
            else:
                r.active = not r.active
                r.save()
        return redirect("painel:configuracoes")
    rules = list(store.rules.order_by("-active", "-priority", "name"))
    for r in rules:
        ds = r.weekday_list()
        r.dias_txt = ", ".join(n for i, n in DIAS if i in ds) or "Todos os dias"
    pct, rule = S.effective_percent_bps(store)
    return render(request, "painel/configuracoes.html", {
        "store": store, "rules": rules, "dias": DIAS, "aba": "config", "pct_agora": pct, "regra_agora": rule,
        "exemplo": {"compra": 5000, "cb": S.calc_cashback(5000, store.cashback_percent_bps, store.min_purchase_cents,
                                                          store.max_cashback_per_purchase_cents)},
    })


@login_required
def operadores(request):
    store = _store(request)
    if request.method == "POST":
        acao = request.POST.get("acao")
        pin = S.only_digits(request.POST.get("pin", ""))
        if acao == "novo":
            if len(pin) < 4:
                messages.error(request, "O PIN precisa ter pelo menos 4 números.")
            elif S.pin_in_use(store, pin):
                messages.error(request, "Esse PIN já é de outro operador.")
            else:
                op = Operator(store=store, name=request.POST.get("nome", "").strip() or "Operador")
                op.set_pin(pin)
                op.save()
                messages.success(request, f"Operador {op.name} criado.")
        else:
            op = get_object_or_404(Operator, id=request.POST.get("id"), store=store)
            if acao == "alternar":
                op.active = not op.active
                op.save()
            elif acao == "pin":
                if len(pin) < 4 or S.pin_in_use(store, pin, exclude_id=op.id):
                    messages.error(request, "PIN inválido ou já usado por outro operador.")
                else:
                    op.set_pin(pin)
                    op.save()
                    messages.success(request, "PIN alterado.")
        return redirect("painel:operadores")
    ops = store.operators.annotate(vendas=Count("sale")).order_by("-active", "name")
    return render(request, "painel/operadores.html", {"store": store, "ops": ops, "aba": "operadores"})
