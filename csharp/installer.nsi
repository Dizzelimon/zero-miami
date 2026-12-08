Unicode True
!include "MUI2.nsh"
Name "ZERO MIAMI"
OutFile "..\dist\ZeroMiami-Setup.exe"
InstallDir "$LOCALAPPDATA\Zero Miami"
RequestExecutionLevel user
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
Section
  SetOutPath "$INSTDIR"
  File "..\dist\csharp-win\ZeroMiami.exe"
  File "ZeroMiami-LAN.cmd"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\ZERO MIAMI"
  CreateShortcut "$SMPROGRAMS\ZERO MIAMI\ZERO MIAMI.lnk" "$INSTDIR\ZeroMiami.exe"
  CreateShortcut "$SMPROGRAMS\ZERO MIAMI\ZERO MIAMI LAN.lnk" "$INSTDIR\ZeroMiami.exe" "--lan"
  CreateShortcut "$SMPROGRAMS\ZERO MIAMI\Удаление.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd
Section "Uninstall"
  Delete "$INSTDIR\ZeroMiami.exe"
  Delete "$INSTDIR\ZeroMiami-LAN.cmd"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\ZERO MIAMI\ZERO MIAMI.lnk"
  Delete "$SMPROGRAMS\ZERO MIAMI\ZERO MIAMI LAN.lnk"
  Delete "$SMPROGRAMS\ZERO MIAMI\Удаление.lnk"
  RMDir "$SMPROGRAMS\ZERO MIAMI"
  RMDir "$INSTDIR"
SectionEnd
