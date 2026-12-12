"""App do cliente (PWA em HTML): login por celular + código, saldo, QR e extrato."""
import io
from functools import wraps

import qrcode
import qrcode.image.svg
from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from .. import services as S
from ..models import Customer, Redemption
from ..tokens import make_qr_token
from ..utils import default_store


def customer_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        c = Customer.objects.filter(id=request.session.get("customer_id")).first()
        if not c:
            return redirect("app:entrar")
        request.store, request.customer = default_store(), c
        return view(request, *args, **kwargs)
    return wrapper


def entrar(request):
    ctx = {"fone": request.POST.get("fone", ""), "etapa": "fone", "error": None, "codigo_teste": None}
    if request.method == "POST":
        try:
            if request.POST.get("codigo"):
                c = S.verify_otp(ctx["fone"], request.POST["codigo"])
                if not c.lgpd_consent_at:
                    if request.POST.get("lgpd") != "on":
                        raise S.CashbackError("CONSENT_REQUIRED", "Aceite os termos para continuar.")
                    c.lgpd_consent_at = timezone.now()
                    c.save(update_fields=["lgpd_consent_at"])
                request.session["customer_id"] = c.id
                request.session.set_expiry(60 * 60 * 24 * 90)
                return redirect("app:inicio")
            c, code = S.request_otp(ctx["fone"])
            ctx["etapa"] = "codigo"
            ctx["novo"] = not c.lgpd_consent_at
            if settings.OTP_PROVIDER == "console":
                ctx["codigo_teste"] = code
                print(f"[OTP] {c.phone}: {code}")
        except S.CashbackError as e:
            ctx["error"] = e.message
            if request.POST.get("codigo"):
                ctx["etapa"] = "codigo"
    return render(request, "app/entrar.html", ctx)


def sair(request):
    request.session.pop("customer_id", None)
    return redirect("app:entrar")


def qr_svg(data):
    img = qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
    buf = io.BytesIO()
    img.save(buf)
    return buf.getvalue().decode().split("?>", 1)[-1]


@customer_required
def inicio(request):
    w = S.get_or_create_wallet(request.store, request.customer)
    data = S.summary(w)
    pend = Redemption.objects.filter(wallet=w, status=Redemption.RESERVED, expires_at__gt=timezone.now()).first()
    return render(request, "app/inicio.html", {
        "c": request.customer, "s": data, "store": request.store, "pend": pend,
        "qr": qr_svg("BDG:" + make_qr_token(request.customer.id)),
        "pct": S.effective_percent_bps(request.store)[0],
        "ultimos": w.entries.all()[:3],
    })


@customer_required
def extrato(request):
    w = S.get_or_create_wallet(request.store, request.customer)
    S.summary(w)
    return render(request, "app/extrato.html", {"c": request.customer, "entries": w.entries.all()[:100]})


@customer_required
@require_POST
def confirmar(request, redemption_id):
    r = get_object_or_404(Redemption, id=redemption_id, wallet__customer=request.customer)
    if r.status == Redemption.RESERVED and not r.customer_confirmed_at:
        r.customer_confirmed_at = timezone.now()
        r.save(update_fields=["customer_confirmed_at"])
    return redirect("app:inicio")


def manifest(request):
    return render(request, "app/manifest.webmanifest", content_type="application/manifest+json")


def service_worker(request):
    resp = render(request, "app/sw.js", content_type="application/javascript")
    resp["Service-Worker-Allowed"] = "/app/"
    return resp
