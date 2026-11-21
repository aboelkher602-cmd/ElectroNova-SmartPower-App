const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

/**
 * Strips tashkeel diacritics, markdown symbols, and slashes so Edge Neural TTS
 * pronounces sentences fluidly without reading broken syllables or literal code syntax.
 */
function sanitizeSpeechText(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}]/gu, ' ')
    .replace(/[\\/*_`#~>|[\]{}()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes user-supplied rate to a valid Edge TTS rate string (e.g. '+0%', '+10%', '-5%').
 */
function normalizeRate(rate) {
  if (!rate) return '+0%';
  if (typeof rate === 'string') {
    const trimmed = rate.trim();
    if (trimmed.endsWith('%')) {
      return trimmed.startsWith('+') || trimmed.startsWith('-') ? trimmed : `+${trimmed}`;
    }
    const num = parseFloat(trimmed);
    if (!isNaN(num)) {
      const pct = Math.round((num - 1.0) * 100);
      return pct >= 0 ? `+${pct}%` : `${pct}%`;
    }
  }
  if (typeof rate === 'number') {
    const pct = Math.round((rate - 1.0) * 100);
    return pct >= 0 ? `+${pct}%` : `${pct}%`;
  }
  return '+0%';
}

/**
 * Parses JSON or urlencoded body if not pre-parsed by the runtime.
 */
async function parseBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }

  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        req.destroy();
        resolve({});
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        // try URL-encoded fallback
        try {
          const params = new URLSearchParams(data);
          const obj = {};
          for (const [k, v] of params.entries()) {
            obj[k] = v;
          }
          resolve(obj);
        } catch {
          resolve({});
        }
      }
    });
    req.on('error', () => resolve({}));
  });
}

/**
 * Vercel Serverless Function & Node.js HTTP Handler for Edge Neural TTS.
 */
module.exports = async function handler(req, res) {
  // 1. CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  // 2. Extract parameters from query or body
  let text = '';
  let voice = '';
  let rate = '+0%';

  if (req.method === 'GET') {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    text = parsedUrl.searchParams.get('text') || '';
    voice = parsedUrl.searchParams.get('voice') || '';
    rate = normalizeRate(parsedUrl.searchParams.get('rate'));
  } else if (req.method === 'POST') {
    const body = await parseBody(req);
    text = body.text || '';
    voice = body.voice || '';
    rate = normalizeRate(body.rate);
  } else {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Method not allowed. Use GET or POST.' }));
  }

  const cleanText = sanitizeSpeechText(text);
  if (!cleanText) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Missing or empty text parameter.' }));
  }

  // 3. Resolve voice default (ar-EG-SalmaNeural for Arabic, en-US-JennyNeural for English)
  const isArabic = /[\u0600-\u06FF]/.test(cleanText);
  const selectedVoice = (voice || '').trim() || (isArabic ? 'ar-EG-SalmaNeural' : 'en-US-JennyNeural');

  // 4. Synthesize MP3 using MsEdgeTTS
  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(selectedVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

    const { audioStream } = tts.toStream(cleanText, { rate });
    const chunks = [];

    await new Promise((resolve, reject) => {
      audioStream.on('data', (chunk) => chunks.push(chunk));
      audioStream.on('end', resolve);
      audioStream.on('error', reject);
      setTimeout(() => reject(new Error('Edge TTS stream timeout after 10s')), 10000);
    });

    const audioBuffer = Buffer.concat(chunks);
    if (!audioBuffer || audioBuffer.length === 0) {
      throw new Error('Edge TTS returned empty audio stream');
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', audioBuffer.length);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('X-TTS-Voice', selectedVoice);
    res.setHeader('X-TTS-Bytes', audioBuffer.length);

    return res.end(audioBuffer);
  } catch (error) {
    console.error('[tts-proxy error]', error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({
      error: 'Failed to synthesize speech via Edge Neural TTS',
      details: error.message || String(error),
    }));
  }
};
