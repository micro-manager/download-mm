export const CATEGORIES = ['nightly', 'ci', 'release'] as const;
export type Category = typeof CATEGORIES[number];

export function is_category(s: string): s is Category {
  return (CATEGORIES as readonly string[]).includes(s);
}

export function bucket_name(category: string) {
  return `${category}.artifacts.locimmbuild.org`;
}

interface PlatformInfo {
  stem: 'MMSetup' | 'Micro-Manager';
  arch: 'x64' | 'arm64';
  ext: 'exe' | 'dmg';
}

export const PLATFORMS = {
  'windows-x64': { stem: 'MMSetup', arch: 'x64', ext: 'exe' },
  'macos-x64': { stem: 'Micro-Manager', arch: 'x64', ext: 'dmg' },
  'macos-arm64': { stem: 'Micro-Manager', arch: 'arm64', ext: 'dmg' },
} as const satisfies Record<string, PlatformInfo>;
export type Platform = keyof typeof PLATFORMS;

export function is_platform(s: string): s is Platform {
  return Object.prototype.hasOwnProperty.call(PLATFORMS, s);
}

export function new_filename(platform: Platform, artifact_id: string) {
  const p = PLATFORMS[platform];
  return `${p.stem}-${p.arch}-${artifact_id}.${p.ext}`;
}

export function latest_filename(platform: Platform) {
  return new_filename(platform, 'latest');
}

export function new_object_prefix(platform: Platform) {
  return `micro-manager/${platform}/`;
}

export const PUBLIC_BASE_URL = 'https://download.micro-manager.org';

export interface ObjectInfo {
  name: string;
  size: number;
  md5_base64?: string;
  created_ms: number;
  mtime_ms: number; // valelab4-mtime if present, else created_ms
}

export interface Build {
  id: string;
  date: string;
  filename: string;
  object_name: string;
  size: number;
  md5_hex?: string;
  uploaded_ms: number;
  archived: boolean;
}

export function iso_utc(ms: number) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function valid_ymd(y: string, m: string, d: string) {
  const t = Date.UTC(+y, +m - 1, +d);
  return `${y}-${m}-${d}` === new Date(t).toISOString().slice(0, 10);
}

function valid_hms(h: string, mi: string, s: string) {
  return +h < 24 && +mi < 60 && +s < 60;
}

// Returns null for names that do not follow the scheme for the category and
// platform. For release builds, date is left for the caller to fill in.
export function parse_new_filename(category: Category, platform: Platform,
  filename: string): { id: string; date?: string } | null {
  const p = PLATFORMS[platform];
  const m = new RegExp(`^${p.stem}-${p.arch}-(.+)\\.${p.ext}$`).exec(filename);
  if (!m) {
    return null;
  }
  const artifact_id = m[1];
  if (category === 'nightly') {
    const n = /^nightly((\d{4})(\d{2})(\d{2}))$/.exec(artifact_id);
    if (!n || !valid_ymd(n[2], n[3], n[4])) {
      return null;
    }
    return { id: n[1], date: `${n[2]}-${n[3]}-${n[4]}` };
  }
  if (category === 'ci') {
    const c = /^ci((\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-git[0-9a-f]+)$/.
      exec(artifact_id);
    if (!c || !valid_ymd(c[2], c[3], c[4]) || !valid_hms(c[5], c[6], c[7])) {
      return null;
    }
    return {
      id: c[1],
      date: `${c[2]}-${c[3]}-${c[4]}T${c[5]}:${c[6]}:${c[7]}Z`,
    };
  }
  if (/^\d+\.\d+\.\d+$/.test(artifact_id)) {
    return { id: artifact_id };
  }
  return null;
}

function md5_hex(md5_base64?: string) {
  return md5_base64 ? Buffer.from(md5_base64, 'base64').toString('hex') :
    undefined;
}

export function new_layout_builds(category: Category, platform: Platform,
  objects: ObjectInfo[]): Build[] {
  const prefix = new_object_prefix(platform);
  const builds: Build[] = [];
  for (const obj of objects) {
    if (!obj.name.startsWith(prefix)) {
      continue;
    }
    const filename = obj.name.slice(prefix.length);
    const parsed = parse_new_filename(category, platform, filename);
    if (!parsed) {
      continue;
    }
    builds.push({
      id: parsed.id,
      date: parsed.date ?? iso_utc(obj.mtime_ms),
      filename,
      object_name: obj.name,
      size: obj.size,
      md5_hex: md5_hex(obj.md5_base64),
      uploaded_ms: obj.mtime_ms,
      archived: false,
    });
  }
  return builds;
}

interface ArchiveInfo {
  dir: string;
  pattern: RegExp; // Groups: version, yyyymmdd
  old_style_filename: (yyyymmdd: string) => string;
}

const ARCHIVES: Partial<Record<Platform, ArchiveInfo>> = {
  'windows-x64': {
    dir: '2.0/Windows',
    pattern: /^2\.0\/Windows\/MMSetup_64bit_(\d+\.\d+\.\d+)_(\d{8})\.exe$/,
    old_style_filename: d => `MMSetup_64bit_2.0.3_${d}.exe`,
  },
  'macos-x64': {
    dir: '2.0/Mac',
    pattern: /^2\.0\/Mac\/Micro-Manager-(\d+\.\d+\.\d+)-(\d{8})\.dmg$/,
    old_style_filename: d => `Micro-Manager-2.0.3-${d}.dmg`,
  },
};

export function archive_prefix(platform: Platform) {
  const a = ARCHIVES[platform];
  return a ? `${a.dir}/` : null;
}

function compare_versions(a: string, b: string) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) {
      return d;
    }
  }
  return 0;
}

export function archived_nightlies(platform: Platform,
  objects: ObjectInfo[]): Build[] {
  const a = ARCHIVES[platform];
  if (!a) {
    return [];
  }
  const by_date = new Map<string, { version: string; build: Build }>();
  for (const obj of objects) {
    const m = a.pattern.exec(obj.name);
    if (!m) {
      continue;
    }
    const [, version, d] = m;
    const y = d.slice(0, 4), mo = d.slice(4, 6), dd = d.slice(6, 8);
    if (!valid_ymd(y, mo, dd)) {
      continue;
    }
    const prev = by_date.get(d);
    if (prev && compare_versions(prev.version, version) >= 0) {
      continue;
    }
    by_date.set(d, {
      version,
      build: {
        id: d,
        date: `${y}-${mo}-${dd}`,
        filename: new_filename(platform, `nightly${d}`),
        object_name: obj.name,
        size: obj.size,
        md5_hex: md5_hex(obj.md5_base64),
        uploaded_ms: obj.mtime_ms,
        archived: true,
      },
    });
  }
  return [...by_date.values()].map(v => v.build);
}

export function merge_builds(new_builds: Build[], archived: Build[]): Build[] {
  const ids = new Set(new_builds.map(b => b.id));
  return [...new_builds, ...archived.filter(b => !ids.has(b.id))];
}

// Newest first. Dates of a given category share one format, so they sort
// lexically.
export function sort_builds(builds: Build[]): Build[] {
  const desc = (a: string, b: string) => +(a < b) - +(a > b);
  return [...builds].sort((a, b) =>
    desc(a.date, b.date) || desc(a.filename, b.filename));
}

export function build_to_json(category: Category, platform: Platform,
  build: Build) {
  return {
    id: build.id,
    date: build.date,
    filename: build.filename,
    url: `${PUBLIC_BASE_URL}/micro-manager/${category}/${platform}/${build.filename}`,
    size: build.size,
    md5: build.md5_hex,
    uploaded: iso_utc(build.uploaded_ms),
  };
}

export function old_compat_dir(platform: Platform) {
  return ARCHIVES[platform]?.dir ?? null;
}

export function old_style_filename(platform: Platform, yyyymmdd: string) {
  return ARCHIVES[platform]?.old_style_filename(yyyymmdd) ?? null;
}

// Old-style name under which a merged nightly is visible in the compat layer:
// the real object basename if archived, else a synthesized 2.0.3 name.
export function compat_filename(platform: Platform, build: Build) {
  return build.archived ? build.object_name.split('/').pop()! :
    old_style_filename(platform, build.id);
}

export function compat_platform(dir: string): Platform | null {
  for (const platform of Object.keys(ARCHIVES) as Platform[]) {
    if (ARCHIVES[platform]!.dir === `2.0/${dir}`) {
      return platform;
    }
  }
  return null;
}

// All archive objects plus synthesized entries for new-layout nightlies. A
// synthesized name may coincide with an archive object; the new build wins.
export function compat_listing_entries(platform: Platform,
  archive_objects: ObjectInfo[], builds: Build[]): ListingEntry[] {
  const dir = old_compat_dir(platform)!;
  const synthesized = builds.filter(b => !b.archived).map(b => ({
    name: `${dir}/${old_style_filename(platform, b.id)}`,
    size: b.size,
    date: b.uploaded_ms,
  }));
  const names = new Set(synthesized.map(e => e.name));
  return [
    ...archive_objects.filter(o => !names.has(o.name)).
      map(o => ({ name: o.name, size: o.size, date: o.mtime_ms })),
    ...synthesized,
  ].sort(compare_listing_entries);
}

// A new-layout nightly requested by its synthesized old-style name.
export function find_compat_build(platform: Platform, builds: Build[],
  filename: string) {
  return builds.find(b =>
    !b.archived && old_style_filename(platform, b.id) === filename);
}

export interface ListingEntry {
  name: string;
  size: number;
  date: number; // ms since epoch
}

// For the old-style listings: newest first, ties broken by name (descending).
export function compare_listing_entries(a: ListingEntry, b: ListingEntry) {
  const r = +(a.date < b.date) - +(a.date > b.date);
  if (r == 0) {
    return +(a.name < b.name) - +(a.name > b.name);
  }
  return r;
}
