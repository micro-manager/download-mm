// Serves new-layout nightlies under old-style names and URLs, for released
// versions of pymmcore-plus that scrape /nightly/2.0/{Windows,Mac}/ and use the
// old latest URLs.

import express = require('express');
import { Storage } from '@google-cloud/storage';

import {
  Platform, archive_prefix, bucket_name, compat_filename,
  compat_listing_entries, compat_platform, find_compat_build, old_compat_dir,
} from './builds';
import { get_builds } from './build_list';
import { ObjectCache } from './object_cache';
import redirect_to_signed_url = require('./signed_url');

// To be mounted at /nightly/2.0, before the generic nightly router.
export function compat_router(storage: Storage, cache: ObjectCache) {
  const router = express.Router({ strict: true });
  const bucket = storage.bucket(bucket_name('nightly'));

  router.get('/:dir/', async (req, res, next) => {
    const dir = req.params.dir;
    const platform = compat_platform(dir);
    if (!platform) {
      return next();
    }
    const [archive_objects, builds] = await Promise.all([
      cache.list(bucket_name('nightly'), archive_prefix(platform)!),
      get_builds(cache, 'nightly', platform),
    ]);
    res.render('directory', {
      version: '2.0',
      platform: dir,
      buildtype: 'nightly',
      files: compat_listing_entries(platform, archive_objects, builds),
      link_prefix: `/nightly/2.0/${dir}/`,
    });
  });

  router.get('/:dir/:filename', async (req, res, next) => {
    const { dir, filename } = req.params;
    const platform = compat_platform(dir);
    if (!platform) {
      return next();
    }
    const builds = await get_builds(cache, 'nightly', platform);
    const build = find_compat_build(platform, builds, filename);
    // Old pymmcore-plus derives the Windows install directory from the
    // Content-Disposition filename, so it must be the old-style name.
    if (!build ||
      !await redirect_to_signed_url(res, bucket.file(build.object_name), filename)) {
      return next();
    }
  });

  return router;
}

export function compat_latest(cache: ObjectCache, platform: Platform) {
  return async (req: express.Request, res: express.Response,
    next: express.NextFunction) => {
    const [newest] = await get_builds(cache, 'nightly', platform);
    if (!newest) {
      return next();
    }
    res.redirect(
      `/nightly/${old_compat_dir(platform)}/${compat_filename(platform, newest)}`);
  };
}
