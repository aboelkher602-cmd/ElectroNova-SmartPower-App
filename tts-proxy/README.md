# ElectroNova Edge Neural TTS Proxy (Vercel Serverless)

A zero-cost, ultra-low-latency (<400ms) **Edge Neural Text-to-Speech (TTS) Proxy** optimized for Vercel Serverless Functions and standalone Node.js environments.

Provides natural human **Egyptian Arabic (`ar-EG-SalmaNeural`)** and **English (`en-US-JennyNeural`)** speech streams directly in MP3 format (`audio/mpeg`) with **zero API keys and zero cost**.

---

## 🚀 Features

- **Egyptian Arabic Neural Voice**: Uses Microsoft Edge Neural `ar-EG-SalmaNeural` (female) and `ar-EG-ShakirNeural` (male) for 100% human-sounding Egyptian Arabic speech.
- **English Neural Voice**: Defaults to `en-US-JennyNeural`.
- **Zero Cost & Zero API Keys**: Relies on `msedge-tts` without requiring paid Azure keys, Python, or FFmpeg binaries.
- **CORS Enabled**: Ready to serve requests from Web, React Native, and mobile clients.
- **CDN Caching**: Configured with `Cache-Control: public, max-age=86400, s-maxage=86400` so repeated phrases respond in <50ms from Vercel's Edge network.

---

## 📦 Deployment to Vercel (Zero Cost)

### Option 1: Vercel CLI
```bash
cd tts-proxy
npm install
npx vercel
```

### Option 2: GitHub + Vercel Dashboard
1. Push this repository to GitHub.
2. In [Vercel Dashboard](https://vercel.com/new), import the repository.
3. Set the **Root Directory** to `tts-proxy`.
4. Click **Deploy**.
5. Copy your assigned deployment URL (e.g. `https://your-tts-proxy.vercel.app`).

---

## 🔌 API Endpoints

### 1. `POST /api/tts` (Recommended)
Request body:
```json
{
  "text": "أهلاً بيك يا هندسة، إلكترونوفا معاك!",
  "voice": "ar-EG-SalmaNeural",
  "rate": "+0%"
}
```

Response:
- **Status**: `200 OK`
- **Content-Type**: `audio/mpeg`
- **Body**: Binary MP3 audio stream

### 2. `GET /api/tts`
```http
GET /api/tts?text=%D8%A3%D9%87%D9%84%D8%A7%D9%8B%20%D8%A8%D9%8A%D9%83&voice=ar-EG-SalmaNeural
```

---

## 📱 Mobile App Wiring (`.env`)

Add the deployed URL to your ElectroNova `.env` file:
```env
EXPO_PUBLIC_TTS_PROXY_URL=https://your-tts-proxy.vercel.app
```

Whenever `EXPO_PUBLIC_TTS_PROXY_URL` is set, `services/voiceSpeechService.ts` automatically uses it as the **#1 primary TTS provider**, delivering instant Egyptian human speech with zero robotic fallback.

---

## 🧪 Local Testing

Run the included verification suite:
```bash
cd tts-proxy
node test.js
```
Or start the local server:
```bash
npm start
# Server listens at http://localhost:3000/api/tts
```
