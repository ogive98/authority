; Ferme l'application puis les services portables qu'elle laisse tourner
; (PostgreSQL, API Node). Sans cela, l'extraction de app-64.7z échoue avec
; « access denied » sur pgsql\bin et l'installateur sort en erreur partielle.
; Définir customCheckAppRunning désactive l'include automatique du template :
; on le fournit donc nous-mêmes pour garder le contrôle standard _CHECK_APP_RUNNING.
!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  !insertmacro _CHECK_APP_RUNNING

  !ifndef BUILD_UNINSTALLER
    Push $0
    Push $1
    DetailPrint "Arrêt des services AUTHORITY restés actifs..."
    nsExec::ExecToStack /TIMEOUT=20000 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $$_.ExecutablePath -like \"$INSTDIR\*\" -or $$_.ExecutablePath -like \"$APPDATA\authority-desktop\*\" } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"'
    Pop $0
    Pop $1
    Sleep 800
    Pop $1
    Pop $0
  !endif
!macroend

; Verrou local invisible au compte installateur, complémentaire à l'authentification serveur.
!macro customInstall
  Push $0
  Push $1
  Push $2

  CreateDirectory "$APPDATA\authority-desktop"
  ; Ne jamais conserver une activation précédente après un échec.
  Delete "$APPDATA\authority-desktop\console.flag"
  Delete "$APPDATA\authority-desktop\owner.sid"
  Delete "$APPDATA\authority-desktop\owner.user"

  nsExec::ExecToStack /TIMEOUT=5000 '"$SYSDIR\whoami.exe" /user /fo csv /nh'
  Pop $0
  Pop $1
  StrCmp $0 "0" 0 authority_cc_owner_failed
  StrCmp $1 "" authority_cc_owner_failed

  ; Stocker la ligne CSV entière ; le runtime valide strictement son SID.
  ClearErrors
  FileOpen $2 "$APPDATA\authority-desktop\owner.sid" w
  IfErrors authority_cc_owner_failed
  FileWrite $2 "$1"
  IfErrors authority_cc_owner_write_failed
  FileClose $2
  IfErrors authority_cc_owner_failed

  ; Activer uniquement après succès de whoami ET écriture du propriétaire.
  ClearErrors
  FileOpen $2 "$APPDATA\authority-desktop\console.flag" w
  IfErrors authority_cc_owner_failed
  FileClose $2
  IfErrors authority_cc_owner_failed
  Goto authority_cc_owner_done

  authority_cc_owner_write_failed:
    FileClose $2
  authority_cc_owner_failed:
    Delete "$APPDATA\authority-desktop\console.flag"
    Delete "$APPDATA\authority-desktop\owner.sid"
  authority_cc_owner_done:
    Pop $2
    Pop $1
    Pop $0
!macroend

!macro customUnInstall
  Delete "$APPDATA\authority-desktop\console.flag"
  Delete "$APPDATA\authority-desktop\owner.sid"
  Delete "$APPDATA\authority-desktop\owner.user"
!macroend
