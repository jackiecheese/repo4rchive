import { getCapsuleFileError, MAX_CAPSULE_UPLOAD_BYTES } from "./capsuleValidation";

describe("capsule upload validation", () => {
  test("accepts supported image and PDF types up to 25 MB", () => {
    ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"].forEach((type) => {
      expect(getCapsuleFileError({ type, size: MAX_CAPSULE_UPLOAD_BYTES })).toBeNull();
    });
  });

  test("rejects files above 25 MB", () => {
    expect(getCapsuleFileError({ type: "image/jpeg", size: MAX_CAPSULE_UPLOAD_BYTES + 1 })).toMatch(/25 MB/);
  });

  test("rejects unsupported formats and missing files", () => {
    expect(getCapsuleFileError({ type: "application/msword", size: 10 })).toMatch(/JPG, PNG/);
    expect(getCapsuleFileError(null)).toMatch(/Choose a file/);
  });
});
