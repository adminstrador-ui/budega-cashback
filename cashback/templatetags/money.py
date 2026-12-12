from django import template

register = template.Library()


def fmt_brl(cents):
    if cents is None:
        return "—"
    cents = int(cents)
    neg = cents < 0
    reais, cent = divmod(abs(cents), 100)
    s = f"{reais:,}".replace(",", ".")
    return f"{'-' if neg else ''}R$ {s},{cent:02d}"


@register.filter
def brl(cents):
    return fmt_brl(cents)


@register.filter
def signed_brl(cents):
    cents = int(cents or 0)
    return ("+ " if cents > 0 else "− " if cents < 0 else "") + fmt_brl(abs(cents))


@register.filter
def pct(bps):
    v = (bps or 0) / 100
    return (f"{v:.0f}" if v == int(v) else f"{v:.2f}".rstrip("0").replace(".", ",")) + "%"


@register.filter
def cents_input(cents):
    """Para preencher <input> de dinheiro: 1234 -> '12,34'."""
    if cents is None:
        return ""
    return f"{int(cents) // 100},{int(cents) % 100:02d}"
