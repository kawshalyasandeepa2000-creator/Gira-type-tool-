import "server-only";
import path from "node:path";

export const maxFileSize = 5 * 1024 * 1024;
export const fileTypes = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["application/pdf", "pdf"],
  ["text/plain", "txt"],
]);

export function storagePath(storedName: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(storedName)) return null;
  return path.resolve(process.env.FILE_STORAGE_DIR || "storage", storedName);
}

export function matchesFileType(type: string, data: Buffer) {
  switch (type) {
    case "image/png": return data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "image/jpeg": return data.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    case "image/webp": return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
    case "image/gif": return /^GIF8[79]a$/.test(data.toString("ascii", 0, 6));
    case "application/pdf": return data.toString("ascii", 0, 5) === "%PDF-";
    case "text/plain": return true;
    default: return false;
  }
}
