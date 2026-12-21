; ChessDB Studio per-user Windows installer
#define MyAppName "ChessDB Studio"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "ChessDB Studio"
#define MyAppExeName "ChessDB_Studio.exe"

[Setup]
AppId={{8CE1C3C8-3A64-4B4B-9F47-2F95C93A23C1}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\ChessDB Studio
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=dist-installer
OutputBaseFilename=ChessDBStudio-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#MyAppExeName}
CloseApplications=yes
RestartApplications=no
ArchitecturesInstallIn64BitMode=x64
VersionInfoVersion=2.0.0.0
VersionInfoProductName=ChessDB Studio
VersionInfoDescription=ChessDB Studio chess analysis application

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear acceso directo en el escritorio"; GroupDescription: "Accesos directos adicionales:"; Flags: unchecked

[Files]
Source: "dist\ChessDB_Studio.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\ChessDB Studio"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\ChessDB Studio"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Abrir ChessDB Studio"; Flags: nowait postinstall skipifsilent
