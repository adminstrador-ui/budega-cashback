from django.core.management.base import BaseCommand

from cashback.services import expire_all
from cashback.templatetags.money import fmt_brl


class Command(BaseCommand):
    help = "Vence saldos e códigos de resgate passados (o sistema também faz isso sozinho ao consultar)."

    def handle(self, *args, **opts):
        self.stdout.write(f"Saldo vencido agora: {fmt_brl(expire_all())}")
