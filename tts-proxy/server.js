const http = require('http');
const handler = require('./api/tts.js');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  handler(req, res);
});

server.listen(PORT, () => {
  console.log(`[tts-proxy] Edge Neural TTS server running at http://localhost:${PORT}/api/tts`);
  console.log(`Example GET:  http://localhost:${PORT}/api/tts?text=${encodeURIComponent('أهلاً بيك يا هندسة، إلكترونوفا معاك!')}`);
  console.log(`Example POST: curl -X POST http://localhost:${PORT}/api/tts -H "Content-Type: application/json" -d '{"text":"منوّر يا فندم"}' --output speech.mp3`);
});
