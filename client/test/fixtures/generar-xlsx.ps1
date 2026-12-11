# Fixture sintética de XLSX. Solo escribe nomina.xlsx junto a este script.
Add-Type -AssemblyName System.IO.Compression
$archivos = @{
  '[Content_Types].xml' = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
  '_rels/.rels' = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
  'xl/workbook.xml' = '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Nomina" sheetId="1" r:id="rId1"/></sheets></workbook>'
  'xl/_rels/workbook.xml.rels' = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
}
$filas = @(
  @('nombre','tipo','cargo','representacion','rubros','integrantes'),
  @('Persona de prueba','PERSONA','Solista','Nefertiti','Mejor Bailarina','')
)
$xml = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
for ($i = 0; $i -lt $filas.Count; $i++) {
  $xml += '<row r="' + ($i + 1) + '">'
  for ($j = 0; $j -lt $filas[$i].Count; $j++) {
    $ref = [string][char](65 + $j) + ($i + 1)
    $xml += '<c r="' + $ref + '" t="inlineStr"><is><t>' + $filas[$i][$j] + '</t></is></c>'
  }
  $xml += '</row>'
}
$archivos['xl/worksheets/sheet1.xml'] = $xml + '</sheetData></worksheet>'
$stream = [System.IO.File]::Create((Join-Path $PSScriptRoot 'nomina.xlsx'))
$zip = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($nombre in $archivos.Keys) {
    $entry = $zip.CreateEntry($nombre)
    $writer = [System.IO.StreamWriter]::new($entry.Open())
    try { $writer.Write($archivos[$nombre]) } finally { $writer.Dispose() }
  }
} finally { $zip.Dispose(); $stream.Dispose() }
