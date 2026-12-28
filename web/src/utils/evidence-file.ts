import { keccak256 } from "viem";

/** Hash of the exact bytes: a re-taken, cropped or recompressed photo differs. */
export async function hashFile(file: Blob) {
  return keccak256(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Saves the bytes that were hashed. Phones may convert a photo when it is
 * picked, so the copy in the gallery is not always the same file.
 */
export function saveFile(file: File, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name + (/\.\w+$/.exec(file.name)?.[0] ?? ".jpg");
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
