import express = require('express');
import { Storage } from '@google-cloud/storage';

import {
  bucket_name, build_to_json, is_category, is_platform, latest_filename,
  new_object_prefix,
} from './builds';
import { get_builds } from './build_list';
import { ObjectCache } from './object_cache';
import redirect_to_signed_url = require('./signed_url');

function micro_manager_router(storage: Storage, cache: ObjectCache) {
  const router = express.Router({ strict: true });

  router.get('/latest/:platform/:filename', async (req, res, next) => {
    const { platform, filename } = req.params;
    if (!is_platform(platform) || filename !== latest_filename(platform)) {
      return next();
    }
    const [newest] = await get_builds(cache, 'nightly', platform);
    if (!newest) {
      return next();
    }
    res.redirect(`/micro-manager/nightly/${platform}/${newest.filename}`);
  });

  router.get('/:category/:platform', (req, res, next) => {
    const { category, platform } = req.params;
    if (!is_category(category) || !is_platform(platform)) {
      return next();
    }
    res.redirect(`./${platform}/`);
  });

  router.get('/:category/:platform/', async (req, res, next) => {
    const { category, platform } = req.params;
    if (!is_category(category) || !is_platform(platform)) {
      return next();
    }
    const builds = await get_builds(cache, category, platform);
    res.render('builds', { category, platform, builds });
  });

  router.get('/:category/:platform/index.json', async (req, res, next) => {
    const { category, platform } = req.params;
    if (!is_category(category) || !is_platform(platform)) {
      return next();
    }
    const builds = await get_builds(cache, category, platform);
    res.json({ builds: builds.map(b => build_to_json(category, platform, b)) });
  });

  router.get('/:category/:platform/:filename', async (req, res, next) => {
    const { category, platform, filename } = req.params;
    if (!is_category(category) || !is_platform(platform)) {
      return next();
    }
    const bucket = storage.bucket(bucket_name(category));
    const builds = await get_builds(cache, category, platform);
    const build = builds.find(b => b.filename === filename);
    // Objects whose names don't follow the naming scheme are deliberately
    // downloadable even though they are not listed. This also covers objects
    // uploaded since the listing was cached.
    const object_name = build ? build.object_name :
      `${new_object_prefix(platform)}${filename}`;
    if (!await redirect_to_signed_url(res, bucket.file(object_name), filename)) {
      next();
    }
  });

  return router;
}

export = micro_manager_router;
