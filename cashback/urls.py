from django.contrib.auth import views as auth_views
from django.urls import include, path

from .views import api, app, balcao, painel

painel_urls = ([
    path("", painel.dashboard, name="dashboard"),
    path("entrar/", auth_views.LoginView.as_view(template_name="painel/login.html"), name="login"),
    path("sair/", auth_views.LogoutView.as_view(next_page="painel:login"), name="logout"),
    path("clientes/", painel.clientes, name="clientes"),
    path("clientes/<int:customer_id>/", painel.cliente, name="cliente"),
    path("clientes/<int:customer_id>/exportar/", painel.cliente_exportar, name="cliente_exportar"),
    path("clientes/<int:customer_id>/anonimizar/", painel.cliente_anonimizar, name="cliente_anonimizar"),
    path("conferencia/", painel.conferencia, name="conferencia"),
    path("vendas/<int:sale_id>/estornar/", painel.estornar, name="estornar"),
    path("configuracoes/", painel.configuracoes, name="configuracoes"),
    path("operadores/", painel.operadores, name="operadores"),
], "painel")

balcao_urls = ([
    path("", balcao.inicio, name="inicio"),
    path("pin/", balcao.pin, name="pin"),
    path("sair/", balcao.sair, name="sair"),
    path("cadastro/", balcao.cadastro, name="cadastro"),
    path("cliente/<int:customer_id>/", balcao.cliente, name="cliente"),
    path("cliente/<int:customer_id>/reservar/", balcao.reservar, name="reservar"),
    path("cliente/<int:customer_id>/acumular/", balcao.acumular, name="acumular"),
    path("resgate/<int:redemption_id>/", balcao.resgate, name="resgate"),
    path("resgate/<int:redemption_id>/cancelar/", balcao.cancelar, name="cancelar"),
    path("pronto/<int:sale_id>/", balcao.pronto, name="pronto"),
], "balcao")

app_urls = ([
    path("", app.inicio, name="inicio"),
    path("entrar/", app.entrar, name="entrar"),
    path("sair/", app.sair, name="sair"),
    path("extrato/", app.extrato, name="extrato"),
    path("resgate/<int:redemption_id>/confirmar/", app.confirmar, name="confirmar"),
    path("manifest.webmanifest", app.manifest, name="manifest"),
    path("sw.js", app.service_worker, name="sw"),
], "app")

api_urls = ([
    path("health", api.health, name="health"),
    path("pos/lookup", api.lookup, name="lookup"),
    path("pos/reserve", api.reserve, name="reserve"),
    path("pos/confirm", api.confirm, name="confirm"),
    path("pos/cancel", api.cancel, name="cancel"),
    path("pos/sale", api.sale, name="sale"),
], "api")

urlpatterns = [
    path("painel/", include(painel_urls)),
    path("balcao/", include(balcao_urls)),
    path("app/", include(app_urls)),
    path("api/v1/", include(api_urls)),
]
