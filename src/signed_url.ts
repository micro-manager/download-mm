import express = require('express');
import { File, GetSignedUrlConfig } from '@google-cloud/storage';

const VALID_SECONDS = 3600;

// Returns false (without responding) if the object does not exist.
async function redirect_to_signed_url(res: express.Response, file: File,
  disposition_filename?: string): Promise<boolean> {
  const [exists] = await file.exists();
  if (!exists) {
    return false;
  }
  const config: GetSignedUrlConfig = {
    version: 'v4',
    action: 'read',
    expires: Date.now() + 1000 * VALID_SECONDS,
  };
  if (disposition_filename) {
    config.responseDisposition =
      `attachment; filename="${disposition_filename}"`;
  }
  const [url] = await file.getSignedUrl(config);
  res.redirect(url);
  return true;
}

export = redirect_to_signed_url;
