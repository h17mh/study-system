# Arabic messages for start.bat. A message box, because the console draws Arabic badly.
param([string]$Kind)
Add-Type -AssemblyName System.Windows.Forms
$text = switch ($Kind) {
  'nonode' { "برنامج Node.js مش موجود على الجهاز.`n`nنزّله من nodejs.org (نسخة LTS)، وبعدها افتح start.bat تاني." }
  'oldnode' { "نسخة Node.js اللي على الجهاز قديمة.`n`nنزّل نسخة LTS جديدة من nodejs.org، وبعدها افتح start.bat تاني." }
  'restart' { "النظام اتحدّث وهو شغال.`n`nقفل الشاشة السودا القديمة، وافتح start.bat تاني." }
  default { "النظام مقدرش يشتغل. السبب مكتوب في الشاشة السودا." }
}
$options = [System.Windows.Forms.MessageBoxOptions]'RtlReading, RightAlign'
[void][System.Windows.Forms.MessageBox]::Show($text, 'نظام المذاكرة', 'OK', 'Warning', 'Button1', $options)
