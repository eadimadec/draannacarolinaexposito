const path = require('path');
const express = require('express');
const { ParseServer } = require('parse-server');
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  const mongo = await MongoMemoryServer.create();
  const server = new ParseServer({
    databaseURI: mongo.getUri('blog'),
    cloud: path.join(__dirname, '..', 'cloud', 'main.js'),
    appId: 'test-app',
    masterKey: 'test-master',
    javascriptKey: 'test-js',
    serverURL: 'http://localhost:1338/parse',
    masterKeyIps: ['127.0.0.1', '::1'],
    logLevel: 'error',
  });
  await server.start();
  const app = express();
  app.use('/parse', server.app);
  app.listen(1338, '127.0.0.1', () => console.log('PARSE_READY'));
})().catch((e) => { console.error('BOOT_FAIL', e); process.exit(1); });
