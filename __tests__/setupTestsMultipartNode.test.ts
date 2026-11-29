// @vitest-environment node
import { describe, expect, it } from 'vitest';

/**
 * Прокладка multipart из `setupTests.ts` ставится только под jsdom. В окружении `node` прототип
 * undici-евского `Request` - сразу `Object.prototype`: без проверки окружения `formData` уехал бы
 * во все объекты, а глобальный `Request` стал бы подклассом без нужды.
 */
describe('multipart shim stays out of the node environment (setupTests)', () => {
  it('no formData on plain objects, Request is the native class', () => {
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'formData')).toBe(false);
    expect('formData' in {}).toBe(false);
    expect(Object.getPrototypeOf(Request)).toBe(Function.prototype);
    expect(new Request('http://localhost/x').clone()).toBeInstanceOf(Request);
  });
});
