/** TEST: the YouTube oEmbed client, with every request answered by a fake. */
import { YouTubeClient, type HttpFetch } from './youtube.client';

/** The video whose title is looked up. */
const video = 'https://www.youtube.com/watch?v=abc';

/** A YouTubeClient whose HTTP calls all answer with `status` and `body`, plus the URLs it asked for. */
function clientAnswering(status: number, body = ''): { client: YouTubeClient; urls: string[] } {
  const urls: string[] = [];
  const http: HttpFetch = (input) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return Promise.resolve(
      new Response(body, { status, headers: { 'content-type': 'application/json' } }),
    );
  };
  return { client: new YouTubeClient(http), urls };
}

describe('YouTubeClient', () => {
  it('returns the title and channel', async () => {
    const { client, urls } = clientAnswering(
      200,
      JSON.stringify({ title: 'Timer Queue', author_name: 'Codevolution' }),
    );

    expect(await client.lookup(video)).toEqual({
      status: 'fetched',
      title: 'Timer Queue',
      channel: 'Codevolution',
    });
    expect(urls).toEqual([
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(video)}`,
    ]);
  });

  it.each([400, 401, 403, 404])(
    'marks HTTP %i as gone (deleted, private or not a video)',
    async (status) => {
      expect((await clientAnswering(status).client.lookup(video)).status).toBe('gone');
    },
  );

  it.each([429, 500, 503])('marks HTTP %i as failed, to retry later', async (status) => {
    expect((await clientAnswering(status).client.lookup(video)).status).toBe('failed');
  });

  it('marks a network error as failed', async () => {
    const http: HttpFetch = () => Promise.reject(new TypeError('fetch failed'));
    expect(await new YouTubeClient(http).lookup(video)).toEqual({
      status: 'failed',
      detail: 'Could not reach YouTube: fetch failed',
    });
  });

  it('marks an unexpected answer as failed', async () => {
    expect((await clientAnswering(200, '<html>').client.lookup(video)).status).toBe('failed');
  });
});
