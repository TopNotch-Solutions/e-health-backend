'use strict';

const { matchScore, isMatch, findBestMatch, hammingBits } = require('./matcher');

function template(seed) {
  const buf = Buffer.alloc(512, seed);
  for (let i = 0; i < buf.length; i += 1) {
    buf[i] = (buf[i] + i * 7) & 0xff;
  }
  return buf;
}

describe('fingerprint matcher', () => {
  test('identical templates score 100 and match', () => {
    const a = template(11);
    expect(matchScore(a, Buffer.from(a))).toBe(100);
    expect(isMatch(a, a, 78)).toBe(true);
    expect(hammingBits(a, a)).toBe(0);
  });

  test('unrelated templates score well below the staff-login threshold', () => {
    const a = template(11);
    const b = template(200);
    expect(matchScore(a, b)).toBeLessThan(60);
    expect(isMatch(a, b, 78)).toBe(false);
  });

  test('a slightly noisy recapture still matches', () => {
    const enrolled = template(42);
    const recapture = Buffer.from(enrolled);
    recapture[10] ^= 0x01;
    recapture[20] ^= 0x02;
    expect(matchScore(enrolled, recapture)).toBeGreaterThan(90);
    expect(isMatch(enrolled, recapture, 78)).toBe(true);
  });

  test('findBestMatch returns the closest enrolled staff member', () => {
    const probe = template(7);
    const records = [
      { id: 'a', template: template(90) },
      { id: 'b', template: Buffer.from(probe) },
      { id: 'c', template: template(3) },
    ];
    const best = findBestMatch(probe, records, 78);
    expect(best.id).toBe('b');
    expect(best.score).toBe(100);
  });

  test('findBestMatch returns null when nobody is close enough', () => {
    const probe = template(1);
    const records = [{ id: 'a', template: template(80) }];
    expect(findBestMatch(probe, records, 78)).toBeNull();
  });
});
