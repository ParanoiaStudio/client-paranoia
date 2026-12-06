; Le serveur local (sidecar) peut survivre à une fermeture brutale du launcher et
; garde alors son .exe verrouillé: sans ces taskkill, l'installeur échoue avec
; « Error opening file for writing: paranoia-server.exe ».
!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /IM paranoia-server.exe'
  Sleep 500
!macroend

!macro NSIS_HOOK_POSTINSTALL
  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM paranoia-server.exe'
  Sleep 500
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$DESKTOP\${PRODUCTNAME}.lnk"
!macroend
