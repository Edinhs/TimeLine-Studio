import { execFile } from 'node:child_process';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

export interface VisualLabel { text: string; x: number; y: number; w: number; h: number }

const run = promisify(execFile);

const windowsOcr = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] > $null
[Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime] > $null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime] > $null
[Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime] > $null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime] > $null
[Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime] > $null
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name.StartsWith('IAsyncOperation')
} | Select-Object -First 1
function Await($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    $task.GetAwaiter().GetResult()
}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:ARGUS_OCR_INPUT)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
        $language = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages |
            Where-Object LanguageTag -like 'pt-*' | Select-Object -First 1
        $engine = if ($language) { [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language) } else {
            [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
        }
        $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $words = @(foreach ($line in $result.Lines) {
            foreach ($word in $line.Words) {
                $r = $word.BoundingRect
                @{text=$word.Text; x=$r.X; y=$r.Y; w=$r.Width; h=$r.Height}
            }
        })
        ConvertTo-Json -InputObject $words -Compress
    } finally { $bitmap.Dispose() }
} finally { $stream.Dispose() }
`;

export async function readVisualLabels(png: Buffer): Promise<VisualLabel[]> {
  const folder = await mkdtemp(join(tmpdir(), 'argus-ocr-'));
  const input = join(folder, 'source.png');
  try {
    await writeFile(input, png);
    const options = { timeout: 20_000, maxBuffer: 1024 * 1024, windowsHide: true };
    if (process.platform === 'win32') {
      const script = Buffer.from(windowsOcr, 'utf16le').toString('base64');
      const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', script], {
        ...options, env: { ...process.env, ARGUS_OCR_INPUT: input },
      });
      return JSON.parse(stdout) as VisualLabel[];
    }
    const { stdout } = await run('tesseract', [input, 'stdout', '--psm', '11', 'tsv'], options);
    return stdout.split(/\r?\n/).slice(1).flatMap(line => {
      const [level, , , , , , x, y, w, h, confidence, text] = line.split('\t');
      return level === '5' && Number(confidence) >= 40 && text?.trim()
        ? [{ text, x: Number(x), y: Number(y), w: Number(w), h: Number(h) }]
        : [];
    });
  } catch {
    return [];
  } finally {
    await unlink(input).catch(() => undefined);
    await rmdir(folder).catch(() => undefined);
  }
}
