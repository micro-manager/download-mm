import express = require('express');
import helmet from 'helmet';
import { Storage } from '@google-cloud/storage';

import bucket_router = require('./bucket_router');
import micro_manager_router = require('./micro_manager_router');
import redirect_latest = require('./redirect_latest');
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

['ci', 'nightly', 'release', 'nightly-experimental'].
  forEach(category => {
    const prefix = `/${category}`;
    const bucket_name = `${category}.artifacts.locimmbuild.org`;
    app.use(prefix, bucket_router(prefix, storage, bucket_name));
  });

app.get('/latest/windows/MMSetup_x64_latest.exe',
  redirect_latest(storage, 'nightly.artifacts.locimmbuild.org',
    '/nightly', '2.0/Windows', '_64bit_'));

app.get('/latest/macos/Micro-Manager-x86_64-latest.dmg',
  redirect_latest(storage, 'nightly.artifacts.locimmbuild.org',
    '/nightly', '2.0/Mac', ''));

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
