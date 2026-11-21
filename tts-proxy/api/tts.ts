// eslint-disable-next-line @typescript-eslint/no-require-imports
const handler = require('./tts.js');

interface RequestLike {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string>;
}

interface ResponseLike {
  statusCode?: number;
  setHeader: (name: string, value: string | number) => unknown;
  end: (data?: unknown) => unknown;
}

export default async function ttsHandler(
  req: RequestLike,
  res: ResponseLike
): Promise<void> {
  return handler(req, res);
}
