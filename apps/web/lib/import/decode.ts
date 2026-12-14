/**
 * Texto de un archivo subido. Excel en español guarda «CSV (delimitado por comas)» en Windows-1252, no en UTF-8:
 * si los bytes no son UTF-8 válido se reintenta con Windows-1252 para no corromper los acentos.
 */
export function decodeUpload(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
