Add-Type -AssemblyName System.Drawing

$projectRoot = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $projectRoot 'src/assets/F-Dash — Logo.png'
$markPath = Join-Path $projectRoot 'src/assets/f-dash-mark.png'
$iconDirectory = Join-Path $projectRoot 'public/icons'
New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null

$source = [System.Drawing.Bitmap]::FromFile($sourcePath)
$mark = New-Object System.Drawing.Bitmap($source.Width, $source.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bounds = New-Object System.Drawing.Rectangle(0, 0, $source.Width, $source.Height)
$sourcePixels = $source.LockBits($bounds, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$markPixels = $mark.LockBits($bounds, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

try {
  $bytes = New-Object byte[] ($sourcePixels.Stride * $source.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($sourcePixels.Scan0, $bytes, 0, $bytes.Length)
  for ($y = 0; $y -lt $source.Height; $y++) {
    for ($x = 0; $x -lt $source.Width; $x++) {
      $i = $y * $sourcePixels.Stride + $x * 4
      $b = $bytes[$i]
      $g = $bytes[$i + 1]
      $r = $bytes[$i + 2]
      $visibleSource = $bytes[$i + 3] -ne 0
      $orange = $visibleSource -and $r -gt 165 -and $r -gt $g * 1.7 -and $g -gt $b * 1.4
      $fTop = $x -ge 145 -and $x -le 580 -and $y -ge 216 -and $y -le 332
      $fStem = $x -ge 145 -and $x -le 255 -and $y -ge 216 -and $y -le 752
      $fMiddle = $x -ge 250 -and $x -le 410 -and $y -ge 425 -and $y -le 530
      $darkF = $visibleSource -and $r -lt 95 -and $g -lt 95 -and $b -lt 100 -and ($fTop -or $fStem -or $fMiddle)
      $bytes[$i] = 126
      $bytes[$i + 1] = 24
      $bytes[$i + 2] = 39
      $bytes[$i + 3] = if ($orange -or $darkF) { 255 } else { 0 }
    }
  }
  [System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $markPixels.Scan0, $bytes.Length)
} finally {
  $source.UnlockBits($sourcePixels)
  $mark.UnlockBits($markPixels)
  $source.Dispose()
}

try {
  $mark.Save($markPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $visible = New-Object System.Drawing.Rectangle(0, 0, 0, 0)
  $minX = $mark.Width; $minY = $mark.Height; $maxX = -1; $maxY = -1
  $pixels = $mark.LockBits($bounds, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    $bytes = New-Object byte[] ($pixels.Stride * $mark.Height)
    [System.Runtime.InteropServices.Marshal]::Copy($pixels.Scan0, $bytes, 0, $bytes.Length)
    for ($y = 0; $y -lt $mark.Height; $y++) {
      for ($x = 0; $x -lt $mark.Width; $x++) {
        if ($bytes[$y * $pixels.Stride + $x * 4 + 3] -eq 0) { continue }
        $minX = [Math]::Min($minX, $x); $maxX = [Math]::Max($maxX, $x)
        $minY = [Math]::Min($minY, $y); $maxY = [Math]::Max($maxY, $y)
      }
    }
  } finally {
    $mark.UnlockBits($pixels)
  }
  if ($maxX -lt $minX) { throw 'The auth mark could not be extracted.' }
  $visible = New-Object System.Drawing.Rectangle($minX, $minY, ($maxX - $minX + 1), ($maxY - $minY + 1))

  foreach ($size in @(192, 512)) {
    $icon = New-Object System.Drawing.Bitmap($size, $size)
    try {
      $graphics = [System.Drawing.Graphics]::FromImage($icon)
      try {
        $graphics.Clear([System.Drawing.Color]::FromArgb(247, 247, 255))
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $scale = ($size * 0.62) / [Math]::Max($visible.Width, $visible.Height)
        $width = [int][Math]::Round($visible.Width * $scale)
        $height = [int][Math]::Round($visible.Height * $scale)
        $destination = New-Object System.Drawing.Rectangle(([int][Math]::Round(($size - $width) / 2)), ([int][Math]::Round(($size - $height) / 2)), $width, $height)
        $graphics.DrawImage($mark, $destination, $visible, [System.Drawing.GraphicsUnit]::Pixel)
      } finally {
        $graphics.Dispose()
      }
      $icon.Save((Join-Path $iconDirectory "f-dash-violet-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
      $icon.Dispose()
    }
  }

  # Browser favicons do not receive Android's rounded app-icon mask.
  $size = 192
  $radius = 52
  $diameter = $radius * 2
  $favicon = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($favicon)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $background = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(247, 247, 255))
    try {
      $graphics.Clear([System.Drawing.Color]::Transparent)
      $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $path.AddArc(0, 0, $diameter, $diameter, 180, 90)
      $path.AddArc($size - $diameter, 0, $diameter, $diameter, 270, 90)
      $path.AddArc($size - $diameter, $size - $diameter, $diameter, $diameter, 0, 90)
      $path.AddArc(0, $size - $diameter, $diameter, $diameter, 90, 90)
      $path.CloseFigure()
      $graphics.FillPath($background, $path)
      $scale = ($size * 0.62) / [Math]::Max($visible.Width, $visible.Height)
      $width = [int][Math]::Round($visible.Width * $scale)
      $height = [int][Math]::Round($visible.Height * $scale)
      $destination = New-Object System.Drawing.Rectangle(([int][Math]::Round(($size - $width) / 2)), ([int][Math]::Round(($size - $height) / 2)), $width, $height)
      $graphics.DrawImage($mark, $destination, $visible, [System.Drawing.GraphicsUnit]::Pixel)
    } finally {
      $background.Dispose()
      $path.Dispose()
      $graphics.Dispose()
    }
    $favicon.Save((Join-Path $iconDirectory 'f-dash-favicon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $favicon.Dispose()
  }
} finally {
  $mark.Dispose()
}
