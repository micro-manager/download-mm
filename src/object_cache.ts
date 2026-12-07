import { Storage, File } from '@google-cloud/storage';
import { ObjectInfo } from './builds';

export function to_object_info(file: File): ObjectInfo {
  const md = file.metadata;
  const created_ms = Date.parse(md.timeCreated!);
  const custom = md.metadata;
  const mtime_ms = custom && 'valelab4-mtime' in custom ?
    1000 * parseInt(String(custom['valelab4-mtime'])) : created_ms;
  return {
    name: file.name,
    size: Number(md.size),
    md5_base64: md.md5Hash,
    created_ms,
    mtime_ms,
  };
}

export class ObjectCache {
  private storage: Storage;
  private ttl_ms: number;
  private entries =
    new Map<string, { expires: number; promise: Promise<ObjectInfo[]> }>();

  constructor(storage: Storage, ttl_ms = 120_000) {
    this.storage = storage;
    this.ttl_ms = ttl_ms;
  }

  list(bucket_name: string, prefix: string): Promise<ObjectInfo[]> {
    const key = `${bucket_name}/${prefix}`;
    const now = Date.now();
    const entry = this.entries.get(key);
    if (entry && entry.expires > now) {
      return entry.promise;
    }
    const promise = this.storage.bucket(bucket_name).getFiles({ prefix }).
      then(([files]) => files.
        filter(file => !file.name.endsWith('/')).
        map(to_object_info));
    this.entries.set(key, { expires: now + this.ttl_ms, promise });
    promise.catch(() => {
      if (this.entries.get(key)?.promise === promise) {
        this.entries.delete(key);
      }
    });
    return promise;
  }
}
