import express = require('express');
import { Storage } from '@google-cloud/storage';
import { compare_listing_entries } from './builds';
import { to_object_info } from './object_cache';
import redirect_to_signed_url = require('./signed_url');

// Old-layout version prefixes (1.4, 2.0, 2.0.0-beta, 1.3-DeviceKit, ...);
// excludes the new micro-manager/ prefix and hotfix/ (served separately).
const VERSION_PATTERN = /^\d/;

function bucket_router(path_prefix: string, storage: Storage, bucket_name: string) {
  const buildtype = bucket_name.split('.')[0];
  const bucket = storage.bucket(bucket_name);

  const router = express.Router({ strict: true });

  router.get('/:version/:platform', (req, res, next) => {
    if (!VERSION_PATTERN.test(req.params.version)) {
      return next();
    }
    const platform = req.params.platform;
    res.redirect(`./${platform}/`);
  });

  router.get('/:version/:platform/', (req, res, next) => {
    const version = req.params.version;
    const platform = req.params.platform;
    const prefix = `${version}/${platform}/`;

    if (!VERSION_PATTERN.test(version)) {
      return next();
    }

    bucket.getFiles({ prefix: prefix }, (err, files) => {
      if (err) {
        next(err);
      } else if (!files || files.length == 0) {
        next(); // 404
      } else {
        const link_prefix = `${path_prefix}/${prefix}`;

        const leaves = files.
          filter(file => !file.name.endsWith('/')).  // Skip directory object
          map(to_object_info).
          map(info => ({ name: info.name, size: info.size, date: info.mtime_ms })).
          sort(compare_listing_entries);

        res.render('directory', {
          version: version,
          platform: platform,
          buildtype: buildtype,
          files: leaves,
          link_prefix: link_prefix,
        });
      }
    });
  });

  router.get('/hotfix/:version/:date/:platform/:bits/:filename', async (req, res, next) => {
    const version = req.params.version;
    const date = req.params.date;
    const platform = req.params.platform;
    const bits = req.params.bits;
    const filename = req.params.filename;

    const file = bucket.file(`hotfix/${version}/${date}/${platform}/${bits}/${filename}`);
    if (!await redirect_to_signed_url(res, file)) {
      next();
    }
  });

  router.get('/:version/:platform/:filename', async (req, res, next) => {
    const version = req.params.version;
    const platform = req.params.platform;
    const filename = req.params.filename;

    if (!VERSION_PATTERN.test(version)) {
      return next();
    }

    const file = bucket.file(`${version}/${platform}/${filename}`);
    if (!await redirect_to_signed_url(res, file)) {
      next();
    }
  });

  return router;
}

export = bucket_router;
