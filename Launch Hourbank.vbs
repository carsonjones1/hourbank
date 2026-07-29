' Double-click to launch Hourbank without a Command Prompt window.
Option Explicit
Dim shell, appDir, nodeDir, cmd
Set shell = CreateObject("WScript.Shell")
appDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
nodeDir = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.local\node\node-v24.18.0-win-x64"
cmd = """" & nodeDir & "\npm.cmd"" run electron:start"
shell.CurrentDirectory = appDir
shell.Run cmd, 0, False
