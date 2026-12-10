' Runs scripts/kullamagi.sh with no console window (Windows task "KullamagiScan" fires every 5 minutes).
CreateObject("WScript.Shell").Run """C:\Program Files\Git\bin\bash.exe"" -lc ""bash /c/Users/Daniel/Projects/paper-alpha/scripts/kullamagi.sh""", 0, True
