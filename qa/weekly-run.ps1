# RunCompare weekly QA run (Windows Task Scheduler, Fridays 12:00, $0: runs on this computer).
# Brings two worktrees to the latest main, starts the QA backend (QA_ tables only), reseeds the QA club for
# this week, runs the whole Playwright suite, writes a Hebrew summary page and shows a Windows notification
# that opens it.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File weekly-run.ps1             # one run
#   powershell -NoProfile -ExecutionPolicy Bypass -File weekly-run.ps1 -Install    # register the Friday task
param(
  [switch]$Install,
  [string]$FrontRepo = 'C:\Dev\runing-app-front',
  [string]$BackRepo = 'C:\Dev\running-app-lambda-aws',
  [string]$WorkRoot = 'C:\Dev\rc-wt',
  # Kept outside the repos: secrets (.qa) the first run copies, and every week's summary.
  [string]$SecretsFrom = 'C:\Dev\rc-wt\qa-agent-back\.qa',
  [string]$ReportsDir = 'C:\Dev\rc-wt\qa-weekly-reports'
)
# PowerShell 5.1 turns any stderr line of git/npm into an error record, so failures are checked explicitly.
$ErrorActionPreference = 'Continue'
$TaskName = 'RunCompare QA weekly'
$FrontTree = Join-Path $WorkRoot 'qa-weekly-front'
$BackTree = Join-Path $WorkRoot 'qa-weekly-back'
$env:Path = "C:\Nvm4w\nodejs;$env:Path"

if ($Install) {
  $script = Join-Path $FrontTree 'qa\weekly-run.ps1'
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
  $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At '12:00'
  # Wakes a sleeping computer at 12:00; a Friday it was off runs as soon as it is back.
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Write-Output "registered '$TaskName': Fridays 12:00 -> $script"
  return
}

New-Item -ItemType Directory -Force $ReportsDir | Out-Null
$stamp = Get-Date -Format 'yyyy-MM-dd'
$log = Join-Path $ReportsDir "qa-$stamp.log"
function Say($text) { "$(Get-Date -Format 'HH:mm:ss') $text" | Out-File -Append -Encoding utf8 $log }

# Latest main; until the QA tooling is merged, the QA branch (main plus the tooling).
function Update-Tree($repo, $tree, $probe) {
  git -C $repo fetch --quiet origin
  if (-not (Test-Path $tree)) { git -C $repo worktree add --quiet --detach $tree origin/main 2>&1 | Out-Null }
  if (-not (Test-Path $tree)) { throw "could not create the worktree $tree" }
  $ref = 'origin/main'
  if (-not (git -C $repo ls-tree --name-only origin/main -- $probe)) { $ref = 'origin/feat/qa-agent' }
  git -C $tree checkout --quiet --force --detach $ref 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "could not check out $ref in $tree" }
  Say "$tree at $ref $(git -C $tree rev-parse --short HEAD)"
}

function Show-Toast($title, $body, $target) {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
  $esc = { param($s) [Security.SecurityElement]::Escape($s) }
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml("<toast activationType=`"protocol`" launch=`"$(& $esc $target)`"><visual><binding template=`"ToastGeneric`"><text>$(& $esc $title)</text><text>$(& $esc $body)</text></binding></visual><actions><action content=`"פתיחת הדוח`" activationType=`"protocol`" arguments=`"$(& $esc $target)`"/></actions></toast>")
  $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
}

$backend = $null
$summary = Join-Path $ReportsDir "qa-$stamp.html"
try {
  Update-Tree $BackRepo $BackTree 'scripts/qa/run_qa_backend.py'
  Update-Tree $FrontRepo $FrontTree 'qa/package.json'

  # Local-only config, never in git.
  Copy-Item (Join-Path $BackRepo 'appsettings.Development.json') $BackTree -Force -ErrorAction Stop
  if (-not (Test-Path (Join-Path $BackTree '.qa'))) { Copy-Item $SecretsFrom (Join-Path $BackTree '.qa') -Recurse -ErrorAction Stop }

  Get-Process GarminLambda -ErrorAction SilentlyContinue | Stop-Process -Force
  Say 'starting the QA backend'
  $backend = Start-Process python -ArgumentList '-I', '-X', 'utf8', 'scripts/qa/run_qa_backend.py' -WorkingDirectory $BackTree `
    -RedirectStandardOutput (Join-Path $ReportsDir 'backend.log') -RedirectStandardError (Join-Path $ReportsDir 'backend.err.log') -PassThru -WindowStyle Hidden -ErrorAction Stop
  $deadline = (Get-Date).AddMinutes(6)
  while ($true) {
    try { Invoke-WebRequest 'http://localhost:5080/' -UseBasicParsing -TimeoutSec 3 | Out-Null; break }
    catch { if ($_.Exception.Response) { break } }
    if ((Get-Date) -gt $deadline) { throw 'QA backend did not start in 6 minutes (see backend.log)' }
    Start-Sleep -Seconds 5
  }

  # The suite looks at "this week": move the seeded runs and plans to now.
  Push-Location $BackTree
  python -I -X utf8 scripts/qa/seed_qa_club.py *>> $log
  $seedExit = $LASTEXITCODE
  Pop-Location
  if ($seedExit -ne 0) { throw 'seeding the QA club failed (see the log)' }

  Push-Location $FrontTree
  npm install --no-audit --no-fund *>> $log
  Set-Location qa
  npm install --no-audit --no-fund *>> $log
  Remove-Item -Recurse -Force results -ErrorAction SilentlyContinue
  $env:QA_SEED_FILE = Join-Path $BackTree '.qa\athletes.json'
  # The read-only production check compares the build production prints with the front's main.
  git -C $FrontRepo fetch origin main --quiet *>> $log
  $env:QA_EXPECTED_SHA = (git -C $FrontRepo rev-parse origin/main).Trim()
  Say 'running the suite'
  # These share one athlete or one saved Library row, or time out under the full load: they run one at a time.
  $oneAtATime = 'assign-entries|board-pick|board-select|card-actions|today-swipe|L1 Library row menu'
  npx playwright test --grep-invert $oneAtATime *>> $log
  $suiteExit = $LASTEXITCODE
  npx playwright test --grep $oneAtATime --workers=1 *>> $log
  if ($LASTEXITCODE -ne 0) { $suiteExit = $LASTEXITCODE }
  Pop-Location

  # Every finding, grouped by severity, with the first-screen picture next to it.
  $resultsDir = Join-Path $FrontTree 'qa\results'
  $keep = Join-Path $ReportsDir "qa-$stamp"
  Remove-Item -Recurse -Force $keep -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force (Join-Path $keep 'shots') | Out-Null
  Copy-Item (Join-Path $resultsDir 'shots\*') (Join-Path $keep 'shots') -ErrorAction SilentlyContinue
  $findings = @(Get-ChildItem (Join-Path $resultsDir 'findings') -Filter *.json -ErrorAction SilentlyContinue |
    ForEach-Object { Get-Content $_.FullName -Raw -Encoding utf8 | ConvertFrom-Json } | ForEach-Object { $_ })
  $fails = @($findings | Where-Object severity -eq 'fail')
  $warns = @($findings | Where-Object severity -eq 'warn')
  $enc = { param($s) [Net.WebUtility]::HtmlEncode([string]$s) }
  $rows = ($findings | Sort-Object severity, rule, page | ForEach-Object {
    $shot = "qa-$stamp/shots/$($_.screenshot)"
    "<tr class='$($_.severity)'><td>$(if ($_.severity -eq 'fail') { 'חוסם' } else { 'לבדיקה' })</td><td>$(& $enc $_.rule)</td><td>$(& $enc $_.page) · $(& $enc $_.project)</td><td dir='auto'>$(& $enc $_.detail)</td><td><a href='$shot'>מסך</a></td></tr>"
  }) -join "`n"
  $html = @"
<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>בדיקת QA שבועית</title><style>
:root{--bg:#0f0d14;--card:rgba(255,255,255,.06);--line:rgba(255,255,255,.1);--text:#f2eef8;--muted:#a59fb3;--fail:#ff8a8a;--warn:#f5c86b;--ok:#8fe3b0}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 system-ui,'Segoe UI',sans-serif;direction:rtl}
main{max-width:1100px;margin:0 auto;padding:24px 16px}h1{margin:0 0 4px;font-size:26px}p{color:var(--muted);margin:0 0 20px}
.tiles{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px}.tile{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 18px;min-width:120px}
.tile b{display:block;font-size:28px}.fail b{color:var(--fail)}.warn b{color:var(--warn)}.ok b{color:var(--ok)}
.wrap{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:16px}table{border-collapse:collapse;width:100%}
td,th{padding:10px 12px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}th{color:var(--muted);font-weight:500}
tr.fail td:first-child{color:var(--fail)}tr.warn td:first-child{color:var(--warn)}a{color:#c9a7ff}
</style></head><body><main>
<h1>בדיקת QA שבועית · $stamp</h1>
<p>הסוכן רץ על הגרסה האחרונה של main מול טבלאות ה-QA. "חוסם" אומר שמשהו באפליקציה שבור. "לבדיקה" הוא ניסוח, פריסה או ליטוש. לדוח מעוצב עם המלצות, אפשר לבקש מ-Claude "תסכם את בדיקת ה-QA השבועית".</p>
<div class="tiles"><div class="tile fail"><b>$($fails.Count)</b>חוסמים</div><div class="tile warn"><b>$($warns.Count)</b>לבדיקה</div><div class="tile ok"><b>$(if ($suiteExit -eq 0) { 'עבר' } else { 'נכשל' })</b>ריצת הבדיקות</div></div>
<div class="wrap"><table><thead><tr><th>חומרה</th><th>כלל</th><th>מסך</th><th>פירוט</th><th></th></tr></thead><tbody>
$rows
</tbody></table></div></main></body></html>
"@
  [IO.File]::WriteAllText($summary, $html, (New-Object Text.UTF8Encoding $true))
  Say "summary: $summary ($($fails.Count) fail, $($warns.Count) warn)"
  $title = if ($fails.Count) { "בדיקת QA: $($fails.Count) חוסמים" } else { 'בדיקת QA: אין חוסמים' }
  Show-Toast $title "$($warns.Count) ממצאים לבדיקה. לחיצה פותחת את הדוח." ([Uri]$summary).AbsoluteUri
}
catch {
  Say "FAILED: $($_.Exception.Message)"
  Show-Toast 'בדיקת QA השבועית לא הסתיימה' $_.Exception.Message ([Uri]$log).AbsoluteUri
}
finally {
  if ($backend) { taskkill /F /T /PID $backend.Id 2>$null | Out-Null }
  Get-Process GarminLambda -ErrorAction SilentlyContinue | Stop-Process -Force
}
