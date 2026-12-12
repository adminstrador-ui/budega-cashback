#!/bin/bash
cd "$(dirname "$0")"
echo ""
echo " Iniciando o Budega Cashback... (na primeira vez demora uns 5 a 10 minutos)"
if ! docker info >/dev/null 2>&1; then
  echo " O Docker Desktop não está aberto. Abra o Docker Desktop, espere carregar e rode este arquivo de novo."
  read -p " Aperte Enter para fechar." ; exit 1
fi
docker compose up -d --build || { echo " Algo deu errado. Tire um print desta janela e mande para o Claude."; read -p ""; exit 1; }
echo " Aguardando o sistema ficar pronto..."
until curl -s -o /dev/null http://localhost:3000/login; do sleep 3; done
open http://localhost:3000
echo ""
echo " Pronto! Painel: http://localhost:3000 (dono@budega.local / budega123)"
echo "         Balcão: http://localhost:3000/balcao (PIN 1234)"
echo " Para desligar, rode parar-mac.command"
read -p " Aperte Enter para fechar esta janela."
