import { validatePackPayload } from '../packs';

describe('mobile packs', () => {
  it('validates a helplines pack with zod', () => {
    expect(
      validatePackPayload('helplines', {
        format: 1,
        regions: [
          {
            region: 'US',
            name: '988 Suicide & Crisis Lifeline',
            call: '988',
            text: '988',
            url: 'https://988lifeline.org/',
            source: 'https://988lifeline.org/',
          },
        ],
        fallback: {
          name: 'Find a helpline',
          url: 'https://findahelpline.com/',
        },
      }),
    ).toEqual(
      expect.objectContaining({
        format: 1,
        regions: expect.arrayContaining([expect.objectContaining({ region: 'US' })]),
      }),
    );
  });

  it('rejects a helplines pack without call or text', () => {
    expect(() =>
      validatePackPayload('helplines', {
        format: 1,
        regions: [
          {
            region: 'US',
            name: 'No contact',
            url: 'https://example.com/',
            source: 'https://example.com/',
          },
        ],
        fallback: {
          name: 'Find a helpline',
          url: 'https://findahelpline.com/',
        },
      }),
    ).toThrow();
  });
});
