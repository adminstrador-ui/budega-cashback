from django.shortcuts import get_object_or_404

from .models import Store


def parse_brl(value):
    """'12,34' -> 1234 ; '1.234,50' -> 123450 ; '12.5' -> 1250 ; '' -> 0."""
    s = str(value or "").strip().replace("R$", "").replace(" ", "")
    if not s:
        return 0
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif s.count(".") == 1 and len(s.split(".")[1]) <= 2:
        pass
    else:
        s = s.replace(".", "")
    try:
        return max(0, round(float(s) * 100))
    except ValueError:
        return 0


def default_store():
    store = Store.objects.order_by("id").first()
    if store is None:
        store = Store.objects.create(name="Minha loja", slug="loja")
    return store


def store_for_user(user):
    su = getattr(user, "store_user", None)
    return su.store if su else default_store()
