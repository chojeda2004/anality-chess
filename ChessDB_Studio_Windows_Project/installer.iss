#define AppName "ChessDB Studio"
#define AppVersion "1.2.0"
#define AppPublisher "ChessDB Studio"
#define AppExeName "ChessDB_Studio.exe"

[Setup]
AppId={{B73B6F0E-5A59-4F5C-AF19-4F9027C57A12}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\Programs\ChessDB Studio
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\{#AppExeName}
OutputDir=installer_output
OutputBaseFilename=ChessDB_Studio_Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"; GroupDescription: "Accesos directos:"; Flags: unchecked

[Files]
Source: "dist\{#AppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "MicrosoftEdgeWebView2Setup.exe"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Iniciar ChessDB Studio"; Flags: nowait postinstall skipifsilent


[Code]
const
  WebView2ClientKey = 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function IsWebView2RuntimeInstalled: Boolean;
var
  Version: string;
begin
  Result :=
    (RegQueryStringValue(HKLM32, WebView2ClientKey, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
    (RegQueryStringValue(HKCU, WebView2ClientKey, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ExitCode: Integer;
begin
  Result := '';
  if not IsWebView2RuntimeInstalled then
  begin
    try
      ExtractTemporaryFile('MicrosoftEdgeWebView2Setup.exe');
    except
      Result := 'No se pudo extraer el instalador de Microsoft WebView2.';
      exit;
    end;

    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebView2Setup.exe'),
      '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    begin
      Result := 'No se pudo iniciar la instalación de Microsoft WebView2. Comprueba tu conexión a Internet e inténtalo nuevamente.';
      exit;
    end;

    if (ExitCode <> 0) or (not IsWebView2RuntimeInstalled) then
      Result := 'Microsoft WebView2 no se pudo instalar. ChessDB Studio necesita este componente para mostrar su interfaz. Comprueba tu conexión a Internet e inténtalo nuevamente.';
  end;
end;
