; ZERO MIAMI — Windows Installer Script (NSIS 3.x Modern UI 2, Unicode)
Unicode true

!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "3.0.0"
!endif
!ifndef DIST_DIR
  !define DIST_DIR "..\dist\ZeroChannel-win32-x64"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\dist\ZeroMiami-Setup.exe"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\assets\icon.ico"
!endif
!ifndef SIDEBAR_BMP
  !define SIDEBAR_BMP "..\assets\installer-sidebar.bmp"
!endif
!ifndef HEADER_BMP
  !define HEADER_BMP "..\assets\installer-header.bmp"
!endif

!define APP_NAME "ZERO MIAMI"
!define APP_EXE "ZeroChannel.exe"
!define APP_PUBLISHER "ZERO MIAMI"
!define UNINST_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZeroMiami"
!define APP_REG_KEY "Software\ZeroMiami"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\ZeroMiami"
InstallDirRegKey HKCU "${APP_REG_KEY}" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUnInstDetails show
BrandingText "${APP_NAME} v${APP_VERSION}"

; Strong LZMA solid compression for smallest single-file shareable installer
SetCompressor /SOLID lzma
SetCompressorDictSize 32

; Modern UI 2 visual branding
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${HEADER_BMP}"
!define MUI_HEADERIMAGE_UNBITMAP "${HEADER_BMP}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDEBAR_BMP}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${SIDEBAR_BMP}"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC

!define MUI_WELCOMEPAGE_TITLE "Установка ${APP_NAME}"
!define MUI_WELCOMEPAGE_TEXT "Добро пожаловать в мастер установки ${APP_NAME} (CS2 × Hotline Miami).$\r$\n$\r$\nТактический 2D top-down шутер: 9 карт CS2 с 2.5D-объёмом, 36 видов оружия и лодаут, режимы 5v5 / 2v2 / Hotline Miami, встроенный редактор карт и мультиплеер по сети (LAN).$\r$\n$\r$\nПрава администратора не требуются. Нажмите «Далее», чтобы продолжить."

!define MUI_FINISHPAGE_TITLE "Игра ${APP_NAME} установлена!"
!define MUI_FINISHPAGE_TEXT "${APP_NAME} успешно установлена и готова к запуску.$\r$\n$\r$\nДля сетевой игры с друзьями откройте вкладку «СЕТЬ» в главном меню."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить ${APP_NAME}"

; Installer pages
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; Uninstaller pages
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; Russian UI
!insertmacro MUI_LANGUAGE "Russian"

; File Properties version info on Setup.exe
VIProductVersion "${APP_VERSION}.0"
VIFileVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "FileDescription" "Установщик ${APP_NAME} (CS2 x Hotline Miami)"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=${LANG_RUSSIAN} "LegalCopyright" "${APP_PUBLISHER}"

Section "${APP_NAME} (файлы игры)" SecCore
  SectionIn RO

  ; Silently close running game before updating files
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM ${APP_EXE}'
  Sleep 250

  SetOutPath "$INSTDIR"
  File /r "${DIST_DIR}\*.*"

  ; Create uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Remember install path
  WriteRegStr HKCU "${APP_REG_KEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${APP_REG_KEY}" "Version" "${APP_VERSION}"

  ; Register in Windows Settings -> Installed Apps / Control Panel
  WriteRegStr HKCU "${UNINST_REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE},0"
  WriteRegStr HKCU "${UNINST_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST_REG_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_REG_KEY}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_REG_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Ярлык на Рабочем столе" SecDesktop
  SetOutPath "$INSTDIR"
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
SectionEnd

Section "Ярлыки в меню «Пуск»" SecStartMenu
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Удалить ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0
SectionEnd

; Component descriptions
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Основные файлы игры ${APP_NAME}, все 9 карт CS2, 128 звуков, саундтрек и встроенный LAN-сервер."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Создать ярлык запуска ${APP_NAME} на Рабочем столе."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} "Создать папку ${APP_NAME} с ярлыками запуска и удаления в меню «Пуск»."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM ${APP_EXE}'
  Sleep 250

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\Удалить ${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"

  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\*.*"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "${UNINST_REG_KEY}"
  DeleteRegKey HKCU "${APP_REG_KEY}"
SectionEnd
