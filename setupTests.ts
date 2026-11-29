import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';
import { File as NodeFile } from 'node:buffer';
import { beforeAll, afterEach, afterAll, vi } from 'vitest';
import { server } from './__tests__/msw/server';

configure({ asyncUtilTimeout: 5000 });

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

// ---- multipart bodies under Node 24 -------------------------------------

// 🔴 Node 24 (undici 7) создаёт файлы формы через *глобальный* `File`, а jsdom подменяет этот
// глобал своим классом, которого undici не читает и не принимает. Ломалось два места:
// 1. отправка. vitest переводит тело-`FormData` jsdom в Node-овое (`createCompatRequest`), но
//    Node-овый `FormData.append` заворачивает скопированный blob в `new File(...)` - то есть
//    в jsdom-файл без байтов, и загрузка доходила до обработчика msw пустым файлом;
// 2. чтение. `request.formData()` создаёт запись глобальным `File` и тут же проверяет, что она
//    undici-евская (`webidl.is.File`) - ERR_ASSERTION в каждом обработчике, читающем форму.
// На Node 22 класс глобально не искался, и 29.11.2026 на 24 упали 9 тестов загрузки
// `WorldImagePanel`. Оба шага идут с Node-овым `File`, jsdom-овый возвращается сразу после.
// Копирование тела синхронно, а вот `formData()` асинхронный: пока он ждёт, глобальный `File` -
// Node-овый, и `new File(...)` в этот момент даст файл, который jsdom-овый `FormData` не примет.
// Вне разбора формы тестируемый код видит jsdom-овый `File`. Убрать подмену - вернуть пустые файлы.
// Тип DOM-ного `File` шире Node-ового (`webkitRelativePath`), а undici нужен именно Node-овый.
// Имя файла vitest при копировании теряет (`makeCompatBlob` даёт голый `Blob`): в обработчик
// msw файл приходит как `blob`, имя в тестах сверять нельзя - только байты и тип.
// Только под jsdom: в файлах `// @vitest-environment node` глобальные `File` и `Request` и так
// Node-овые, а прототип undici-евского `Request` там - сразу `Object.prototype`, и патч ниже
// записал бы `formData` во все объекты.
const installMultipartShim = () => {
  const nodeFile = NodeFile as unknown as typeof File;
  const jsdomFile = globalThis.File;

  // Счётчик, а не «сохранить и вернуть» на каждом вызове: два одновременных `formData()`
  // иначе возвращают друг другу Node-овый `File`, и он остаётся глобалом до конца файла.
  let nodeFileUsers = 0;
  const borrowNodeFile = () => {
    nodeFileUsers += 1;
    globalThis.File = nodeFile;
  };
  const returnNodeFile = () => {
    nodeFileUsers -= 1;
    if (nodeFileUsers === 0) globalThis.File = jsdomFile;
  };

  const CompatRequest = globalThis.Request;
  globalThis.Request = class Request extends CompatRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      // Синхронно: подмена живёт ровно на время копирования тела.
      borrowNodeFile();
      try {
        super(input, init);
      } finally {
        returnNodeFile();
      }
    }
  };

  // Прототипы самого undici, а не подкласса выше: `request.clone()` (msw клонирует каждый
  // запрос) строит копию конструктором undici, и метод подкласса её бы не покрыл.
  const undiciRequest: Request = Object.getPrototypeOf(CompatRequest.prototype);
  for (const body of [undiciRequest, Response.prototype]) {
    const parse = body.formData;
    Object.defineProperty(body, 'formData', {
      configurable: true,
      writable: true,
      async value(this: Request | Response) {
        // `formData()` читает тело асинхронно и создаёт файлы после чтения: подмена на весь вызов.
        borrowNodeFile();
        try {
          return await parse.call(this);
        } finally {
          returnNodeFile();
        }
      },
    });
  }
};

if (globalThis.File !== (NodeFile as unknown)) installMultipartShim();

// ---- jsdom shims for the audio feature ----------------------------------

// HTMLMediaElement methods (jsdom leaves these unimplemented).
if (typeof HTMLMediaElement !== 'undefined') {
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: vi.fn(() => Promise.resolve()),
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'load', {
    configurable: true,
    value: vi.fn(),
  });
}

// URL.createObjectURL / revokeObjectURL are not available in jsdom.
if (typeof globalThis.URL !== 'undefined' && !globalThis.URL.createObjectURL) {
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock');
  globalThis.URL.revokeObjectURL = vi.fn();
}

// Range measurement (required by ProseMirror, which backs the rich text editor).
// ProseMirror keeps the caret in view by measuring the document, and jsdom has
// no layout engine - `Range.prototype.getClientRects` is simply absent, so every
// editor transaction throws `target.getClientRects is not a function`. Empty
// boxes are the honest answer here: the editor tests assert on emitted HTML,
// never on coordinates.
if (typeof Range !== 'undefined') {
  const emptyRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  } as DOMRect;

  if (!Range.prototype.getClientRects) {
    Range.prototype.getClientRects = function getClientRects() {
      return Object.assign([], {
        item: () => null,
      }) as unknown as DOMRectList;
    };
  }

  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = () => emptyRect;
  }
}

// `document.elementFromPoint` (also required by ProseMirror). A mousedown in the
// editor makes it ask which node sits under the pointer; jsdom does not
// implement the method at all, and the resulting TypeError escapes as an
// unhandled error that fails the whole run even while every test passes.
// Returning null is the honest answer without layout: ProseMirror falls back to
// its own position lookup.
if (typeof document !== 'undefined' && !document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

// ResizeObserver (used by Ant Design and various hooks).
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// matchMedia (required by Ant Design).
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}
