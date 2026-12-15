param([string]$OutputDirectory = $PSScriptRoot)
$ErrorActionPreference = 'Stop'
$Framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$Compiler = Join-Path $Framework 'csc.exe'
if (-not (Test-Path -LiteralPath $Compiler)) { throw '找不到 Windows 自带的 .NET Framework C# 编译器。' }
$References = @(
    'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.IO.Compression.dll',
    'System.Windows.Forms.dll', 'System.Xaml.dll',
    'WPF\WindowsBase.dll', 'WPF\PresentationCore.dll', 'WPF\PresentationFramework.dll',
    'WPF\UIAutomationTypes.dll', 'WPF\UIAutomationProvider.dll'
) | ForEach-Object { '/reference:' + (Join-Path $Framework $_) }
$Inputs = @('AssemblyInfo.cs','DawnConnect.cs','DeviceCard.cs','DiagnosticWrench.cs','SystemTheme.cs','TurntablePlayback.cs','UsbMonitor.cs') | ForEach-Object { Join-Path $PSScriptRoot $_ }
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
& $Compiler /nologo /target:winexe /platform:anycpu /optimize+ /utf8output ("/out:" + (Join-Path $OutputDirectory 'DawnConnect.exe')) ("/win32icon:" + (Join-Path $PSScriptRoot 'dawn-connect.ico')) @References @Inputs
if ($LASTEXITCODE -ne 0) { throw "设备弹窗编译失败，返回码 $LASTEXITCODE。" }
