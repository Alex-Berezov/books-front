/**
 * WP-9 — private rights file storage (report PDF, source edition file, evidence archive copy).
 *
 * These files never go through `MediaAsset` and have no public URL: `POST` returns only a
 * descriptor (storage key + server-side sha256), and the bytes are readable exclusively via the
 * admin `GET` endpoints below, under the Admin / ContentManager roles.
 *
 * Two consequences for the client:
 *
 * 1. Uploads are plain multipart with the form field `file` — there is no presign flow.
 * 2. Downloads cannot be a bare `<a href>`: the endpoint needs the bearer token, so the bytes
 *    are fetched, wrapped into an object URL and handed to the browser as a save dialog.
 */

import { downloadAuthFile, httpPatchAuth, httpPostAuth, httpGetAuth } from '@/lib/http-client';
import type {
  RightsFileDescriptor,
  RightsFileLimits,
  SupersedeRightsEvidenceResponse,
} from '@/types/api-schema';

/**
 * The only form field: the backend `FormFileInterceptor('file', …, RIGHTS_UPLOAD_FIELDS)`
 * allows 0 text fields and answers 400 to any extra one (`LEGACY-482`).
 */
const UPLOAD_FIELD = 'file';

const toFormData = (file: File): FormData => {
  const formData = new FormData();
  formData.append(UPLOAD_FIELD, file);
  return formData;
};

export const getRightsFileLimits = (): Promise<RightsFileLimits> =>
  httpGetAuth<RightsFileLimits>('/admin/rights/files/limits', { requireAuth: true });

export const uploadRightsReportPdf = (
  importId: string,
  file: File
): Promise<RightsFileDescriptor> =>
  httpPostAuth<RightsFileDescriptor>(
    `/admin/rights/review-imports/${importId}/report-pdf`,
    toFormData(file),
    { requireAuth: true }
  );

export const uploadRightsSourceFile = (
  profileId: string,
  file: File
): Promise<RightsFileDescriptor> =>
  httpPostAuth<RightsFileDescriptor>(
    `/admin/rights/profiles/${profileId}/source-file`,
    toFormData(file),
    { requireAuth: true }
  );

export const uploadRightsEvidenceArchiveCopy = (
  evidenceId: string,
  file: File
): Promise<RightsFileDescriptor> =>
  httpPostAuth<RightsFileDescriptor>(
    `/admin/rights/evidence/${evidenceId}/archive-copy`,
    toFormData(file),
    { requireAuth: true }
  );

export const supersedeRightsEvidence = (
  evidenceId: string,
  supersededById: string
): Promise<SupersedeRightsEvidenceResponse> =>
  httpPatchAuth<SupersedeRightsEvidenceResponse>(
    `/admin/rights/evidence/${evidenceId}/supersede`,
    { supersededById },
    { requireAuth: true }
  );

/**
 * Downloads a private rights file and saves it locally (`downloadAuthFile`).
 *
 * Errors keep the backend `code` (`REPORT_PDF_NOT_UPLOADED`, `RIGHTS_FILE_OBJECT_MISSING`, …)
 * so the UI can translate them instead of showing "Failed to fetch".
 */
export const downloadRightsFile = (endpoint: string, fallbackName: string): Promise<void> =>
  downloadAuthFile(endpoint, fallbackName, 'Не удалось скачать файл.');

export const downloadRightsReportPdf = (importId: string): Promise<void> =>
  downloadRightsFile(
    `/admin/rights/review-imports/${importId}/report-pdf`,
    `rights-report-${importId}.pdf`
  );

export const downloadRightsSourceFile = (profileId: string): Promise<void> =>
  downloadRightsFile(`/admin/rights/profiles/${profileId}/source-file`, `source-${profileId}.bin`);

export const downloadRightsEvidenceArchiveCopy = (evidenceId: string): Promise<void> =>
  downloadRightsFile(
    `/admin/rights/evidence/${evidenceId}/archive-copy`,
    `evidence-${evidenceId}.bin`
  );
