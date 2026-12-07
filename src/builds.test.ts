import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  Category, ObjectInfo, Platform, archive_prefix, archived_nightlies, build_to_json,
  compare_listing_entries, compat_filename, compat_listing_entries,
  compat_platform, find_compat_build, is_category, is_platform, latest_filename,
  merge_builds, new_layout_builds, old_compat_dir, old_style_filename,
  parse_new_filename, sort_builds,
} from './builds';

function obj(name: string, extra: Partial<ObjectInfo> = {}): ObjectInfo {
  const created_ms = Date.UTC(2026, 11, 7, 6, 30, 0);
  return { name, size: 1000, created_ms, mtime_ms: created_ms, ...extra };
}

describe('category and platform', () => {
  it('recognizes known values only', () => {
    assert.ok(is_category('nightly'));
    assert.ok(is_category('ci'));
    assert.ok(is_category('release'));
    assert.ok(!is_category('latest'));
    assert.ok(!is_category('nightly-experimental'));
    assert.ok(is_platform('windows-x64'));
    assert.ok(is_platform('macos-arm64'));
    assert.ok(!is_platform('windows-x86'));
    assert.ok(!is_platform('toString'));
  });

  it('gives latest filenames', () => {
    assert.equal(latest_filename('windows-x64'), 'MMSetup-x64-latest.exe');
    assert.equal(latest_filename('macos-x64'), 'Micro-Manager-x64-latest.dmg');
    assert.equal(latest_filename('macos-arm64'),
      'Micro-Manager-arm64-latest.dmg');
  });
});

describe('parse_new_filename', () => {
  it('parses nightly names', () => {
    assert.deepEqual(
      parse_new_filename('nightly', 'windows-x64',
        'MMSetup-x64-nightly20261207.exe'),
      { id: '20261207', date: '2026-12-07' });
    assert.deepEqual(
      parse_new_filename('nightly', 'macos-x64',
        'Micro-Manager-x64-nightly20261207.dmg'),
      { id: '20261207', date: '2026-12-07' });
    assert.deepEqual(
      parse_new_filename('nightly', 'macos-arm64',
        'Micro-Manager-arm64-nightly20240229.dmg'),
      { id: '20240229', date: '2024-02-29' });
  });

  it('parses CI names', () => {
    assert.deepEqual(
      parse_new_filename('ci', 'windows-x64',
        'MMSetup-x64-ci20261207T060012Z-git241a633.exe'),
      { id: '20261207T060012Z-git241a633', date: '2026-12-07T06:00:12Z' });
  });

  it('parses release names', () => {
    assert.deepEqual(
      parse_new_filename('release', 'macos-arm64',
        'Micro-Manager-arm64-2026.6.0.dmg'),
      { id: '2026.6.0' });
  });

  it('rejects non-conforming names', () => {
    const bad: [Category, Platform, string][] = [
      ['nightly', 'windows-x64', 'MMSetup-arm64-nightly20261207.exe'],
      ['nightly', 'macos-x64', 'Micro-Manager-arm64-nightly20261207.dmg'],
      ['nightly', 'windows-x64', 'MMSetup-x64-nightly20261207.dmg'],
      ['nightly', 'macos-x64', 'MMSetup-x64-nightly20261207.dmg'],
      ['nightly', 'windows-x64', 'MMSetup-x64-latest.exe'],
      ['nightly', 'windows-x64', 'MMSetup-x64-nightly20260230.exe'],
      ['nightly', 'windows-x64', 'MMSetup-x64-nightly20261207x.exe'],
      ['nightly', 'windows-x64', 'MMSetup-x64-nightly20261207.exe.bak'],
      ['nightly', 'windows-x64', 'MMSetup-x64-2026.6.0.exe'],
      ['ci', 'windows-x64', 'MMSetup-x64-ci20261207T250012Z-git241a633.exe'],
      ['ci', 'windows-x64', 'MMSetup-x64-ci20261207T060012Z-gitXYZ.exe'],
      ['ci', 'windows-x64', 'MMSetup-x64-nightly20261207.exe'],
      ['release', 'windows-x64', 'MMSetup-x64-2026.6.exe'],
      ['release', 'windows-x64', 'MMSetup-x64-nightly20261207.exe'],
    ];
    for (const [category, platform, filename] of bad) {
      assert.equal(parse_new_filename(category, platform, filename),
        null, filename);
    }
  });
});

describe('new_layout_builds', () => {
  it('builds entries and skips unparseable objects', () => {
    const builds = new_layout_builds('nightly', 'windows-x64', [
      obj('micro-manager/windows-x64/MMSetup-x64-nightly20261207.exe',
        { md5_base64: 'XrY7u+Ae7tCTyyK7j1rNww==' }),
      obj('micro-manager/windows-x64/junk.exe'),
      obj('micro-manager/windows-x64/sub/MMSetup-x64-nightly20261206.exe'),
    ]);
    assert.equal(builds.length, 1);
    assert.equal(builds[0].id, '20261207');
    assert.equal(builds[0].filename, 'MMSetup-x64-nightly20261207.exe');
    assert.equal(builds[0].object_name,
      'micro-manager/windows-x64/MMSetup-x64-nightly20261207.exe');
    assert.equal(builds[0].md5_hex, '5eb63bbbe01eeed093cb22bb8f5acdc3');
    assert.equal(builds[0].archived, false);
  });

  it('uses upload time as release date', () => {
    const builds = new_layout_builds('release', 'macos-x64', [
      obj('micro-manager/macos-x64/Micro-Manager-x64-2026.6.0.dmg'),
    ]);
    assert.equal(builds[0].date, '2026-12-07T06:30:00Z');
  });
});

describe('archived_nightlies', () => {
  it('maps 64-bit Windows builds only', () => {
    const builds = archived_nightlies('windows-x64', [
      obj('2.0/Windows/MMSetup_64bit_2.0.3_20261206.exe'),
      obj('2.0/Windows/MMSetup_32bit_2.0.1_20200101.exe'),
      obj('2.0/Windows/README.txt'),
    ]);
    assert.equal(builds.length, 1);
    assert.equal(builds[0].id, '20261206');
    assert.equal(builds[0].date, '2026-12-06');
    assert.equal(builds[0].filename, 'MMSetup-x64-nightly20261206.exe');
    assert.equal(builds[0].object_name,
      '2.0/Windows/MMSetup_64bit_2.0.3_20261206.exe');
    assert.equal(builds[0].archived, true);
  });

  it('keeps the highest version for a duplicate date', () => {
    const builds = archived_nightlies('macos-x64', [
      obj('2.0/Mac/Micro-Manager-2.0.1-20210713.dmg', { size: 1 }),
      obj('2.0/Mac/Micro-Manager-2.0.0-20210713.dmg', { size: 0 }),
      obj('2.0/Mac/Micro-Manager-2.0.10-20210714.dmg', { size: 10 }),
      obj('2.0/Mac/Micro-Manager-2.0.9-20210714.dmg', { size: 9 }),
    ]);
    const by_id = new Map(builds.map(b => [b.id, b]));
    assert.equal(builds.length, 2);
    assert.equal(by_id.get('20210713')!.size, 1);
    assert.equal(by_id.get('20210714')!.size, 10);
    assert.equal(by_id.get('20210713')!.filename,
      'Micro-Manager-x64-nightly20210713.dmg');
  });

  it('uses valelab4-mtime as upload time', () => {
    const builds = archived_nightlies('macos-x64', [
      obj('2.0/Mac/Micro-Manager-2.0.1-20210713.dmg',
        { mtime_ms: 1626200000000 }),
    ]);
    assert.equal(builds[0].uploaded_ms, 1626200000000);
  });

  it('has no archive for arm64', () => {
    assert.equal(archive_prefix('macos-arm64'), null);
    assert.deepEqual(archived_nightlies('macos-arm64', [
      obj('2.0/Mac/Micro-Manager-2.0.1-20210713.dmg'),
    ]), []);
  });
});

describe('merge_builds and sort_builds', () => {
  it('prefers new layout and sorts newest first', () => {
    const new_builds = new_layout_builds('nightly', 'windows-x64', [
      obj('micro-manager/windows-x64/MMSetup-x64-nightly20261206.exe'),
      obj('micro-manager/windows-x64/MMSetup-x64-nightly20261208.exe'),
    ]);
    const archived = archived_nightlies('windows-x64', [
      obj('2.0/Windows/MMSetup_64bit_2.0.3_20261205.exe'),
      obj('2.0/Windows/MMSetup_64bit_2.0.3_20261206.exe'),
      obj('2.0/Windows/MMSetup_64bit_2.0.3_20261207.exe'),
    ]);
    const builds = sort_builds(merge_builds(new_builds, archived));
    assert.deepEqual(builds.map(b => [b.id, b.archived]), [
      ['20261208', false],
      ['20261207', true],
      ['20261206', false],
      ['20261205', true],
    ]);
  });

  it('sorts CI builds by timestamp', () => {
    const builds = sort_builds(new_layout_builds('ci', 'macos-x64', [
      obj('micro-manager/macos-x64/Micro-Manager-x64-ci20261207T060012Z-gitaaaa.dmg'),
      obj('micro-manager/macos-x64/Micro-Manager-x64-ci20261207T180000Z-gitbbbb.dmg'),
      obj('micro-manager/macos-x64/Micro-Manager-x64-ci20261206T230000Z-gitcccc.dmg'),
    ]));
    assert.deepEqual(builds.map(b => b.id), [
      '20261207T180000Z-gitbbbb',
      '20261207T060012Z-gitaaaa',
      '20261206T230000Z-gitcccc',
    ]);
  });
});

describe('build_to_json', () => {
  it('produces the index.json entry', () => {
    const [build] = new_layout_builds('nightly', 'windows-x64', [
      obj('micro-manager/windows-x64/MMSetup-x64-nightly20261207.exe',
        { size: 123456789, md5_base64: 'XrY7u+Ae7tCTyyK7j1rNww==' }),
    ]);
    assert.deepEqual(build_to_json('nightly', 'windows-x64', build), {
      id: '20261207',
      date: '2026-12-07',
      filename: 'MMSetup-x64-nightly20261207.exe',
      url: 'https://download.micro-manager.org/micro-manager/nightly/windows-x64/MMSetup-x64-nightly20261207.exe',
      size: 123456789,
      md5: '5eb63bbbe01eeed093cb22bb8f5acdc3',
      uploaded: '2026-12-07T06:30:00Z',
    });
  });

  it('omits md5 when absent', () => {
    const [build] = new_layout_builds('nightly', 'windows-x64', [
      obj('micro-manager/windows-x64/MMSetup-x64-nightly20261207.exe'),
    ]);
    const json = JSON.parse(JSON.stringify(
      build_to_json('nightly', 'windows-x64', build)));
    assert.ok(!('md5' in json));
  });
});

describe('compat names', () => {
  it('gives old-style directories and filenames', () => {
    assert.equal(old_compat_dir('windows-x64'), '2.0/Windows');
    assert.equal(old_compat_dir('macos-x64'), '2.0/Mac');
    assert.equal(old_compat_dir('macos-arm64'), null);
    assert.equal(old_style_filename('windows-x64', '20261207'),
      'MMSetup_64bit_2.0.3_20261207.exe');
    assert.equal(old_style_filename('macos-x64', '20261207'),
      'Micro-Manager-2.0.3-20261207.dmg');
    assert.equal(old_style_filename('macos-arm64', '20261207'), null);
  });
});

describe('compat layer', () => {
  const archive = [
    obj('2.0/Windows/MMSetup_64bit_2.0.3_20261205.exe', { mtime_ms: 5 }),
    obj('2.0/Windows/MMSetup_64bit_2.0.3_20261206.exe', { mtime_ms: 6 }),
    obj('2.0/Windows/MMSetup_32bit_2.0.1_20200101.exe', { mtime_ms: 1 }),
  ];
  const new_objects = [
    obj('micro-manager/windows-x64/MMSetup-x64-nightly20261206.exe',
      { mtime_ms: 16, size: 2 }),
    obj('micro-manager/windows-x64/MMSetup-x64-nightly20261208.exe',
      { mtime_ms: 18, size: 3 }),
  ];
  const builds = sort_builds(merge_builds(
    new_layout_builds('nightly', 'windows-x64', new_objects),
    archived_nightlies('windows-x64', archive)));

  it('maps old directories to platforms', () => {
    assert.equal(compat_platform('Windows'), 'windows-x64');
    assert.equal(compat_platform('Mac'), 'macos-x64');
    assert.equal(compat_platform('Linux'), null);
  });

  it('lists archive objects plus synthesized names', () => {
    const entries = compat_listing_entries('windows-x64', archive, builds);
    assert.deepEqual(entries.map(e => [e.name, e.size]), [
      ['2.0/Windows/MMSetup_64bit_2.0.3_20261208.exe', 3],
      ['2.0/Windows/MMSetup_64bit_2.0.3_20261206.exe', 2],
      ['2.0/Windows/MMSetup_64bit_2.0.3_20261205.exe', 1000],
      ['2.0/Windows/MMSetup_32bit_2.0.1_20200101.exe', 1000],
    ]);
  });

  it('finds new-layout builds by old-style name only', () => {
    assert.equal(find_compat_build('windows-x64', builds,
      'MMSetup_64bit_2.0.3_20261208.exe')?.object_name,
      'micro-manager/windows-x64/MMSetup-x64-nightly20261208.exe');
    assert.equal(find_compat_build('windows-x64', builds,
      'MMSetup_64bit_2.0.3_20261205.exe'), undefined);
    assert.equal(find_compat_build('windows-x64', builds,
      'MMSetup-x64-nightly20261208.exe'), undefined);
  });

  it('names the latest build in old style', () => {
    assert.equal(compat_filename('windows-x64', builds[0]),
      'MMSetup_64bit_2.0.3_20261208.exe');
    const archived_only = sort_builds(archived_nightlies('macos-x64', [
      obj('2.0/Mac/Micro-Manager-2.0.1-20210713.dmg'),
      obj('2.0/Mac/Micro-Manager-2.0.0-20210713.dmg'),
      obj('2.0/Mac/Micro-Manager-2.0.0-20210712.dmg'),
    ]));
    assert.equal(compat_filename('macos-x64', archived_only[0]),
      'Micro-Manager-2.0.1-20210713.dmg');
  });
});

describe('compare_listing_entries', () => {
  it('sorts newest first, then by name descending', () => {
    const entries = [
      { name: 'a', size: 0, date: 1 },
      { name: 'b', size: 0, date: 2 },
      { name: 'c', size: 0, date: 1 },
    ].sort(compare_listing_entries);
    assert.deepEqual(entries.map(e => e.name), ['b', 'c', 'a']);
  });
});
