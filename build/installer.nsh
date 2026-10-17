; Picked up automatically by electron-builder (nsis.include defaults to build/installer.nsh).
; The installer runs elevated (perMachine), so this is the reliable place to open
; the firewall. profile=any matters on Wi-Fi: Windows often marks it "Public".

!macro customInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Tardis Host API"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Tardis Discovery"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Tardis Host API" dir=in action=allow protocol=TCP localport=4317 profile=any'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Tardis Discovery" dir=in action=allow protocol=UDP localport=4318 profile=any'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Tardis Host API"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Tardis Discovery"'
!macroend
