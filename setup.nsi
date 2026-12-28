Unicode true
!include "FileFunc.nsh"
!include "LogicLib.nsh"
RequestExecutionLevel user
!include "MUI2.nsh"
!define NAME "Codex 额度看板"
!define ENTRY "Software\Microsoft\Windows\CurrentVersion\Uninstall\QuotaBoardLocal_1228"
!define MUI_ICON "${STAGE}\resources\app\app.ico"
!define MUI_UNICON "${STAGE}\resources\app\app.ico"
Name "${NAME}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\CodexQuota"
SetCompressor zlib
ShowInstDetails nevershow
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
Section
  SetShellVarContext current
  IfFileExists "$INSTDIR\CodexQuota.exe" ready 0
  IfFileExists "$INSTDIR\*.*" conflict 0
  IfFileExists "$DESKTOP\${NAME}.lnk" conflict ready
  conflict:
    MessageBox MB_OK|MB_ICONEXCLAMATION "目标目录或桌面已存在同名文件。为保护原有文件，本次未安装。" /SD IDOK
    SetErrorLevel 2
    Abort
  ready:
  ; A verified update can launch just before the running process exits.
  StrCpy $2 0
  retryLock:
    IfFileExists "$INSTDIR\CodexQuota.exe" 0 unlocked
    ClearErrors
    FileOpen $1 "$INSTDIR\CodexQuota.exe" a
    IfErrors busy
    FileClose $1
    Goto unlocked
  busy:
    IntOp $2 $2 + 1
    Sleep 500
    IntCmp $2 40 inUse retryLock inUse
  inUse:
    MessageBox MB_OK|MB_ICONEXCLAMATION "请从悬浮条菜单退出看板，然后重试。" /SD IDOK
    SetErrorLevel 3
    Abort
  unlocked:
  SetOutPath "$INSTDIR"
  !include "${INCLUDE_DIR}\install-files.nsh"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\CodexQuota.exe" "" "$INSTDIR\CodexQuota.exe" 0 SW_SHOWNORMAL "" "查看 Codex 额度和重置历史"
  WriteRegStr HKCU "${ENTRY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${ENTRY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${ENTRY}" "DisplayIcon" "$INSTDIR\CodexQuota.exe"
  WriteRegStr HKCU "${ENTRY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ENTRY}" "UninstallString" '$\"$INSTDIR\uninstall.exe$\"'
  WriteRegDWORD HKCU "${ENTRY}" "NoModify" 1
  WriteRegDWORD HKCU "${ENTRY}" "NoRepair" 1
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/REOPEN" $1
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\CodexQuota.exe"'
  ${EndIf}
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  ReadRegStr $0 HKCU "${ENTRY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" +2 0
    Abort
  Delete "$DESKTOP\${NAME}.lnk"
  Delete "$SMPROGRAMS\CodexQuota Dashboard\${NAME}.lnk"
  RMDir "$SMPROGRAMS\CodexQuota Dashboard"
  !include "${INCLUDE_DIR}\remove-files.nsh"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR\resources\app"
  RMDir "$INSTDIR\resources"
  RMDir "$INSTDIR\locales"
  RMDir "$INSTDIR"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CodexQuotaDesktop"
  DeleteRegKey HKCU "${ENTRY}"
SectionEnd