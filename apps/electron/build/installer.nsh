!macro customInstall
  ; Accès 1 clic au Control Center : même exécutable, argument dédié.
  CreateShortCut "$SMPROGRAMS\AUTHORITY Control Center.lnk" "$INSTDIR\AUTHORITY.exe" "--control-center" "$INSTDIR\AUTHORITY.exe" 0
  CreateShortCut "$DESKTOP\AUTHORITY Control Center.lnk" "$INSTDIR\AUTHORITY.exe" "--control-center" "$INSTDIR\AUTHORITY.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\AUTHORITY Control Center.lnk"
  Delete "$DESKTOP\AUTHORITY Control Center.lnk"
!macroend
