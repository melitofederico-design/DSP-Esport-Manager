// Senza dipendenze (testabile anche fuori dal browser): usato per inviare i file ad Android.
// Byte -> base64, a pezzi (String.fromCharCode con milioni di argomenti supera i limiti del browser)
export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
