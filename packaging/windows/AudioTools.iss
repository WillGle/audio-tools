; Audio Tools Windows installer (Inno Setup 6)
; Build with:
;   ISCC.exe /DAppVersion=2.0.0 /DSourceDir=C:/path/to/AudioTools /DOutputDir=C:/path/to/out AudioTools.iss

#ifndef AppVersion
  #define AppVersion "2.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\windows\dist\AudioTools"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\build\windows\installer"
#endif

#define AppName "Audio Tools"
#define AppPublisher "Audio Tools"
#define AppURL "https://github.com/WillGle/audio-tools"

[Setup]
AppId={{B6F1B2D5-4D7D-4A12-9D6B-8F5E1C8A7C31}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
DefaultDirName={localappdata}\Programs\AudioTools
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
DisableDirPage=no
PrivilegesRequired=lowest
OutputDir={#OutputDir}
OutputBaseFilename=AudioTools-Setup-{#AppVersion}
SetupIconFile=audio-tools.ico
UninstallDisplayIcon={app}\AudioTools.exe
UninstallDisplayName={#AppName} {#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
RestartApplications=no
SetupLogging=yes
VersionInfoVersion={#AppVersion}.0
VersionInfoProductName={#AppName}
VersionInfoProductVersion={#AppVersion}
VersionInfoDescription={#AppName} installer

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\AudioTools.exe"; WorkingDir: "{app}"
Name: "{group}\Gỡ cài đặt {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\AudioTools.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\AudioTools.exe"; Description: "Khởi chạy {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
var
  MusicPage: TInputDirWizardPage;

function ConfigFilePath(): String;
begin
  Result := ExpandConstant('{userappdata}\AudioTools\config.ini');
end;

procedure LoadPreviousMusicDir(var MusicDir: String);
var
  Lines: TArrayOfString;
  I: Integer;
  Line: String;
begin
  if not LoadStringsFromFile(ConfigFilePath(), Lines) then
    Exit;
  for I := 0 to GetArrayLength(Lines) - 1 do
  begin
    Line := Lines[I];
    if Pos('music_dir=', Line) = 1 then
    begin
      MusicDir := Trim(Copy(Line, 11, Length(Line) - 10));
      Exit;
    end;
  end;
end;

procedure InitializeWizard();
var
  DefaultMusicDir: String;
begin
  DefaultMusicDir := ExpandConstant('{userdocs}\Music');
  LoadPreviousMusicDir(DefaultMusicDir);
  MusicPage := CreateInputDirPage(
    wpSelectTasks,
    'Thư viện nhạc',
    'Chọn thư mục nhạc của bạn',
    'Audio Tools sẽ đọc, kiểm tra chất lượng, sửa tag và sắp xếp tệp trong thư mục này. Bạn có thể đổi lại sau bằng cách chạy lại bộ cài.',
    False,
    '');
  MusicPage.Add('Thư mục nhạc:');
  MusicPage.Values[0] := DefaultMusicDir;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = MusicPage.ID then
  begin
    if Trim(MusicPage.Values[0]) = '' then
    begin
      MsgBox('Vui lòng chọn thư mục nhạc.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  MusicDir: String;
  ConfigDir: String;
  ConfigFile: String;
  Content: String;
begin
  if CurStep = ssPostInstall then
  begin
    MusicDir := Trim(MusicPage.Values[0]);
    if MusicDir <> '' then
      ForceDirectories(MusicDir);
    ConfigDir := ExpandConstant('{userappdata}\AudioTools');
    ForceDirectories(ConfigDir);
    ConfigFile := ConfigDir + '\config.ini';
    Content := '[app]' + #13#10 +
               'music_dir=' + MusicDir + #13#10 +
               '[server]' + #13#10 +
               'port=5050' + #13#10 +
               'open_browser=1' + #13#10;
    SaveStringToFile(ConfigFile, Content, False);
  end;
end;

function InitializeUninstall(): Boolean;
var
  CacheDir: String;
  ConfigDir: String;
begin
  Result := True;
  if UninstallSilent then
    Exit;
  if SuppressibleMsgBox(
    'Bạn có muốn xóa cache phân tích và cấu hình của Audio Tools không?' + #13#10#13#10 +
    'Thư mục nhạc của bạn sẽ KHÔNG bị xóa.',
    mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
  begin
    CacheDir := ExpandConstant('{localappdata}\AudioTools');
    ConfigDir := ExpandConstant('{userappdata}\AudioTools');
    DelTree(CacheDir, True, True, True);
    DelTree(ConfigDir, True, True, True);
  end;
end;
