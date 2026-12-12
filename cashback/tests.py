from datetime import datetime, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from . import services as S
from .models import CashbackRule, LedgerEntry, Operator, Redemption, Store, StoreUser
from .templatetags.money import fmt_brl
from .utils import parse_brl


class RegrasPuras(TestCase):
    def test_cashback(self):
        self.assertEqual(S.calc_cashback(3200, 300), 96)
        self.assertEqual(S.calc_cashback(999, 300), 29)  # arredonda para baixo
        self.assertEqual(S.calc_cashback(1000, 300, min_purchase_cents=2000), 0)
        self.assertEqual(S.calc_cashback(100000, 300, cap_cents=1000), 1000)

    def test_quote(self):
        st = Store(max_redeem_percent_bps=5000, min_redeem_cents=500)
        self.assertEqual(S.calc_redeem_quote(4820, 3200, st).max_cents, 1600)
        self.assertEqual(S.calc_redeem_quote(0, 3200, st).reason, "NO_BALANCE")
        self.assertEqual(S.calc_redeem_quote(310, 3200, st).reason, "BELOW_MINIMUM")
        st.max_redeem_per_day_cents = 1000
        self.assertEqual(S.calc_redeem_quote(4820, 3200, st, used_today_cents=800).reason, "DAILY_LIMIT")

    def test_regra_especial(self):
        st = Store.objects.create(name="L", slug="l")
        CashbackRule.objects.create(store=st, name="Sexta", percent_bps=600, weekdays="5")
        sexta = timezone.make_aware(datetime(2026, 12, 11, 10, 0))
        quinta = sexta - timedelta(days=1)
        self.assertEqual(S.effective_percent_bps(st, sexta), (600, "Sexta"))
        self.assertEqual(S.effective_percent_bps(st, quinta), (300, None))

    def test_utilidades(self):
        self.assertTrue(S.valid_cpf("52998224725"))
        self.assertFalse(S.valid_cpf("12345678900"))
        self.assertEqual(S.normalize_phone("(85) 99999-0001"), "+5585999990001")
        self.assertEqual(parse_brl("1.234,50"), 123450)
        self.assertEqual(parse_brl("12.5"), 1250)
        self.assertEqual(fmt_brl(123450), "R$ 1.234,50")


class FluxoCompleto(TestCase):
    def setUp(self):
        self.store = Store.objects.create(name="Budega", slug="budega")
        self.op = Operator(store=self.store, name="Caixa 1")
        self.op.set_pin("1234")
        self.op.save()
        self.c = S.register_customer("85999990001", "Ana", "52998224725", consent=True)
        self.w = S.get_or_create_wallet(self.store, self.c)
        S.adjust(self.w, 4820, "boas-vindas")

    def test_resgate_igual_versao_anterior(self):
        # mesmo cenário do smoke test da versão TypeScript
        r = S.reserve_redemption(self.store, self.w, 3200, operator=self.op)
        self.assertEqual(r.amount_cents, 1600)
        self.assertEqual(len(r.code), 6)
        self.assertEqual(S.available(self.w), 4820 - 1600)
        sale = S.confirm_redemption(r, 1600, "NFC-1", operator=self.op)
        self.assertEqual(sale.cashback_cents, 48)  # 3% de R$16 pagos
        self.assertEqual(S.available(self.w), 3268)
        self.w.refresh_from_db()
        self.assertEqual(self.w.balance_cents, 3268)
        sale2 = S.register_sale(self.store, self.w, 5000, receipt_number="NFC-2")
        self.assertEqual(sale2.cashback_cents, 150)

    def test_cupom_obrigatorio_e_codigo_vencido(self):
        r = S.reserve_redemption(self.store, self.w, 3200)
        with self.assertRaises(S.CashbackError):
            S.confirm_redemption(r, 1600, "")
        later = timezone.now() + timedelta(minutes=16)
        with self.assertRaises(S.CashbackError) as e:
            S.confirm_redemption(r, 1600, "NFC-9", now=later)
        self.assertEqual(e.exception.code, "EXPIRED")
        self.assertEqual(S.available(self.w, later), 4820)

    def test_cancelar_libera_saldo(self):
        r = S.reserve_redemption(self.store, self.w, 3200)
        S.cancel_redemption(r)
        self.assertEqual(S.available(self.w), 4820)

    def test_estorno(self):
        r = S.reserve_redemption(self.store, self.w, 3200)
        sale = S.confirm_redemption(r, 1600, "NFC-1")
        S.reverse_sale(sale)
        self.assertEqual(S.available(self.w), 4820)
        with self.assertRaises(S.CashbackError):
            S.reverse_sale(sale)

    def test_vencimento_fifo(self):
        from .models import CreditLot
        # lote antigo que vence antes deve ser consumido primeiro
        cedo = CreditLot.objects.create(wallet=self.w, original_cents=600, remaining_cents=600,
                                        expires_at=timezone.now() + timedelta(days=5), created_at=timezone.now())
        r = S.reserve_redemption(self.store, self.w, 2000, 1000)
        S.confirm_redemption(r, 1000, "NFC-1")
        cedo.refresh_from_db()
        self.assertEqual(cedo.remaining_cents, 0)
        later = timezone.now() + timedelta(days=61)
        self.assertEqual(S.expire_all(now=later), 4820 - 400 + 30)
        self.assertTrue(LedgerEntry.objects.filter(wallet=self.w, type=LedgerEntry.EXPIRATION).exists())

    def test_otp(self):
        _, code = S.request_otp("85999990001")
        with self.assertRaises(S.CashbackError):
            S.verify_otp("85999990001", "000000" if code != "000000" else "111111")
        self.assertEqual(S.verify_otp("85999990001", code), self.c)

    def test_qr(self):
        from .tokens import make_qr_token
        self.assertEqual(S.find_customer("BDG:" + make_qr_token(self.c.id)), self.c)
        self.assertEqual(S.find_customer("529.982.247-25"), self.c)


class Telas(TestCase):
    def setUp(self):
        from django.core.management import call_command
        call_command("seed_demo", "--sem-historico", verbosity=0)
        self.store = Store.objects.get()
        self.c = S.register_customer("85999990001", "Ana", "", consent=True)
        S.adjust(S.get_or_create_wallet(self.store, self.c), 4820, "boas-vindas")

    def test_balcao_fluxo(self):
        cl = self.client
        self.assertRedirects(cl.get("/balcao/"), "/balcao/pin/")
        cl.post("/balcao/pin/", {"pin": "1234"})
        resp = cl.get("/balcao/", {"q": "(85) 99999-0001", "compra": "32,00"})
        self.assertRedirects(resp, f"/balcao/cliente/{self.c.id}/?compra=32,00")
        self.assertContains(cl.get(resp.url), "R$ 16,00")
        resp = cl.post(f"/balcao/cliente/{self.c.id}/reservar/", {"compra": "32,00", "valor": "16,00"})
        r = Redemption.objects.get()
        self.assertContains(cl.get(resp.url), r.code)
        resp = cl.post(f"/balcao/resgate/{r.id}/", {"pago": "16,00", "cupom": "NFC-1"})
        self.assertContains(cl.get(resp.url), "R$ 32,68")
        self.assertContains(cl.get("/balcao/", {"q": "85988887777"}, follow=True), "Cadastro rápido")

    def test_painel(self):
        cl = self.client
        self.assertEqual(cl.get("/painel/").status_code, 302)
        cl.login(username="dono@budega.local", password="budega123")
        for url in ["/painel/", "/painel/clientes/", f"/painel/clientes/{self.c.id}/", "/painel/conferencia/",
                    "/painel/configuracoes/", "/painel/operadores/", "/painel/conferencia/?formato=csv",
                    f"/painel/clientes/{self.c.id}/exportar/"]:
            self.assertEqual(cl.get(url).status_code, 200, url)
        cl.post("/painel/configuracoes/", {"acao": "loja", "name": "Budega", "cashback_percent": "5",
                                           "max_redeem_percent": "50", "validity_days": "90",
                                           "reservation_ttl_minutes": "15", "min_redeem_cents": "5,00",
                                           "mode_manual": "on"})
        self.store.refresh_from_db()
        self.assertEqual((self.store.cashback_percent_bps, self.store.validity_days), (500, 90))

    def test_app(self):
        cl = self.client
        self.assertRedirects(cl.get("/app/"), "/app/entrar/")
        resp = cl.post("/app/entrar/", {"fone": "85999990001"})
        code = resp.context["codigo_teste"]
        resp = cl.post("/app/entrar/", {"fone": "85999990001", "codigo": code})
        self.assertRedirects(resp, "/app/")
        page = cl.get("/app/")
        self.assertContains(page, "R$ 48,20")
        self.assertContains(page, "<svg")
        self.assertEqual(cl.get("/app/manifest.webmanifest").status_code, 200)
        self.assertEqual(cl.get("/app/sw.js").status_code, 200)
