# download-mm

Download server for Micro-Manager installers, served at
<https://download.micro-manager.org>. Express app on Google App Engine; files
are in Google Cloud Storage and downloaded via signed URLs. The root URL
redirects to <https://micro-manager.org/downloads>.

## URLs

| URL | |
|---|---|
| `/micro-manager/{category}/{platform}/` | HTML listing |
| `/micro-manager/{category}/{platform}/index.json` | Machine-readable listing |
| `/micro-manager/{category}/{platform}/{filename}` | Download |
| `/micro-manager/latest/{platform}/{latest filename}` | Redirects to the newest nightly |

Categories are `nightly`, `ci` and `release`.

| Platform | Filename | Latest filename |
|---|---|---|
| `windows-x64` | `MMSetup-x64-{id}.exe` | `MMSetup-x64-latest.exe` |
| `macos-x64` | `Micro-Manager-x64-{id}.dmg` | `Micro-Manager-x64-latest.dmg` |
| `macos-arm64` | `Micro-Manager-arm64-{id}.dmg` | `Micro-Manager-arm64-latest.dmg` |

`{id}` is `nightlyYYYYMMDD`, `ciYYYYMMDDTHHMMSSZ-git{sha}` (UTC), or `X.Y.Z`
(release).

- CI builds are deleted after 14 days.
- Nightly listings for `windows-x64` and `macos-x64` include the archived
  64-bit 2.0 nightlies, under new-style names, going back to July 13, 2021.
- The `release` (all platforms) and `macos-arm64` (all categories) downloads are
  planned. See legacy URLs below for existing (2021 and older) releases.
- Downloads are served with `Content-Disposition` set to the requested
  filename.

### Legacy URLs

Kept working for existing links and released versions of pymmcore-plus:

- `/{nightly,release}/{version}/{platform}/` (listing) and
  `/{nightly,release}/{version}/{platform}/{filename}` (download), e.g.
  `/nightly/2.0/Windows/`, `/release/1.4/Mac/`.
- `/release/hotfix/{version}/{date}/{platform}/{bits}/{filename}` (download
  only).
- `/latest/windows/MMSetup_x64_latest.exe` and
  `/latest/macos/Micro-Manager-x86_64-latest.dmg`.

Compatibility layer: `/nightly/2.0/Windows/`, `/nightly/2.0/Mac/` and the two
legacy latest URLs also serve x64 nightlies from the new layout, under
synthesized names `MMSetup_64bit_2.0.3_{YYYYMMDD}.exe` and
`Micro-Manager-2.0.3-{YYYYMMDD}.dmg`.

We plan to keep the legacy URLs, but we will likely stop serving new x64
nightlies under the legacy URLs at some point in the future.

## index.json

```json
{
  "builds": [
    {
      "id": "20261207",
      "date": "2026-12-07",
      "filename": "MMSetup-x64-nightly20261207.exe",
      "url": "https://download.micro-manager.org/micro-manager/nightly/windows-x64/MMSetup-x64-nightly20261207.exe",
      "size": 512345678,
      "md5": "5eb63bbbe01eeed093cb22bb8f5acdc3",
      "uploaded": "2026-12-07T06:31:02Z"
    }
  ]
}
```

Builds are listed newest first.

- `id`: `20261207` (nightly), `20261207T060012Z-git241a633` (CI), or
  `2026.6.0` (release).
- `date`: `YYYY-MM-DD` (nightly), `YYYY-MM-DDTHH:MM:SSZ` (CI; build time), or
  the upload time (release).
- `filename`, `url` (absolute), `size` (bytes).
- `md5`: hex digest; may be absent. As always, MD5 checksums are okay for
  checking for successful download but not good for verifying files obtained
  via an untrusted source.
- `uploaded`: upload time, ISO 8601 UTC.
- At some point in the future, we might limit the number of builds returned (in
  which case we will provide a way to fetch the next batch)

## Developer notes

- Buckets: `{nightly,ci,release}.artifacts.locimmbuild.org`. The app only
  reads them.
- Current layout: objects are at `micro-manager/{platform}/{filename}`, i.e.
  the URL path minus `/micro-manager/{category}`. Objects whose names don't
  match the platform's filename pattern are not listed but can still be
  downloaded.
- Archive (old layout, no new objects): `{version}/{platform}/{filename}`
  (e.g. `2.0/Windows/`, `1.4/Mac/`) and `hotfix/...`. The old router serves
  any version prefix starting with a digit.
- The new nightly listings merge in `2.0/Windows/MMSetup_64bit_2.0.N_YYYYMMDD.exe`
  and `2.0/Mac/Micro-Manager-2.0.N-YYYYMMDD.dmg` from the nightly bucket. If
  two archive builds share a date, the higher version is used; a build in the
  new layout takes precedence over an archived one with the same date
  (unlikely).
- Upload time is the custom metadata field `valelab4-mtime` (Unix seconds,
  present on objects migrated from the old server) if present, else the
  object's `timeCreated`.
- `md5` is the object's `md5Hash` (base64 in GCS, converted to hex); composite
  objects have none.
- Bucket listings are cached in memory for 2 minutes. `app.yaml` sets
  `max_instances: 1`, so there is a single cache.
- Signing URLs requires a service account that can sign (the App Engine
  default service account works; user credentials usually don't), so running
  locally is of limited use.

## Development

```sh
npm install
npm test          # compile and run unit tests
npm run build     # compile only
gcloud app deploy --no-promote --version=test   # deploy for testing
gcloud app deploy                               # deploy and promote
```
