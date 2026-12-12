@echo off
chcp 65001 >nul
title Budega Cashback
echo.
echo  Iniciando o Budega Cashback...
echo  (na primeira vez demora uns 5 a 10 minutos)
echo.
docker info >nul 2>&1
if errorlevel 1 (
  echo  O Docker Desktop nao esta aberto. Abra o Docker Desktop, espere ele carregar e rode este arquivo de novo.
  pause
  exit /b 1
)
cd /d "%~dp0"
docker compose up -d --build
if errorlevel 1 (
  echo  Algo deu errado. Tire um print desta janela e mande para o Claude.
  pause
  exit /b 1
)
echo  Aguardando o sistema ficar pronto...
:esperar
timeout /t 3 >nul
curl -s -o nul http://localhost:3000/login || goto esperar
start http://localhost:3000
echo.
echo  Pronto! O painel abriu no navegador.
echo   Painel:  http://localhost:3000   (dono@budega.local / budega123)
echo   Balcao:  http://localhost:3000/balcao   (PIN 1234)
echo.
echo  Para desligar, rode parar-windows.bat
pause
