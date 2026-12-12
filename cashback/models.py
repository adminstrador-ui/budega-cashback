"""
Modelo de dados do cashback.

O saldo nunca é um número solto: é a soma dos lotes de crédito válidos (CreditLot),
e todo movimento fica no livro-razão (LedgerEntry). Valores em centavos (inteiros)
e percentuais em pontos-base (300 = 3%).
"""
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models


class Store(models.Model):
    MANUAL, AUTOMATIC = "MANUAL", "AUTOMATIC"

    name = models.CharField("nome", max_length=120)
    slug = models.SlugField(unique=True)
    # --- configuração de cashback (editável no painel) ---
    cashback_percent_bps = models.PositiveIntegerField("cashback (pontos-base)", default=300)
    validity_days = models.PositiveIntegerField("validade do saldo (dias)", default=60)
    min_purchase_cents = models.PositiveIntegerField("compra mínima", default=0)
    max_cashback_per_purchase_cents = models.PositiveIntegerField("teto por compra", null=True, blank=True)
    max_redeem_percent_bps = models.PositiveIntegerField("uso máximo da compra (pontos-base)", default=5000)
    min_redeem_cents = models.PositiveIntegerField("resgate mínimo", default=500)
    max_redeem_per_day_cents = models.PositiveIntegerField("limite de uso por dia", null=True, blank=True)
    reservation_ttl_minutes = models.PositiveIntegerField("validade do código (min)", default=15)
    mode_manual = models.BooleanField("modo manual (Balcão + ERP)", default=True)
    mode_automatic = models.BooleanField("modo automático (maquininha)", default=False)
    require_customer_confirmation = models.BooleanField("cliente confirma no app", default=False)

    class Meta:
        verbose_name = "loja"

    def __str__(self):
        return self.name


class StoreUser(models.Model):
    """Liga um usuário do painel (dono/gerente) a uma loja."""

    OWNER, MANAGER = "OWNER", "MANAGER"
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="store_user")
    store = models.ForeignKey(Store, on_delete=models.CASCADE)
    role = models.CharField(max_length=10, choices=[(OWNER, "Dono"), (MANAGER, "Gerente")], default=OWNER)


class CashbackRule(models.Model):
    """Regra especial que substitui o percentual padrão (ex.: sexta em dobro)."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="rules")
    name = models.CharField("nome", max_length=80)
    percent_bps = models.PositiveIntegerField()
    weekdays = models.CharField("dias (0=dom … 6=sáb, separados por vírgula)", max_length=20, blank=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    priority = models.IntegerField(default=10)
    active = models.BooleanField(default=True)

    def weekday_list(self):
        return [int(x) for x in self.weekdays.split(",") if x.strip() != ""]


class Operator(models.Model):
    """Operador do caixa: entra na tela Balcão com PIN."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="operators")
    name = models.CharField("nome", max_length=80)
    pin_hash = models.CharField(max_length=128)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def set_pin(self, pin):
        self.pin_hash = make_password(pin)

    def check_pin(self, pin):
        return check_password(pin, self.pin_hash)

    def __str__(self):
        return self.name


class Customer(models.Model):
    phone = models.CharField("celular", max_length=20, unique=True)  # +55DDDNUMERO
    cpf = models.CharField(max_length=11, unique=True, null=True, blank=True)
    name = models.CharField("nome", max_length=120, blank=True)
    lgpd_consent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "cliente"

    def __str__(self):
        return self.name or self.phone

    @property
    def phone_display(self):
        d = self.phone.replace("+55", "")
        return f"({d[:2]}) {d[2:-4]}-{d[-4:]}" if len(d) >= 10 else self.phone


class Wallet(models.Model):
    """Carteira do cliente numa loja. Travada (select_for_update) em toda operação de saldo."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="wallets")
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="wallets")
    balance_cents = models.IntegerField(default=0)  # cache; a verdade está nos lotes
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("store", "customer")]


class Sale(models.Model):
    BALCAO, POS, ADMIN = "BALCAO", "POS", "ADMIN"
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="sales")
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name="sales")
    operator = models.ForeignKey(Operator, null=True, blank=True, on_delete=models.SET_NULL)
    source = models.CharField(max_length=10, choices=[(BALCAO, "Balcão"), (POS, "Maquininha"), (ADMIN, "Painel")])
    gross_cents = models.IntegerField()
    discount_cents = models.IntegerField(default=0)
    paid_cents = models.IntegerField()
    cashback_cents = models.IntegerField()
    receipt_number = models.CharField("nº do cupom", max_length=60, blank=True)
    pos_transaction_id = models.CharField(max_length=80, blank=True)
    reversed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField()

    class Meta:
        indexes = [models.Index(fields=["store", "created_at"])]


class CreditLot(models.Model):
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name="lots")
    original_cents = models.IntegerField()
    remaining_cents = models.IntegerField()
    expires_at = models.DateTimeField()
    sale = models.ForeignKey(Sale, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField()

    class Meta:
        indexes = [models.Index(fields=["wallet", "expires_at"])]


class LedgerEntry(models.Model):
    CREDIT, REDEMPTION, EXPIRATION, ADJUSTMENT, REVERSAL = "CREDIT", "REDEMPTION", "EXPIRATION", "ADJUSTMENT", "REVERSAL"
    TYPES = [(CREDIT, "Cashback da compra"), (REDEMPTION, "Desconto usado"), (EXPIRATION, "Saldo vencido"),
             (ADJUSTMENT, "Ajuste da loja"), (REVERSAL, "Estorno")]
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name="entries")
    type = models.CharField(max_length=12, choices=TYPES)
    amount_cents = models.IntegerField()  # positivo entra, negativo sai
    balance_after = models.IntegerField()
    sale = models.ForeignKey(Sale, null=True, blank=True, on_delete=models.SET_NULL)
    note = models.CharField(max_length=200, blank=True)
    created_by = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField()

    class Meta:
        ordering = ["-created_at", "-id"]


class Redemption(models.Model):
    """Resgate em duas etapas: reserva com código de 6 dígitos → confirmação com cupom."""

    RESERVED, CONFIRMED, CANCELLED, EXPIRED = "RESERVED", "CONFIRMED", "CANCELLED", "EXPIRED"
    store = models.ForeignKey(Store, on_delete=models.CASCADE)
    wallet = models.ForeignKey(Wallet, on_delete=models.CASCADE, related_name="redemptions")
    operator = models.ForeignKey(Operator, null=True, blank=True, on_delete=models.SET_NULL)
    code = models.CharField(max_length=6)
    mode = models.CharField(max_length=10, default=Store.MANUAL)
    status = models.CharField(max_length=10, default=RESERVED)
    purchase_cents = models.IntegerField()
    amount_cents = models.IntegerField()
    expires_at = models.DateTimeField()
    customer_confirmed_at = models.DateTimeField(null=True, blank=True)
    sale = models.OneToOneField(Sale, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField()

    class Meta:
        indexes = [models.Index(fields=["status", "expires_at"])]


class OtpCode(models.Model):
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE)
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveIntegerField(default=0)


class PosDevice(models.Model):
    """Maquininha com API (modo automático, futuro)."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE)
    provider = models.CharField(max_length=30)  # cielo-lio | stone | pagbank
    serial = models.CharField(max_length=60)
    api_key_hash = models.CharField(max_length=128)
    active = models.BooleanField(default=True)

    class Meta:
        unique_together = [("provider", "serial")]
