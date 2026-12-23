import { randomUUID } from 'node:crypto';

import { config } from './config.mjs';
import { getCaller, err } from './lib.mjs';

const ALLOWED = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/gif', 'gif'],
  ['image/webp', 'webp'],
  ['application/pdf', 'pdf'],
  ['text/plain', 'txt'],
  ['text/csv', 'csv'],
  ['application/zip', 'zip']
]);

/**
 * @description Upload an attachment (≤ 2MB) to the app's bucket.
 *
 * Why through a function instead of a direct browser→storage PUT: the
 * base `user` role holds no `storage.object.write`, and we do not want
 * per-user write grants on the bucket for an app every instance user can
 * sign into. The function is the gate — it validates size and content
 * type, stores under attachments/<uuid>/, and returns the public URL.
 */
export default async function handler(request, context) {
  const { storage } = context.bindings;

  const caller = await getCaller(request?.headers);
  if (!caller) return err(401, 'Unauthorized');

  const { fileName, contentType, dataBase64 } = request?.body ?? {};

  if (typeof contentType !== 'string' || !ALLOWED.has(contentType)) {
    return err(400, `contentType must be one of: ${[...ALLOWED.keys()].join(', ')}`);
  }
  if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
    return err(400, "Missing 'dataBase64'");
  }

  // Approximate decoded size from base64 length (3 bytes per 4 chars).
  const approxBytes = Math.floor((dataBase64.length * 3) / 4);
  if (approxBytes > config.maxAttachmentBytes) {
    return err(413, 'Attachment exceeds the 2MB limit');
  }

  const ext = ALLOWED.get(contentType);
  const safeName =
    typeof fileName === 'string' && fileName.trim()
      ? fileName.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 80)
      : `attachment.${ext}`;
  const key = `attachments/${randomUUID()}/${safeName}`;

  try {
    await storage.putObject(config.attachmentBucket, key, dataBase64, 'base64');
  } catch (error) {
    console.error('Failed to store attachment:', error?.message ?? error);
    return err(500, 'Failed to store attachment');
  }

  return {
    statusCode: 200,
    body: {
      key,
      name: safeName,
      contentType,
      url: `${config.apiBaseUrl}/storage/buckets/${config.attachmentBucket}/objects/${key.split('/').map(encodeURIComponent).join('/')}`
    }
  };
}
