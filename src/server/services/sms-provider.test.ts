import { expect, it } from 'bun:test';
import { Kavenegar } from './sms-provider';

it('scopes inbox polling to the configured sender and encodes batch IDs as documented', async () => {
  const requests: { path: string; body: URLSearchParams }[] = [];
  const fetchStub = (async (input, init) => {
    requests.push({ path: new URL(String(input)).pathname, body: init?.body as URLSearchParams });
    return Response.json({ return: { status: 200 }, entries: [] });
  }) as typeof fetch;
  const provider = new Kavenegar('test-key', fetchStub);
  await provider.inbox('30000001');
  await provider.send('30000001', [
    { phone: '09120000001', text: 'پیام اول', localId: '345' },
    { phone: '09120000002', text: 'پیام دوم', localId: '678' },
  ]);
  expect(requests[0]?.path).toEndWith('/sms/receive.json');
  expect(requests[0]?.body.get('linenumber')).toBe('30000001');
  expect(requests[1]?.body.get('localmessageids')).toBe('345,678');
  expect(JSON.parse(requests[1]!.body.get('message')!)).toEqual(['پیام اول', 'پیام دوم']);
});

it('treats an upstream server failure as an uncertain send outcome', async () => {
  const fetchStub = (async () =>
    Response.json({ return: { status: 503 } }, { status: 503 })) as unknown as typeof fetch;
  const provider = new Kavenegar('test-key', fetchStub);
  await expect(
    provider.send('30000001', [{ phone: '09120000001', text: 'پیام', localId: '345' }]),
  ).rejects.toMatchObject({ code: 503, ambiguous: true });
});
