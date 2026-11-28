@echo off
chcp 65001 >nul
rem 홈페이지 미리보기: 이 파일을 더블클릭하면 이 폴더를 로컬 서버로 열고 브라우저를 띄운다.
rem (index.html을 그냥 더블클릭하면 브라우저가 스크립트를 막아 영상이 돌지 않음)
rem 끝낼 때는 이 검은 창을 닫으면 된다.
cd /d "%~dp0"
set PORT=8123
echo.
echo  홈페이지 미리보기: http://localhost:%PORT%/
echo  끝내려면 이 창을 닫으세요.
echo.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://localhost:%PORT%/"
where py >nul 2>nul && (py -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
where python >nul 2>nul && (python -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
echo  Python이 없어 서버를 켤 수 없습니다. python.org에서 설치한 뒤 다시 실행하세요.
pause
