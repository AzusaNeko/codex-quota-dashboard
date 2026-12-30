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
    IfFileExists "$INSTDIR\resources\app\node.exe" 0 unlocked
    ClearErrors
    FileOpen $1 "$INSTDIR\resources\app\node.exe" a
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
  WriteRegStr HKCU "Software\Classes\AppUserModelId\Local.CodexQuota.Desktop" "DisplayName" "${NAME}"
  WriteRegStr HKCU "Software\Classes\AppUserModelId\Local.CodexQuota.Desktop" "IconUri" "$INSTDIR\resources\app\app.ico"
  ; Retire only known 1.x runtime files after extracting the new package.
  IfFileExists "$INSTDIR\resources\app\main.cjs" 0 keepLegacy
  IfFileExists "$INSTDIR\chrome_100_percent.pak" 0 keepLegacy
  IfFileExists "$INSTDIR\version" 0 keepLegacy
  FileOpen $1 "$INSTDIR\version" r
  FileRead $1 $2
  FileClose $1
  StrCpy $2 $2 6
  StrCmp $2 "43.4.1" 0 keepLegacy
  Delete "$INSTDIR\chrome_100_percent.pak"
  Delete "$INSTDIR\chrome_200_percent.pak"
  Delete "$INSTDIR\d3dcompiler_47.dll"
  Delete "$INSTDIR\dxcompiler.dll"
  Delete "$INSTDIR\dxil.dll"
  Delete "$INSTDIR\ffmpeg.dll"
  Delete "$INSTDIR\icudtl.dat"
  Delete "$INSTDIR\libEGL.dll"
  Delete "$INSTDIR\libGLESv2.dll"
  Delete "$INSTDIR\LICENSES.chromium.html"
  Delete "$INSTDIR\resources.pak"
  Delete "$INSTDIR\snapshot_blob.bin"
  Delete "$INSTDIR\v8_context_snapshot.bin"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\vk_swiftshader.dll"
  Delete "$INSTDIR\vulkan-1.dll"
  Delete "$INSTDIR\locales\en-US.pak"
  Delete "$INSTDIR\locales\zh-TW.pak"
  Delete "$INSTDIR\locales\zh-CN.pak"
  Delete "$INSTDIR\resources\app\main.cjs"
  Delete "$INSTDIR\resources\app\preload.cjs"
  Delete "$INSTDIR\resources\app\renderer.js"
  Delete "$INSTDIR\resources\app\index.html"
  Delete "$INSTDIR\resources\app\float.html"
  Delete "$INSTDIR\resources\app\float.js"
  Delete "$INSTDIR\resources\app\float-preload.cjs"
  RMDir "$INSTDIR\locales"
  keepLegacy:
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\CodexQuota.exe" "" "$INSTDIR\resources\app\app.ico" 0 SW_SHOWNORMAL "" "查看 Codex 额度和重置历史"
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
  DeleteRegKey HKCU "Software\Classes\AppUserModelId\Local.CodexQuota.Desktop"
  DeleteRegKey HKCU "${ENTRY}"
SectionEnd