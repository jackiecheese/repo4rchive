export const MAX_CAPSULE_UPLOAD_BYTES = 25 * 1024 * 1024;

const CAPSULE_FILE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf"
]);

export function getCapsuleFileError(file) {
  if (!file) return "Choose a file to upload";
  if (file.size > MAX_CAPSULE_UPLOAD_BYTES) return "File must be 25 MB or smaller";
  if (!CAPSULE_FILE_TYPES.has(file.type)) return "Choose a JPG, PNG, GIF, WEBP, or PDF file";
  return null;
}
