import {
  handleTutorAsk,
  type HttpRequestLike,
  type HttpResponseLike,
} from '../../server/aiHandlers.js';

export default async function handler(
  req: HttpRequestLike,
  res: HttpResponseLike,
): Promise<void> {
  await handleTutorAsk(req, res);
}
