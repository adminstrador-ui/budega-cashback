"""Token curto do QR do app do cliente (vale 5 minutos), assinado com a SECRET_KEY."""
from django.core import signing

SALT = "budega-qr"
MAX_AGE = 300


def make_qr_token(customer_id):
    return signing.dumps(customer_id, salt=SALT, compress=True)


def read_qr_token(token):
    try:
        return signing.loads(token, salt=SALT, max_age=MAX_AGE)
    except signing.BadSignature:
        return None
