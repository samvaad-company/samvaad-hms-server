/**
 * Where a report file lives in Firebase Storage. Shared by the browser (which uploads) and the server (which checks the link it is
 * given), and mirrored by storage.rules: each uploader has a folder of their own, which nobody else can read or write through Firebase.
 *
 *   reports/v2/{uploader's user id}/{lab|radiology}/{test id}/{time}-{file name}
 */
export type ReportKind = "lab" | "radiology";

export const reportFolder = (uploaderId: string | number, kind: ReportKind, testId: number): string => `reports/v2/${uploaderId}/${kind}/${testId}/`;

/** A name that is safe as a Storage path segment; the time keeps a second upload from landing on the first. */
export const reportObjectPath = (uploaderId: string | number, kind: ReportKind, testId: number, fileName: string): string =>
  `${reportFolder(uploaderId, kind, testId)}${Date.now().toString(36)}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
