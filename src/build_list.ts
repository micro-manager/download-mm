import {
  Build, Category, Platform, archive_prefix, archived_nightlies, bucket_name,
  merge_builds, new_layout_builds, new_object_prefix, sort_builds,
} from './builds';
import { ObjectCache } from './object_cache';

export async function get_builds(cache: ObjectCache, category: Category,
  platform: Platform): Promise<Build[]> {
  const archive = category === 'nightly' ? archive_prefix(platform) : null;
  const [new_objects, archive_objects] = await Promise.all([
    cache.list(bucket_name(category), new_object_prefix(platform)),
    archive ? cache.list(bucket_name('nightly'), archive) : [],
  ]);
  return sort_builds(merge_builds(
    new_layout_builds(category, platform, new_objects),
    archived_nightlies(platform, archive_objects)));
}
