import { describe, expect, it } from 'vitest';
import { installMultipartShim } from './helpers/multipartShim';

/**
 * Прокладка `setupTests.ts` «multipart bodies under Node 24»: на Node 24 jsdom-овый `File`
 * в форме доезжал до обработчика пустым, а `formData()` падал ERR_ASSERTION. Здесь - сама
 * прокладка, без компонента: байты доезжают, глобальный `File` после вызова прежний.
 */
describe('multipart bodies under Node 24 (setupTests)', () => {
  const form = () => {
    const data = new FormData();
    data.append('file', new File(['portrait-bytes'], 'portrait.png', { type: 'image/png' }));
    data.append('note', 'text');
    return data;
  };

  it('a jsdom file in a form body keeps its bytes and type, the field order stays', async () => {
    const jsdomFile = globalThis.File;
    const request = new Request('http://localhost/upload', { method: 'POST', body: form() });
    expect(globalThis.File).toBe(jsdomFile);

    const received = await request.formData();
    expect(globalThis.File).toBe(jsdomFile);
    expect([...received.keys()]).toEqual(['file', 'note']);
    const file = received.get('file') as File;
    expect(await file.text()).toBe('portrait-bytes');
    expect(file.type).toBe('image/png');
    expect(received.get('note')).toBe('text');
  });

  it('Response.formData() reads a multipart body as well', async () => {
    const request = new Request('http://localhost/upload', { method: 'POST', body: form() });
    const type = request.headers.get('content-type');
    const body = await request.arrayBuffer();
    const received = await new Response(body, {
      headers: { 'content-type': type ?? '' },
    }).formData();
    expect(await (received.get('file') as File).text()).toBe('portrait-bytes');
  });

  it('a clone made by undici (msw clones every request) reads its file too', async () => {
    const request = new Request('http://localhost/upload', { method: 'POST', body: form() });
    const received = await request.clone().formData();
    expect(await (received.get('file') as File).text()).toBe('portrait-bytes');
  });

  it('two overlapping reads give the jsdom File back once both are done', async () => {
    const jsdomFile = globalThis.File;
    const first = new Request('http://localhost/upload', { method: 'POST', body: form() });
    const second = new Request('http://localhost/upload', { method: 'POST', body: form() });
    const [a, b] = await Promise.all([first.formData(), second.formData()]);
    expect(globalThis.File).toBe(jsdomFile);
    expect(await (a.get('file') as File).text()).toBe('portrait-bytes');
    expect(await (b.get('file') as File).text()).toBe('portrait-bytes');
  });

  it('a failed copy of the body still gives the jsdom File back', () => {
    // Копирование тела (подмена `File` включена) падает на самой форме: `forEach` бросает.
    const broken = form();
    broken.forEach = () => {
      throw new Error('copy failed');
    };
    const jsdomFile = globalThis.File;
    expect(() => new Request('http://localhost/upload', { method: 'POST', body: broken })).toThrow(
      'copy failed'
    );
    expect(globalThis.File).toBe(jsdomFile);
  });

  it('a failed parse of the body still gives the jsdom File back', async () => {
    const jsdomFile = globalThis.File;
    const response = new Response('not a multipart body', {
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
    });
    await expect(response.formData()).rejects.toThrow();
    expect(globalThis.File).toBe(jsdomFile);
  });

  it('a read that has not finished keeps the Node File, and the jsdom one returns after it', async () => {
    const jsdomFile = globalThis.File;
    const request = new Request('http://localhost/upload', { method: 'POST', body: form() });
    const pending = request.formData();
    try {
      expect(globalThis.File).not.toBe(jsdomFile);
    } finally {
      await pending;
    }
    expect(globalThis.File).toBe(jsdomFile);
  });

  it('the shim stays out where the undici Request prototype is Object.prototype', () => {
    // Подставной `Request` без undici над собой - как в окружении `node`. Без раннего выхода
    // прокладка записала бы `formData` в `Object.prototype`, то есть во все объекты.
    const realRequest = globalThis.Request;
    const realFile = globalThis.File;
    const responseFormData = Object.getOwnPropertyDescriptor(Response.prototype, 'formData');
    class BareRequest {}
    globalThis.Request = BareRequest as unknown as typeof Request;
    try {
      installMultipartShim();
      expect(globalThis.Request).toBe(BareRequest);
      expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'formData')).toBe(false);
      expect(Object.getOwnPropertyDescriptor(Response.prototype, 'formData')).toEqual(
        responseFormData
      );
    } finally {
      delete (Object.prototype as Record<string, unknown>).formData;
      if (responseFormData) Object.defineProperty(Response.prototype, 'formData', responseFormData);
      globalThis.Request = realRequest;
      globalThis.File = realFile;
    }
  });

  it('requests stay requests for instanceof, with and without a body', () => {
    // Клон строит конструктор undici, не подкласс: `instanceof` держит `Symbol.hasInstance`,
    // который подкласс наследует у `createCompatRequest` vitest.
    expect(new Request('http://localhost/x').clone()).toBeInstanceOf(Request);
    expect(new Request('http://localhost/x')).toBeInstanceOf(Request);
    expect(new Request('http://localhost/x', { method: 'POST', body: 'a' })).toBeInstanceOf(
      Request
    );
  });
});
