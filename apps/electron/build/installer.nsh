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
