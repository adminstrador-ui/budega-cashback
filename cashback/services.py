"""
Regras de negócio do cashback. Toda mudança de saldo passa por aqui, dentro de
transaction.atomic() com a carteira travada (select_for_update) para impedir gasto duplo.
"""
import secrets
from dataclasses import dataclass
from datetime import timedelta

from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from .models import (CashbackRule, CreditLot, Customer, LedgerEntry, OtpCode, Operator,
                     Redemption, Sale, Store, Wallet)


class CashbackError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


# ---------------------------------------------------------------- regras puras

def effective_percent_bps(store, when=None, rules=None):
    """Percentual que vale agora: a regra ativa de maior prioridade, ou o padrão da loja."""
    when = timezone.localtime(when or timezone.now())
    weekday = (when.weekday() + 1) % 7  # 0=domingo
    t = when.time()
    rules = rules if rules is not None else store.rules.filter(active=True)
    best = None
    for r in rules:
        if not r.active:
            continue
        days = r.weekday_list()
        if days and weekday not in days:
            continue
        if r.start_time and t < r.start_time:
            continue
        if r.end_time and t >= r.end_time:
            continue
        if best is None or r.priority > best.priority:
            best = r
    return (best.percent_bps, best.name) if best else (store.cashback_percent_bps, None)


def calc_cashback(paid_cents, percent_bps, min_purchase_cents=0, cap_cents=None):
    if paid_cents <= 0 or paid_cents < (min_purchase_cents or 0):
        return 0
    value = paid_cents * percent_bps // 10000
    if cap_cents is not None:
        value = min(value, cap_cents)
    return value


@dataclass
class Quote:
    available_cents: int
    max_cents: int
    reason: str | None  # NO_BALANCE | BELOW_MINIMUM | DAILY_LIMIT | None


def calc_redeem_quote(available, purchase_cents, store, used_today_cents=0):
    if available <= 0:
        return Quote(available, 0, "NO_BALANCE")
    limit = purchase_cents * store.max_redeem_percent_bps // 10000
    max_cents = min(available, limit)
    reason = None
    if store.max_redeem_per_day_cents is not None:
        left = max(0, store.max_redeem_per_day_cents - used_today_cents)
        if left < max_cents:
            max_cents = left
            reason = "DAILY_LIMIT" if left < store.min_redeem_cents else None
    if reason is None and max_cents < store.min_redeem_cents:
        return Quote(available, 0, "BELOW_MINIMUM")
    if reason:
        return Quote(available, 0, reason)
    return Quote(available, max_cents, None)


REASON_TEXT = {
    "NO_BALANCE": "Cliente ainda não tem saldo.",
    "BELOW_MINIMUM": "Saldo ou compra abaixo do mínimo para usar.",
    "DAILY_LIMIT": "Limite diário de uso atingido.",
}


# ---------------------------------------------------------------- utilidades

def only_digits(s):
    return "".join(c for c in (s or "") if c.isdigit())


def normalize_phone(raw):
    d = only_digits(raw)
    if d.startswith("55") and len(d) >= 12:
        d = d[2:]
    if len(d) not in (10, 11):
        raise CashbackError("INVALID_PHONE", "Celular inválido. Use DDD + número.")
    return "+55" + d


def valid_cpf(cpf):
    d = only_digits(cpf)
    if len(d) != 11 or d == d[0] * 11:
        return False
    for i in (9, 10):
        s = sum(int(d[j]) * (i + 1 - j) for j in range(i))
        if (s * 10 % 11) % 10 != int(d[i]):
            return False
    return True


def find_customer(query):
    """Busca por CPF, celular ou QR do app ("BDG:..."). Devolve Customer ou None."""
    q = (query or "").strip()
    if q.upper().startswith("BDG:"):
        from .tokens import read_qr_token
        cid = read_qr_token(q[4:])
        if not cid:
            raise CashbackError("QR_EXPIRED", "QR vencido. Peça ao cliente para abrir o app de novo.")
        return Customer.objects.filter(id=cid).first()
    d = only_digits(q)
    if len(d) == 11 and valid_cpf(d):
        c = Customer.objects.filter(cpf=d).first()
        if c:
            return c
    try:
        return Customer.objects.filter(phone=normalize_phone(d)).first()
    except CashbackError:
        return None


def get_or_create_wallet(store, customer):
    w, _ = Wallet.objects.get_or_create(store=store, customer=customer)
    return w


def _lock(wallet_id):
    return Wallet.objects.select_for_update().get(id=wallet_id)


def lots_total(wallet, now=None):
    now = now or timezone.now()
    return wallet.lots.filter(expires_at__gt=now, remaining_cents__gt=0).aggregate(
        s=Sum("remaining_cents"))["s"] or 0


def reserved_total(wallet, now=None):
    now = now or timezone.now()
    return Redemption.objects.filter(wallet=wallet, status=Redemption.RESERVED, expires_at__gt=now).aggregate(
        s=Sum("amount_cents"))["s"] or 0


def available(wallet, now=None):
    return lots_total(wallet, now) - reserved_total(wallet, now)


def used_today(wallet, now=None):
    now = timezone.localtime(now or timezone.now())
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return -(wallet.entries.filter(type=LedgerEntry.REDEMPTION, created_at__gte=start).aggregate(
        s=Sum("amount_cents"))["s"] or 0)


def next_expiry(wallet, now=None):
    now = now or timezone.now()
    lot = wallet.lots.filter(expires_at__gt=now, remaining_cents__gt=0).order_by("expires_at").first()
    if not lot:
        return None
    total = wallet.lots.filter(expires_at=lot.expires_at, remaining_cents__gt=0).aggregate(
        s=Sum("remaining_cents"))["s"]
    return {"date": lot.expires_at, "cents": total}


def _entry(wallet, type_, amount, now, sale=None, note="", by=""):
    wallet.balance_cents += amount
    wallet.save(update_fields=["balance_cents"])
    return LedgerEntry.objects.create(wallet=wallet, type=type_, amount_cents=amount,
                                      balance_after=wallet.balance_cents, sale=sale, note=note,
                                      created_by=by, created_at=now)


def _consume_lots(wallet, amount, now):
    """Consome lotes do que vence primeiro (FIFO por validade)."""
    left = amount
    for lot in wallet.lots.select_for_update().filter(expires_at__gt=now, remaining_cents__gt=0).order_by(
            "expires_at", "id"):
        take = min(left, lot.remaining_cents)
        lot.remaining_cents -= take
        lot.save(update_fields=["remaining_cents"])
        left -= take
        if left == 0:
            break
    if left:
        raise CashbackError("NO_BALANCE", "Saldo insuficiente.")


def _expire_in_wallet(wallet, now):
    """Vence lotes passados (chamado de forma preguiçosa antes de mexer no saldo)."""
    expired = 0
    for lot in wallet.lots.select_for_update().filter(expires_at__lte=now, remaining_cents__gt=0):
        expired += lot.remaining_cents
        lot.remaining_cents = 0
        lot.save(update_fields=["remaining_cents"])
    if expired:
        _entry(wallet, LedgerEntry.EXPIRATION, -expired, now, note="Saldo vencido")
    Redemption.objects.filter(wallet=wallet, status=Redemption.RESERVED, expires_at__lte=now).update(
        status=Redemption.EXPIRED)
    return expired


def expire_all(now=None):
    now = now or timezone.now()
    total = 0
    ids = set(CreditLot.objects.filter(expires_at__lte=now, remaining_cents__gt=0).values_list("wallet_id", flat=True))
    ids |= set(Redemption.objects.filter(status=Redemption.RESERVED, expires_at__lte=now).values_list("wallet_id", flat=True))
    for wid in ids:
        with transaction.atomic():
            total += _expire_in_wallet(_lock(wid), now)
    return total


def summary(wallet, purchase_cents=None, now=None):
    now = now or timezone.now()
    with transaction.atomic():
        _expire_in_wallet(_lock(wallet.id), now)
    wallet.refresh_from_db()
    avail = available(wallet, now)
    data = {
        "available_cents": avail,
        "balance_cents": lots_total(wallet, now),
        "reserved_cents": reserved_total(wallet, now),
        "next_expiry": next_expiry(wallet, now),
    }
    if purchase_cents is not None:
        q = calc_redeem_quote(avail, purchase_cents, wallet.store, used_today(wallet, now))
        data["quote"] = q
    return data


# ---------------------------------------------------------------- operações

def register_sale(store, wallet, gross_cents, discount_cents=0, receipt_number="", operator=None,
                  source=Sale.BALCAO, pos_transaction_id="", now=None, redemption=None):
    """Registra a venda e gera o cashback sobre o valor PAGO (desconto não gera cashback)."""
    now = now or timezone.now()
    if gross_cents <= 0:
        raise CashbackError("INVALID_AMOUNT", "Informe o valor da compra.")
    if discount_cents < 0 or discount_cents > gross_cents:
        raise CashbackError("INVALID_AMOUNT", "Desconto maior que a compra.")
    with transaction.atomic():
        w = _lock(wallet.id)
        _expire_in_wallet(w, now)
        paid = gross_cents - discount_cents
        bps, _ = effective_percent_bps(store, now)
        cb = calc_cashback(paid, bps, store.min_purchase_cents, store.max_cashback_per_purchase_cents)
        sale = Sale.objects.create(store=store, wallet=w, operator=operator, source=source,
                                   gross_cents=gross_cents, discount_cents=discount_cents, paid_cents=paid,
                                   cashback_cents=cb, receipt_number=receipt_number,
                                   pos_transaction_id=pos_transaction_id, created_at=now)
        if redemption is not None:
            _consume_lots(w, redemption.amount_cents, now)
            _entry(w, LedgerEntry.REDEMPTION, -redemption.amount_cents, now, sale=sale,
                   note=f"Código {redemption.code}", by=operator.name if operator else "")
        if cb > 0:
            CreditLot.objects.create(wallet=w, original_cents=cb, remaining_cents=cb,
                                     expires_at=now + timedelta(days=store.validity_days), sale=sale, created_at=now)
            _entry(w, LedgerEntry.CREDIT, cb, now, sale=sale, note=f"Compra {receipt_number}".strip(),
                   by=operator.name if operator else "")
        return sale


def reserve_redemption(store, wallet, purchase_cents, amount_cents=None, operator=None, mode=Store.MANUAL, now=None):
    now = now or timezone.now()
    with transaction.atomic():
        w = _lock(wallet.id)
        _expire_in_wallet(w, now)
        q = calc_redeem_quote(available(w, now), purchase_cents, store, used_today(w, now))
        if q.reason:
            raise CashbackError(q.reason, REASON_TEXT[q.reason])
        amount = q.max_cents if amount_cents is None else amount_cents
        if amount < store.min_redeem_cents or amount > q.max_cents:
            raise CashbackError("INVALID_AMOUNT", "Valor fora do permitido para esta compra.")
        code = f"{secrets.randbelow(1_000_000):06d}"
        return Redemption.objects.create(store=store, wallet=w, operator=operator, code=code, mode=mode,
                                         purchase_cents=purchase_cents, amount_cents=amount,
                                         expires_at=now + timedelta(minutes=store.reservation_ttl_minutes),
                                         created_at=now)


def confirm_redemption(redemption, paid_cents, receipt_number, operator=None, now=None):
    """Operador já lançou o desconto no ERP: grava a venda com cupom e consome o saldo."""
    now = now or timezone.now()
    receipt_number = (receipt_number or "").strip()
    if not receipt_number:
        raise CashbackError("RECEIPT_REQUIRED", "Informe o número do cupom do ERP.")
    with transaction.atomic():
        r = Redemption.objects.select_for_update().get(id=redemption.id)
        if r.status != Redemption.RESERVED:
            raise CashbackError("NOT_RESERVED", "Este resgate não está mais pendente.")
        if r.expires_at <= now:
            r.status = Redemption.EXPIRED
            r.save(update_fields=["status"])
            raise CashbackError("EXPIRED", "O código venceu. Gere um novo.")
        store = r.store
        if store.require_customer_confirmation and not r.customer_confirmed_at:
            raise CashbackError("NEEDS_CUSTOMER", "Aguardando o cliente confirmar no app.")
        gross = paid_cents + r.amount_cents
        sale = register_sale(store, r.wallet, gross, r.amount_cents, receipt_number, operator or r.operator,
                             now=now, redemption=r)
        r.status = Redemption.CONFIRMED
        r.sale = sale
        r.save(update_fields=["status", "sale"])
        return sale


def cancel_redemption(redemption):
    with transaction.atomic():
        r = Redemption.objects.select_for_update().get(id=redemption.id)
        if r.status == Redemption.RESERVED:
            r.status = Redemption.CANCELLED
            r.save(update_fields=["status"])
        return r


def reverse_sale(sale, by="", now=None):
    """Estorno: tira o cashback gerado e devolve o saldo usado."""
    now = now or timezone.now()
    with transaction.atomic():
        s = Sale.objects.select_for_update().get(id=sale.id)
        if s.reversed_at:
            raise CashbackError("ALREADY_REVERSED", "Venda já estornada.")
        w = _lock(s.wallet_id)
        _expire_in_wallet(w, now)
        if s.cashback_cents:
            lot = CreditLot.objects.select_for_update().filter(sale=s).first()
            take = min(lot.remaining_cents, s.cashback_cents) if lot else 0
            if lot:
                lot.remaining_cents -= take
                lot.save(update_fields=["remaining_cents"])
            # se parte já foi usada, tira dos outros lotes até onde der
            rest = s.cashback_cents - take
            if rest:
                rest = min(rest, lots_total(w, now))
                if rest:
                    _consume_lots(w, rest, now)
            if take + rest:
                _entry(w, LedgerEntry.REVERSAL, -(take + rest), now, sale=s, note="Estorno do cashback", by=by)
        if s.discount_cents:
            CreditLot.objects.create(wallet=w, original_cents=s.discount_cents, remaining_cents=s.discount_cents,
                                     expires_at=now + timedelta(days=s.store.validity_days), created_at=now)
            _entry(w, LedgerEntry.REVERSAL, s.discount_cents, now, sale=s, note="Devolução do saldo usado", by=by)
        s.reversed_at = now
        s.save(update_fields=["reversed_at"])
        return s


def adjust(wallet, amount_cents, note, by="", now=None):
    now = now or timezone.now()
    if not amount_cents:
        raise CashbackError("INVALID_AMOUNT", "Informe um valor diferente de zero.")
    if not (note or "").strip():
        raise CashbackError("NOTE_REQUIRED", "Informe o motivo do ajuste.")
    with transaction.atomic():
        w = _lock(wallet.id)
        _expire_in_wallet(w, now)
        if amount_cents > 0:
            CreditLot.objects.create(wallet=w, original_cents=amount_cents, remaining_cents=amount_cents,
                                     expires_at=now + timedelta(days=w.store.validity_days), created_at=now)
        else:
            if -amount_cents > available(w, now):
                raise CashbackError("NO_BALANCE", "O cliente não tem esse saldo disponível.")
            _consume_lots(w, -amount_cents, now)
        return _entry(w, LedgerEntry.ADJUSTMENT, amount_cents, now, note=note.strip(), by=by)


def register_customer(phone, name="", cpf="", consent=False):
    if not consent:
        raise CashbackError("CONSENT_REQUIRED", "O cliente precisa aceitar os termos (LGPD).")
    phone = normalize_phone(phone)
    cpf = only_digits(cpf) or None
    if cpf and not valid_cpf(cpf):
        raise CashbackError("INVALID_CPF", "CPF inválido.")
    c = Customer.objects.filter(phone=phone).first()
    if c:
        return c
    if cpf and Customer.objects.filter(cpf=cpf).exists():
        raise CashbackError("CPF_IN_USE", "Este CPF já está cadastrado com outro celular.")
    return Customer.objects.create(phone=phone, name=(name or "").strip(), cpf=cpf, lgpd_consent_at=timezone.now())


def anonymize_customer(customer):
    customer.name = "Cliente removido"
    customer.cpf = None
    customer.phone = f"+00anon{customer.id}"
    customer.save()


# ---------------------------------------------------------------- operador e OTP

def operator_by_pin(store, pin):
    for op in store.operators.filter(active=True):
        if op.check_pin(pin):
            return op
    return None


def pin_in_use(store, pin, exclude_id=None):
    return any(op.check_pin(pin) for op in store.operators.filter(active=True).exclude(id=exclude_id))


def request_otp(phone):
    """Gera código de 6 dígitos. Em modo 'console' ele é mostrado na tela (sem SMS)."""
    phone = normalize_phone(phone)
    customer, _ = Customer.objects.get_or_create(phone=phone)
    code = f"{secrets.randbelow(1_000_000):06d}"
    OtpCode.objects.filter(customer=customer, used_at__isnull=True).update(used_at=timezone.now())
    OtpCode.objects.create(customer=customer, code_hash=make_password(code),
                           expires_at=timezone.now() + timedelta(minutes=5))
    return customer, code


def verify_otp(phone, code):
    phone = normalize_phone(phone)
    customer = Customer.objects.filter(phone=phone).first()
    otp = OtpCode.objects.filter(customer=customer, used_at__isnull=True,
                                 expires_at__gt=timezone.now()).order_by("-id").first() if customer else None
    if not otp:
        raise CashbackError("OTP_INVALID", "Código vencido. Peça outro.")
    otp.attempts += 1
    if otp.attempts > 5:
        otp.used_at = timezone.now()
        otp.save()
        raise CashbackError("OTP_INVALID", "Muitas tentativas. Peça outro código.")
    if not check_password(only_digits(code), otp.code_hash):
        otp.save()
        raise CashbackError("OTP_INVALID", "Código incorreto.")
    otp.used_at = timezone.now()
    otp.save()
    return customer
