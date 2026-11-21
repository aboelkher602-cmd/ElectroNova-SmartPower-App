const http = require('http');
const handler = require('./api/tts.js');

async function runLocalTest() {
  console.log('[tts-proxy] Starting local handler verification server...');
  const server = http.createServer((req, res) => handler(req, res));

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  console.log(`[tts-proxy] Verification server listening on port ${port}`);

  try {
    // 1. Test POST with Egyptian Arabic
    console.log('\n[Test 1] Testing POST with Egyptian Arabic (ar-EG-SalmaNeural)...');
    const postPayload = JSON.stringify({
      text: 'أهلاً بيك يا هندسة، إلكترونوفا معاك!',
      voice: 'ar-EG-SalmaNeural',
    });

    const postRes = await fetch(`http://127.0.0.1:${port}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: postPayload,
    });

    if (!postRes.ok) {
      throw new Error(`POST failed with HTTP ${postRes.status}: ${await postRes.text()}`);
    }

    const postContentType = postRes.headers.get('content-type');
    const postBuf = Buffer.from(await postRes.arrayBuffer());
    console.log(`  Status: ${postRes.status}`);
    console.log(`  Content-Type: ${postContentType}`);
    console.log(`  Bytes received: ${postBuf.length}`);
    if (postBuf.length < 1000) {
      throw new Error(`Expected at least 1000 bytes, got ${postBuf.length}`);
    }
    if (postContentType !== 'audio/mpeg') {
      throw new Error(`Expected audio/mpeg, got ${postContentType}`);
    }
    console.log('  PASS: Egyptian Arabic POST synthesized successfully!');

    // 2. Test GET with English
    console.log('\n[Test 2] Testing GET with English (en-US-JennyNeural)...');
    const getUrl = `http://127.0.0.1:${port}/api/tts?text=${encodeURIComponent('Hello! ElectroNova is online.')}&voice=en-US-JennyNeural`;
    const getRes = await fetch(getUrl);

    if (!getRes.ok) {
      throw new Error(`GET failed with HTTP ${getRes.status}: ${await getRes.text()}`);
    }

    const getContentType = getRes.headers.get('content-type');
    const getBuf = Buffer.from(await getRes.arrayBuffer());
    console.log(`  Status: ${getRes.status}`);
    console.log(`  Content-Type: ${getContentType}`);
    console.log(`  Bytes received: ${getBuf.length}`);
    if (getBuf.length < 1000) {
      throw new Error(`Expected at least 1000 bytes, got ${getBuf.length}`);
    }
    console.log('  PASS: English GET synthesized successfully!');

    // 3. Test OPTIONS preflight
    console.log('\n[Test 3] Testing OPTIONS preflight CORS...');
    const optionsRes = await fetch(`http://127.0.0.1:${port}/api/tts`, { method: 'OPTIONS' });
    console.log(`  Status: ${optionsRes.status}`);
    console.log(`  Allow-Origin: ${optionsRes.headers.get('access-control-allow-origin')}`);
    if (optionsRes.status !== 204) {
      throw new Error(`Expected 204, got ${optionsRes.status}`);
    }
    console.log('  PASS: CORS preflight verified!');

    console.log('\nALL LOCAL TTS-PROXY TESTS PASSED! Ready for Vercel deployment.');
  } finally {
    server.close();
  }
}

runLocalTest().catch((err) => {
  console.error('\nFAIL: Local verification failed:', err);
  process.exit(1);
});
