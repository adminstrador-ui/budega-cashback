"""Cria a loja Budega com dados de demonstração (mesmos parâmetros da versão anterior)."""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from cashback import services as S
from cashback.models import CashbackRule, CreditLot, Customer, LedgerEntry, Operator, Store, StoreUser

NAMES = ["Ana Souza", "Carlos Lima", "Joana Alves", "Pedro Rocha", "Marina Costa", "Lucas Melo", "Fernanda Dias",
         "Rafael Nunes", "Bianca Freitas", "Diego Pires", "Larissa Gomes", "Tiago Moura"]


class Command(BaseCommand):
    help = "Cria loja, dono, operador e 30 dias de vendas de demonstração."

    def add_arguments(self, parser):
        parser.add_argument("--se-vazio", action="store_true", help="Só roda se ainda não houver loja.")
        parser.add_argument("--sem-historico", action="store_true", help="Não cria vendas de demonstração.")

    @transaction.atomic
    def handle(self, *args, **opts):
        if opts["se_vazio"] and Store.objects.exists():
            self.stdout.write("Banco já tem dados; nada a fazer.")
            return
        store, _ = Store.objects.get_or_create(slug="budega", defaults={"name": "Budega Conveniência"})
        User = get_user_model()
        user = User.objects.filter(username="dono@budega.local").first()
        if not user:
            user = User.objects.create_superuser("dono@budega.local", "dono@budega.local", "budega123",
                                                 first_name="Dono")
        StoreUser.objects.get_or_create(user=user, defaults={"store": store})
        if not store.operators.exists():
            op = Operator(store=store, name="Caixa 1")
            op.set_pin("1234")
            op.save()
        op = store.operators.first()
        CashbackRule.objects.get_or_create(store=store, name="Sexta em dobro",
                                           defaults={"percent_bps": 600, "weekdays": "5", "active": False})
        if opts["sem_historico"] or store.sales.exists():
            self._done()
            return

        customers = []
        for i, n in enumerate(NAMES):
            c, _ = Customer.objects.get_or_create(phone=f"+55859999900{i + 1:02d}", defaults={
                "name": n, "cpf": "52998224725" if i == 0 else None, "lgpd_consent_at": timezone.now()})
            customers.append(c)
        wallets = [S.get_or_create_wallet(store, c) for c in customers]

        now = timezone.now()
        r = 42

        def rnd():
            nonlocal r
            r = r * 16807 % 2147483647
            return r / 2147483647

        for idx, v in ((0, 4820), (1, 1250), (2, 310)):
            t = now - timedelta(days=31)
            w = wallets[idx]
            CreditLot.objects.create(wallet=w, original_cents=v, remaining_cents=v, expires_at=t + timedelta(days=75),
                                     created_at=t)
            w.balance_cents += v
            w.save()
            LedgerEntry.objects.create(wallet=w, type=LedgerEntry.ADJUSTMENT, amount_cents=v,
                                       balance_after=w.balance_cents, note="Saldo de boas-vindas", created_at=t)
        rec = 1000
        for d in range(30, 0, -1):
            for _ in range(4 + int(rnd() * 7)):
                w = wallets[int(rnd() * 12)]
                at = now - timedelta(days=d) + timedelta(hours=9 + rnd() * 12)
                gross = 800 + int(rnd() * 11200)
                avail = S.available(w, at)
                disc = 0
                if avail >= 800 and rnd() < .2:
                    disc = min(int(avail * .6), gross // 2)
                rec += 1
                if disc >= store.min_redeem_cents:
                    red = S.reserve_redemption(store, w, gross, disc, operator=op, now=at)
                    S.confirm_redemption(red, gross - disc, f"NFC-{rec}", operator=op, now=at + timedelta(minutes=1))
                else:
                    S.register_sale(store, w, gross, receipt_number=f"NFC-{rec}", operator=op, now=at)
        self._done()

    def _done(self):
        self.stdout.write(self.style.SUCCESS(
            "Pronto. Painel: dono@budega.local / budega123 · Balcão: PIN 1234 · App: celular (85) 99999-0001"))
