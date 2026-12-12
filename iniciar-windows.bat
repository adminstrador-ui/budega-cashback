@echo off
chcp 65001 >nul
title Budega Cashback
cd /d "%~dp0"
echo.
echo  ===== Budega Cashback =====
echo.
set PY=
where py >nul 2>nul && set PY=py -3
if not defined PY (where python >nul 2>nul && set PY=python)
if not defined PY (
  echo  Python nao encontrado.
  echo  Instale em https://www.python.org/downloads/ e marque "Add python.exe to PATH".
  start https://www.python.org/downloads/
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  echo  Primeira vez: preparando o sistema, aguarde 1 a 2 minutos...
  %PY% -m venv .venv || (echo Falha ao criar ambiente. & pause & exit /b 1)
)
".venv\Scripts\python.exe" -m pip install -q --disable-pip-version-check -r requirements.txt || (echo Falha ao instalar. Verifique a internet. & pause & exit /b 1)
".venv\Scripts\python.exe" manage.py migrate --noinput -v 0
".venv\Scripts\python.exe" manage.py seed_demo --se-vazio
echo.
echo  Pronto! Abrindo o navegador...
echo   Painel:  http://localhost:8000/painel/   (dono@budega.local / budega123)
echo   Balcao:  http://localhost:8000/balcao/   (PIN 1234)
echo   App:     http://localhost:8000/app/      (celular 85 99999-0001)
echo.
echo  Para usar no celular do caixa (mesmo Wi-Fi), troque "localhost" pelo IP deste computador:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo     http:%%a:8000/balcao/
echo.
echo  Para DESLIGAR, feche esta janela.
echo.
start "" http://localhost:8000/painel/
".venv\Scripts\python.exe" manage.py runserver 0.0.0.0:8000 --noreload
pause
