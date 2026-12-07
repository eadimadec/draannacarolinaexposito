// Sobe o Parse Server local, roda o roteiro de testes e derruba tudo.
const { spawn } = require('child_process');
const path = require('path');

const server = spawn(process.execPath, [path.join(__dirname, 'server.js')], { stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', (chunk) => {
  if (!chunk.toString().includes('PARSE_READY')) return;
  const tests = spawn(process.execPath, [path.join(__dirname, 'e2e.js')], { stdio: 'inherit' });
  tests.on('exit', (code) => {
    server.kill();
    process.exit(code);
  });
});
