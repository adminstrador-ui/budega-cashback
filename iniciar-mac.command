#!/bin/bash
# Budega Cashback: dê dois cliques neste arquivo (na primeira vez: botão direito > Abrir).
cd "$(dirname "$0")"
echo ""
echo " ===== Budega Cashback ====="
if ! command -v python3 >/dev/null 2>&1 || ! python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'; then
  echo " Python 3.10+ não encontrado. Instale em https://www.python.org/downloads/ e rode de novo."
  open https://www.python.org/downloads/
  read -r -p " Enter para sair..."
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  echo " Primeira vez: preparando o sistema, aguarde 1 a 2 minutos..."
  python3 -m venv .venv || { read -r -p " Falha ao criar ambiente. Enter para sair..."; exit 1; }
fi
.venv/bin/python -m pip install -q --disable-pip-version-check -r requirements.txt || { read -r -p " Falha ao instalar (internet?). Enter para sair..."; exit 1; }
.venv/bin/python manage.py migrate --noinput -v 0
.venv/bin/python manage.py seed_demo --se-vazio
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
echo ""
echo " Pronto! Abrindo o navegador..."
echo "  Painel:  http://localhost:8000/painel/   (dono@budega.local / budega123)"
echo "  Balcão:  http://localhost:8000/balcao/   (PIN 1234)"
echo "  App:     http://localhost:8000/app/      (celular 85 99999-0001)"
[ -n "$IP" ] && echo "  No celular do caixa (mesmo Wi-Fi): http://$IP:8000/balcao/"
echo ""
echo " Para DESLIGAR, feche esta janela (ou Ctrl+C)."
(sleep 2; open http://localhost:8000/painel/) &
exec .venv/bin/python manage.py runserver 0.0.0.0:8000 --noreload
