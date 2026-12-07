import express = require('express');
import helmet from 'helmet';
import { Storage } from '@google-cloud/storage';

import bucket_router = require('./bucket_router');
import micro_manager_router = require('./micro_manager_router');
import { bucket_name } from './builds';
import { compat_latest, compat_router } from './compat';
import { ObjectCache } from './object_cache';

const storage = new Storage();
const cache = new ObjectCache(storage);

const PORT = Number(process.env.PORT) || 8080;

const app = express();
app.enable('strict routing')
app.set('view engine', 'pug')

app.use(helmet());

const robots_txt = `User-agent: *
Disallow: /
`;

app.use('/micro-manager', micro_manager_router(storage, cache));

app.use('/nightly/2.0', compat_router(storage, cache));

['nightly', 'release', 'nightly-experimental'].
  forEach(category => {
    const prefix = `/${category}`;
    app.use(prefix, bucket_router(prefix, storage, bucket_name(category)));
  });

app.get('/latest/windows/MMSetup_x64_latest.exe',
  compat_latest(cache, 'windows-x64'));

app.get('/latest/macos/Micro-Manager-x86_64-latest.dmg',
  compat_latest(cache, 'macos-x64'));

app.get('/', (req, res) => {
  res.redirect('https://micro-manager.org/downloads');
});

app.get('/robots.txt', (req, res) => {
  res.set('Content-Type', 'text/plain')
  res.send(robots_txt);
});

app.use((req, res, next) => {
  res.status(404).send('404 Not Found');
});

app.listen(PORT, (error) => {
  if (error) {
    throw error;
  }
  console.log(`App listening on port ${PORT}`);
});

export = app;
