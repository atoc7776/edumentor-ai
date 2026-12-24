import {
  handleChunksClean,
  type HttpRequestLike,
  type HttpResponseLike,
} from '../../server/aiHandlers.js';

export default async function handler(
  req: HttpRequestLike,
  res: HttpResponseLike,
): Promise<void> {
  await handleChunksClean(req, res);
}
