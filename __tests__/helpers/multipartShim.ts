import { File as NodeFile } from 'node:buffer';

// Прокладка multipart для `setupTests.ts` - отдельным модулем, чтобы тест мог позвать её
// на подставном `Request` (`__tests__/setupTestsMultipart.test.ts`).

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
export const installMultipartShim = (): void => {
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
  // Прототип undici-евского `Request` - сразу `Object.prototype` (как в окружении `node`): патч
  // `formData` ниже записал бы метод во все объекты. Прокладка там не нужна и не ставится.
  const undiciRequest: Request = Object.getPrototypeOf(CompatRequest.prototype);
  if (undiciRequest === Object.prototype) return;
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
