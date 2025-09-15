const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');

const publicDir = path.join(__dirname, '..', 'frontend');
const port = process.env.PORT || 8080;
const httpsPort = process.env.HTTPS_PORT || 8443;

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

const requestHandler = (req, res) => {
  let urlPath = req.url === '/' ? '/index.html' : req.url;
  const filePath = path.join(publicDir, urlPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = mimeTypes[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  });
};

function startServers() {
  // HTTP server
  const httpServer = http.createServer(requestHandler);
  httpServer.listen(port, () => {
    console.log(`HTTP server running at http://localhost:${port}`);
  });

  // Optional HTTPS server for PWA
  if (process.argv.includes('--https')) {
    try {
      const key = fs.readFileSync(path.join(__dirname, 'server.key'));
      const cert = fs.readFileSync(path.join(__dirname, 'server.cert'));
      const httpsServer = https.createServer({ key, cert }, requestHandler);
      httpsServer.listen(httpsPort, () => {
        console.log(`HTTPS server running at https://localhost:${httpsPort}`);
      });
    } catch (e) {
      console.error('Failed to start HTTPS server:', e.message);
      console.log('Continuing with HTTP only...');
    }
  } else {
    console.log('Run with --https to enable HTTPS for PWA support');
  }
}

startServers();
