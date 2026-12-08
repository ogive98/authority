; Accès Control Center volontairement invisible : aucun raccourci, aucun lien.
; L'installateur active silencieusement Ctrl+Alt+Shift+C pour le compte
; Windows qui installe, et seulement pour lui.
!macro customInstall
  CreateDirectory "$APPDATA\authority-desktop"
  FileOpen $0 "$APPDATA\authority-desktop\console.flag" w
  FileClose $0
  FileOpen $0 "$APPDATA\authority-desktop\owner.user" w
  FileWrite $0 "$USERNAME"
  FileClose $0
!macroend

!macro customUnInstall
  Delete "$APPDATA\authority-desktop\console.flag"
  Delete "$APPDATA\authority-desktop\owner.user"
!macroend
