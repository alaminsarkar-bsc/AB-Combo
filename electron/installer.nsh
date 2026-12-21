!macro customInstall
  Delete "$DESKTOP\HishabDesk.lnk"
  CreateShortCut "$DESKTOP\HishabDesk.lnk" "$INSTDIR\HishabDesk.exe" "" "$INSTDIR\resources\icon.ico" 0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  Delete "$DESKTOP\HishabDesk.lnk"
!macroend
