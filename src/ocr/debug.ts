// Android logcat has a per-entry byte limit. Keep each entry short enough
// for Unicode invoice text and preserve JSON line breaks for debugging.
export function logOCR(label: string, value: string) {
  if (!__DEV__) return;
  console.log('[' + label + '] BEGIN');
  let chunk = '';
  for (const line of value.split('\n')) {
    const remaining = chunk ? '\n' + line : line;
    if (chunk.length + remaining.length <= 800) {
      chunk += remaining;
      continue;
    }
    if (chunk) console.log(chunk);
    // A single OCR coordinate array or source line may be very long.
    const chars = Array.from(line);
    while (chars.length > 800) console.log(chars.splice(0, 800).join(''));
    chunk = chars.join('');
  }
  if (chunk) console.log(chunk);
  console.log('[' + label + '] END');
}
