@echo off
powershell -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c cd /d ""%~dp0"" && npm start' -Verb RunAs"
