from django.contrib import admin

from . import models as m

admin.site.site_header = "Budega Cashback · administração técnica"


@admin.register(m.Store)
class StoreAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "cashback_percent_bps", "validity_days", "mode_manual", "mode_automatic")


@admin.register(m.Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "cpf", "created_at")
    search_fields = ("name", "phone", "cpf")


@admin.register(m.Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ("created_at", "receipt_number", "wallet", "gross_cents", "discount_cents", "paid_cents", "cashback_cents", "reversed_at")
    list_filter = ("source",)


@admin.register(m.Redemption)
class RedemptionAdmin(admin.ModelAdmin):
    list_display = ("created_at", "code", "status", "amount_cents", "wallet")
    list_filter = ("status",)


@admin.register(m.LedgerEntry)
class LedgerAdmin(admin.ModelAdmin):
    list_display = ("created_at", "wallet", "type", "amount_cents", "balance_after", "note")
    list_filter = ("type",)


for model in (m.StoreUser, m.CashbackRule, m.Operator, m.Wallet, m.CreditLot, m.PosDevice):
    admin.site.register(model)
