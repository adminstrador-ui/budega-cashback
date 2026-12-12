# Budega Cashback

Sistema de cashback da **Budega Conveniência**, feito em **Python (Django) + HTML**.

- **Painel** (dono/gerente): visão geral, clientes e extrato, conferência diária com o SmartPos, regras e operadores.
- **Balcão** (celular/tablet do caixa): identifica o cliente, gera o código de resgate e registra a compra.
- **App do cliente** (página instalável no celular, PWA): saldo, QR para mostrar no caixa e extrato.
- **API JSON** para maquininhas com API (modo automático, futuro).

O sistema não depende do SmartPos: no modo manual o caixa lança o desconto no SmartPos e confirma no Balcão com o nº do cupom.

## Rodar no seu computador (sem programar)

1. Instale o **Python 3.10 ou mais novo** em <https://www.python.org/downloads/>.
   No Windows, marque a opção **"Add python.exe to PATH"** na primeira tela do instalador.
2. Baixe este projeto (botão verde **Code > Download ZIP** no GitHub) e descompacte.
3. Dê dois cliques em:
   - **Windows:** `iniciar-windows.bat`
   - **Mac:** `iniciar-mac.command` (na primeira vez: botão direito > Abrir)
4. O navegador abre sozinho. Para desligar, feche a janela preta.

Na primeira vez ele leva 1 a 2 minutos para preparar tudo. Os dados ficam no arquivo `dados/cashback.sqlite3`.

Para mudar textos ou visual, edite os arquivos em `templates/` (HTML) e `static/css/budega.css` com o sistema ligado e recarregue a página no navegador (F5; se o CSS não mudar, Ctrl+F5).

| Tela | Endereço | Acesso de teste |
|---|---|---|
| Painel | http://localhost:8000/painel/ | dono@budega.local / budega123 |
| Balcão | http://localhost:8000/balcao/ | PIN 1234 |
| App do cliente | http://localhost:8000/app/ | celular (85) 99999-0001, o código aparece na tela |

Para usar o Balcão ou o app num celular, conecte-o no mesmo Wi-Fi e troque `localhost` pelo IP do computador (a janela preta mostra o endereço).

## Regras padrão (mudam no Painel > Regras)

3% de cashback sobre o valor pago · saldo vale 60 dias · usa até 50% da compra · resgate mínimo R$ 5,00 · código do caixa vale 15 minutos · regra "Sexta em dobro" (6%) criada desligada.

## Para quem programa

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate && python manage.py seed_demo
python manage.py test cashback      # testes das regras e das telas
python manage.py runserver
```

- `cashback/services.py`: todas as regras (cálculo, reserva, confirmação, estorno, vencimento).
- `cashback/models.py`: modelo de dados. `cashback/views/`: painel, balcão, app e api.
- `templates/` e `static/`: HTML e CSS (sem framework de front-end).
- `python manage.py expire`: vence saldos antigos (o sistema também faz isso sozinho nas consultas).
- Produção: defina `DEBUG=0`, `SECRET_KEY`, `DATABASE_URL` (PostgreSQL, precisa de `psycopg`) e `CSRF_TRUSTED_ORIGINS`, e sirva com gunicorn + `collectstatic`.
- SMS do código de login: hoje `OTP_PROVIDER=console` mostra o código na tela (modo de teste).

Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md). A versão anterior em TypeScript está no branch `versao-typescript` (e no histórico do main).
