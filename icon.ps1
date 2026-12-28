param([string]$IconPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$images=@()
foreach($size in 16,24,32,48,64,128,256){
  $bitmap=[Drawing.Bitmap]::new($size,$size)
  $g=[Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode='AntiAlias'
  $g.ScaleTransform($size/256.0,$size/256.0)
  $shape=[Drawing.Drawing2D.GraphicsPath]::new()
  $shape.AddArc(4,4,114,114,180,90)
  $shape.AddArc(138,4,114,114,270,90)
  $shape.AddArc(138,138,114,114,0,90)
  $shape.AddArc(4,138,114,114,90,90)
  $shape.CloseFigure()
  $brush=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,256,256),[Drawing.Color]::FromArgb(64,147,255),[Drawing.Color]::FromArgb(24,62,196),60.0)
  $g.FillPath($brush,$shape)
  $pen=[Drawing.Pen]::new([Drawing.Color]::White,25)
  $pen.StartCap='Round'
  $pen.EndCap='Round'
  $g.DrawLine($pen,70,177,70,132)
  $g.DrawLine($pen,128,177,128,76)
  $g.DrawLine($pen,186,177,186,106)
  $pen.Color=[Drawing.Color]::FromArgb(114,230,223)
  $g.DrawLine($pen,59,85,86,64)
  $m=[IO.MemoryStream]::new()
  $bitmap.Save($m,[Drawing.Imaging.ImageFormat]::Png)
  $images+=@([PSCustomObject]@{Side=$size;Bytes=$m.ToArray()})
  $g.Dispose();$bitmap.Dispose();$m.Dispose();$pen.Dispose();$shape.Dispose();$brush.Dispose()
}
$bw=[IO.BinaryWriter]::new([IO.File]::Create($IconPath))
try{
  $bw.Write([uint16]0);$bw.Write([uint16]1);$bw.Write([uint16]$images.Count)
  $offset=6+16*$images.Count
  foreach($i in $images){
    $bw.Write([byte]($i.Side%256));$bw.Write([byte]($i.Side%256))
    $bw.Write([uint16]0);$bw.Write([uint16]1);$bw.Write([uint16]32)
    $bw.Write([int]$i.Bytes.Length);$bw.Write([int]$offset)
    $offset+=$i.Bytes.Length
  }
  foreach($i in $images){$bw.Write([byte[]]$i.Bytes)}
}finally{$bw.Dispose()}