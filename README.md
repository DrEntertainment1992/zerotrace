## V0.19.2 — Blood GIF / WebP → JPEG
- Прямой декодер/кодировщик Blood для одно-кадрового GIF, статичного WebP VP8 и VP8L, включая альфу. JPEG 4:4:4, качество 90%, белая подложка для прозрачности, без промежуточного PNG. Совместимый ICC побайтно; DPI не назначается. GIF LZW/палитра независимо проверяются, выходной JPEG проверяется на PSNR ≥30 dB и max Δ≤120; неоднозначные, анимированные, крупные файлы и другие настройки сохраняют существующий путь.
- 54 новых теста: 51 контрольный исходник с точным RGBA относительно Pillow/libwebp, проверка SHA WASM, повреждённых данных, прозрачности, качества и ограничений; всего 467 проверок. В обычном браузере 4/4 преобразования выполнены на Blood, ZIP скачан и проверен независимо. Три WebP 1284×2778 и GIF 640×960: 45 261 024 RGBA-значения источника совпали точно; ICC 588 байт сохранён для всех трёх WebP, отсутствующий DPI не добавлен. Независимый Pillow PSNR JPEG 50,375 / 50,395 / 50,532 / 40,871 dB, старый путь 49,893 / 49,923 / 50,012 / 40,809 dB.
- Облачный Node, медиана пяти прогретых чередующихся запусков: VP8 RGB 281 против 319 мс; VP8 RGBA 343 против 466 мс; VP8L RGBA 308 против 568 мс; GIF 52 против 54 мс. JPEG WebP на 8–12% больше; GIF примерно на 1,5% меньше. WASM 602068 B, запуск 42 мс, heap до 67,1 МБ (не весь расход браузера). Физический iPhone не измерялся; ускорение не гарантируется для всех изображений.
- Исходник и сведения о сборке: [blood-lab/stilljpeg/SOURCE.md](blood-lab/stilljpeg/SOURCE.md).

## V0.19.1 — Blood WebP VP8 → PNG
- Обычный статичный WebP со сжатием с потерями теперь декодируется native Blood и сохраняется в PNG без дополнительной потери декодированных пикселей. Поддержаны простой VP8 и совместимый VP8X с ICCP и/или ALPH. 45 синтетических контрольных файлов: различные размеры, чётные/нечётные границы, градиенты, шум, прозрачность, качество 50/90/100; SHA256 декодированных RGBA совпали с независимым libwebp на каждом файле. DPI не придумывается, совместимый ICC сохраняется побайтно. Анимация, непроверенные метаданные, большие файлы и неподдерживаемые устройства используют прежний маршрут. VP8L и GIF не изменены.
- Браузер: два WebP VP8 1284×2778, один с альфой, плюс небольшой VP8L. Все 3 успешно преобразованы, скачаны ZIP и независимо проверены Pillow: 28 733 248 RGBA-значений совпали, max Δ 0, ICC 588 байт сохранён для обоих VP8.
- Медиана 3 чередующихся запусков в облачном Node, без загрузки WASM: VP8 RGB 1562 мс вместо 3323 мс, RGBA 1805 вместо 4801 мс (2,1×/2,7×). Размер PNG RGB 6 499 266 вместо 5 413 313 байт; RGBA 5 464 326 вместо 6 099 910 байт. Память WASM heap 57,2/68,7 МБ, не полный расход браузера; физический iPhone не измерялся.
- 413 автоматических проверок. Исходник и сведения о сборке: [blood-lab/vp8png/SOURCE.md](blood-lab/vp8png/SOURCE.md).

## V0.19.0 — Blood BMP/TIFF8 → JPEG
- Прямое преобразование BMP (1/4/8/24 bpp BI_RGB) и TIFF8 (серый/RGB, прямая альфа, chunky strips без сжатия/Deflate) в JPEG 4:4:4, качество 90%. Все исходные сэмплы независимо проверяются; JPEG повторно декодируется для проверки PSNR ≥30 dB, max Δ≤120. Белый фон при альфе, совместимый ICC побайтно, DPI в пределах точности JPEG. Старый путь сохранён для других форматов/настроек, TIFF16, неподдерживаемых метаданных или низкого качества; не добавляется новый пользовательский режим.
- Браузер: два файла 1284×2778, BMP 10,21 МиБ и TIFF 7,83 МиБ, плюс TIFF с альфой 350×211; 3/3 конвертации Blood, 3 файла скачаны одним ZIP, одинаковые имена безопасно разведены. Pillow независимо подтвердил декодирование, пиксельные размеры, заданные DPI, исходный ICC 588 байт (TIFF), белый фон альфа. PSNR 37,196/37,196/50,408 dB против ImageMagick 37,126/37,126/49,846; JPEG по размеру на 6–10% больше.
- Облачный Node, медиана трёх чередующихся запусков без загрузки WASM: BMP 329 мс против 359 мс, TIFF 1027 против 381 мс; строгая независимая проверка TIFF затратна. Не универсальное ускорение; замеры на iPhone ещё нужны. WASM 327096 B / heap 63 635 456 B в этих тестах (не весь расход браузера).
- 365 тестов; исходник и сборка: [blood-lab/rasterjpeg/SOURCE.md](blood-lab/rasterjpeg/SOURCE.md).

## V0.18.9 — Blood JPEG → TIFF
- Прямое преобразование JPEG8 в TIFF8 через Blood, без промежуточного PNG. Все восемь ориентаций EXIF, сохранение совместимого ICC и физического DPI, без дополнительного JPEG-сжатия. Адаптивный выбор между Deflate и несжатым TIFF: шумные изображения не тратят время на бесполезное сжатие. Размер входа до 8 МиБ / 4 Мп в ускоренном пути, с учётом бюджета устройства. Иначе существующий конвертер; без новых режимов.
- Проверены 3 файла в обычном браузере и скачан ZIP. Независимый Pillow/libjpeg/libtiff: 21 475 562 цветовых сэмпла побайтно совпали, DPI и ICC точные, ориентация 6 меняет 300×200 на 200×300 DPI. Для гладкого изображения 1284×2778 TIFF 1 481 698 против 10 701 900 байт (7,2× меньше); на шумном 10 712 082 против 10 701 908 байт (без сжатия). Замеры облачного Node, медиана 3 чередующихся запусков без загрузки WASM: шумной фотографии Blood 290 мс / ImageMagick 191 мс; гладкой 891 / 116 мс. Это компромисс размера и времени, не ускорение на всех изображениях. Память WASM heap 54 394 880 байт для шумной, 45 219 840 для гладкой; это не полный расход браузера. Физический iPhone ещё не измерялся.
- 343 проверки (342 полного набора + новая целевая проверка адаптивного сжатия); исходник и сборка в [blood-lab/jpegtiff/SOURCE.md](blood-lab/jpegtiff/SOURCE.md).

## V0.18.8 — Blood ZIP / raw DEFLATE
- Реальное сжатие и распаковка RFC 1951 в WASM Blood 0.0.30 в обычном конвертере и просмотрщике архивов, без дополнительного режима. Записи до 8 МиБ; большие файлы и неподдерживаемые устройства работают по прежнему пути. Сжатое содержимое независимо проверяется побайтно fflate; распаковка проверяет размер и CRC32. Сохранены проверки каталога, ограничения объёма, таймауты и отмена. Несжимаемые записи могут сохраняться Store. ZIP всех результатов без повторного сжатия не меняется.
- Локальный тест 4 файлов (4 500 986 байт; кириллица, случайные байты, JPEG, пустой файл): независимый Python zipfile подтвердил точность. Медиана 3 чередующихся запусков, без загрузки WASM: создание 90.6 мс против 253.0 мс, распаковка 44.6 мс против 40.5 мс, ZIP 1 069 486 против 1 062 956 байт. WASM 117 959 байт, старт 13 мс, heap 10 354 688 байт в этом тесте. Это замер облачного Node, не физического iPhone; скорость распаковки не гарантируется.
- Исходник и сведения о сборке: [blood-lab/zip/SOURCE.md](blood-lab/zip/SOURCE.md).

# ZeroTrace v0.12 — публичный некоммерческий пилот
Базовая версия GitHub: ae1960883c2a327d3894accbb914da4e4b7f9639.
Демо: https://drentertainment1992.github.io/zerotrace/ . Не требуется сервер обработки, API, регистрация или AI.

## Локальный запуск (Windows)
Распакуйте архив в отдельную папку, откройте PowerShell в ней.
Если установлен Python:
```powershell
python -m http.server 8080
```
Откройте http://localhost:8080/ (не открывайте index.html двойным кликом: ES-модули и Web Workers требуют HTTP). Конвертер находится на convert.html.
Страница tests/selftest.html выполняет браузерные тесты на синтетических файлах.
При установленном Node.js можно запустить `npm test`: внешние пакеты устанавливать не нужно.

## DPI и цвет
Декодирование фото выполняется локальным ImageMagick WASM, а не Canvas.
В режиме сохранения проверяется физическая плотность и точное совпадение встроенного ICC профиля после кодирования; для PDF проверяются MediaBox и встроенный ICCBased. Разница округления, обусловленная представлением DPI в целевом формате, допустима только до 0.06 DPI; несовместимые преобразования блокируются. В частности, в текущей реализации WebP/AVIF/ICO не выдаются из файла с явно заданным DPI; ICO также блокируется при наличии ICC. Не заменяем CMYK-профиль на sRGB. Для JPEG применяется сжатие с потерями, совпадение ICC не означает побитовое совпадение пикселей. 16-битные/HDR варианты с риском потерь не выдаются; с V0.15.2 поддерживается точное встраивание совместимого 16-битного PNG в PDF. EXIF/IPTC/XMP удаляются; ориентация применяется к пикселям (при повороте на 90° плотности по X/Y также меняются местами). Изменение размера выключено по умолчанию.
PDF → фото: исходный векторный PDF не обязательно имеет одно значение DPI и ICC. Выбирается DPI растра; композитная страница растеризуется в sRGB. Структура PDF проверяется локально в Worker, один матричный профиль с эквивалентными sRGB примариями и TRC сохраняется побайтно. При отсутствии ICC встраивается стандартный sRGB. Нераспознанные или несколько разных ICC требуют явного разрешения преобразования. Служебные печатные метки иных цветовых пространств композитно растеризуются в sRGB и это явно указывается. SVG остаётся отдельным векторным режимом. SVG также растеризуется; поддерживается ограниченное подмножество SVG. GIF/TIFF: первый кадр/первая страница.

## Проверки 30.12.2026
- Node WASM: 31/31, браузер Chrome: 35/35 за 16 секунд в облачной среде. Также проверены выбор, конвертация изображения и отображение 300×200 DPI / 588 байт ICC в интерфейсе.
- DPI 300×200 и 300×300, sRGB ICC 588 байт и независимый широкогамутный RGB ICC 568 байт: проверено для PNG/JPEG/TIFF/PDF.
- Независимая проверка Pillow: широкий ICC совпал побайтно, SHA-256 d145e933228feff727c99214d87c0e67816aee9613eafb77607ee281d44ed848; PNG/TIFF сохранили RGB-пиксели, JPEG с потерями; PDF ICC проверен PyMuPDF и размер 33.6001×19.2000 pt.
- HEIC/AVIF/BMP/GIF/ICO → PNG, SVG → PNG, PDF 2 страницы по 300 DPI, фото 12 Мп с уменьшением до 2048×1536. Несовместимые пары отклонены.
- Все сторонние скрипты, WASM, шрифты и CMaps локальны. CSP запрещает внешние запросы и скрипты; журнал ресурсов основной страницы теста не обнаружил внешних запросов. Это не независимый аудит всех возможных форматов и браузеров.
- Время и память на конкретном Windows/iPhone не измерены. Предварительная оценка памяти и ограничения кодека не являются замером пикового RSS/памяти процесса.
- Пилот оставляем некоммерческим. Сохранены лицензии и закреплённые версии соответствующих исходников и сборки зависимостей (см. THIRD_PARTY.md). Перед коммерческим запуском проверить лицензионные и патентные условия кодеков, фактическую работу Windows/iPhone и подходящий хостинг.

## Измерение спроса
Главная страница отделена от конвертера. GoatCounter подключён исключительно к index.html через статический пиксель 1×1, без стороннего JavaScript и cookies. CSP разрешает только https://zerotrace.goatcounter.com/count как дополнительный источник изображения; фиксированный путь /zerotrace/, без referrer и параметров с пользовательскими данными. В конвертере, рабочих потоках и тестах счётчика нет. Статистика (https://zerotrace.goatcounter.com/) является приблизительной оценкой посещений главной страницы, не числом успешных конвертаций; пиксель может учитывать ботов. Сравнить спрос за 14 дней с отзывами реальных тестировщиков. При локальном тестировании главной удалите пиксель из своей копии, чтобы не увеличивать счётчик. Обработка файлов остаётся без сторонних скриптов; перед размещением рекламы разделить домены и перейти на хостинг, подходящий для коммерческого сервиса.

## V0.05 — ICC PDF
38 автоматических Node-тестов и 41 браузерный тест проходят. Независимая проверка на реальном PDF: JPEG/PNG при 300 DPI и TIFF при 150 DPI сохранили исходный sRGB ICC (3144 байта) побайтно; пиксели каждого файла совпали с результатом V0.04, изменения только в профиле. Приватный PDF и его профиль не включены в публичную сборку; для регрессий используются исключительно синтетические PDF.

## V0.06 — таблицы и ZIP
- CSV/TSV UTF-8, JSON-массив строк или объектов, XLSX. XLSX экспортирует каждый лист отдельно. Сохраняются значения и строковые идентификаторы при переносе в XLSX/JSON; не переносятся стили, графики, макросы и формулы; используются сохранённые результаты формул, формулы не вычисляются. CSV/TSV не сохраняют типы и форматирование, опасные формульные строки блокируются.
- ZIP выбранных исходных файлов и распаковка локально с CRC32; запрет обхода путей, символических ссылок, ZIP64, паролей, пересекающихся записей, чрезмерного распакованного объёма; лимит 60 МиБ и 100 извлекаемых файлов. Никакого автоматического запуска извлечённых файлов.
- Таблицы/архивы: отдельный отменяемый Worker, лимит 45 секунд. Локальные SheetJS CE и fflate. Кодеки, алгоритм DPI/ICC и тесты изображений/PDF не изменены.

## V0.07 — документы и медиа
- DOCX/TXT/HTML: текст, базовые заголовки и таблицы; без точного оформления, изображений, макросов и ссылок. PDF → TXT — извлечение текстового слоя, без OCR.
- Локальный FFmpeg WASM 0.13.0 (FFmpeg 9.0.2): MP3/WAV/OGG/M4A, MP4/WebM, GIF. Аудио до 180 с, видео до 60 с (30 на мобильных), GIF до 10 с. 1080p/60 FPS, до 2 каналов, HDR/10 бит не преобразуется, WAV PCM 16 бит, GIF 640 px/12 FPS без звука. Первые дорожки, проверка продолжительности, предел памяти/времени, отменяемый Worker.
- Кодек загружается лениво с того же сайта, ~12 МБ gzip; SHA256 проверяются до и после распаковки.

## V0.08 — Blue Glass и автоопределение
Новый минималистичный интерфейс по согласованному Concept 02. Тип определяется по сигнатуре, для ZIP/OOXML — по структуре центрального каталога. Текстовые форматы с известным расширением проверяются на UTF-8; при неясном типе текста потребуется выбрать его вручную. Неизвестные двоичные файлы не передаются произвольному декодеру. Архив ZIP распаковывается; отдельное действие упаковывает выбранные исходные файлы. Ядро конвертации, DPI/ICC, ограничения, CSP и изоляция аналитики не изменены.

## V0.09 — Glass Capture
Анимация добавления реальных файлов срабатывает на событие выбора или перетаскивания. Отображается до трёх последних карточек; все выбранные файлы доступны в очереди. Эффект не блокирует обработку, отменяется при начале конвертации, учитывает prefers-reduced-motion и не загружает сторонние ресурсы. Ядро, ограничения и политика CSP не изменены.

## V0.10 — ZIP-просмотрщик
Отдельная страница archive.html: валидированный каталог ZIP, папки, извлечение только выбранной записи через Worker с проверкой CRC32, загрузка оригинального файла. Предпросмотр безопасных PNG/JPEG и небольших UTF-8 текстов, без исполнения HTML/SVG/JS. Ограничения: 30 МиБ на архив, 60 МиБ распакованного объёма, 100 записей; без паролей, ZIP64 и RAR/7z. Счётчик не подключён. Конвертация и исходный алгоритм извлечения сохранены.

## V0.11 — Glass Archive
Однократная анимация выбранного ZIP: карточка входит в стеклянную папку, створка реагирует, появляется мягкий импульс. Анимация работает параллельно чтению каталога, не задерживает доступ к файлам, отменяется при закрытии/замене и выключается с prefers-reduced-motion. По-прежнему без сторонних библиотек и аналитики в просмотрщике.

## V0.12 — DWG CAD beta
Отдельная вкладка CAD, локальный WASM-декодер LibreDWG 0.10.4 (2 МиБ gzip), Canvas 2D с жестами, масштабированием и слоями. Только пространство модели и вид сверху; неполнота отображения сообщается. Исходный DWG не конвертируется и не изменяется. Лимиты 5 МиБ на телефоне/10 МиБ ПК, 75 тыс. объектов, 250 тыс. вершин, Worker 30 с и память WASM 64–192 МиБ. Использовать доверенные чертежи. Исходники и лицензия: cad/vendor/SOURCE.md.

## V0.12.2 — просмотр текста
Режим Aa для увеличения мелких подписей до 12 экранных пикселей с фильтром наложения, отдельный поиск по подписям и переход к ним. Полноэкранный режим работает без Fullscreen API, сохраняет масштаб; исходный DWG и его геометрия не изменяются. В точном режиме исходный масштаб текста сохраняется.

## V0.12.3 — листы в пространстве модели
Ограниченный поиск прямоугольных рамок по геометрии, подавление вложенных рамок и ручное добавление прямоугольной области. Список листов меняет только камеру, без редактирования DWG; предположительные открытые рамки явно маркированы.

## V0.12.4 — уточнение рамки и поворот
Камера вписывает выбранный лист в отдельную от управления область холста; повторное вписывание при смене размеров, поворот на 90°, ручная рамка с четырьмя маркерами, переносом и явным подтверждением. Предыдущий DWG не изменяется.

## V0.12.5 — чтение подписей
Касание подписи или кнопки «Текст» открывает читабельный текст текущего листа без изменения масштаба. В списке доступны скрытые подписи и поиск; исходный DWG не меняется.

## V0.12.6 — выравнивание текста DWG
Учитываются точки выравнивания TEXT, прикрепление MTEXT и поворот. Короткие числовые обозначения остаются в натуральном масштабе, прочие подписи уменьшаются до исходного размера, если увеличение приведёт к наложению или выходу за лист. Шрифты пока системные.

## V0.12.8 — DWG до 10 МиБ на любом устройстве
Единая проверка размера файла в интерфейсе, Worker и декодере. Лимиты объектов, вершин, 30 секунд и WASM 64–192 МиБ не изменены. Допуск по размеру не гарантирует отображение сложного чертежа на устройстве с ограниченной памятью.

## V0.12.9 — увеличенные пределы сложности DWG
До 150 тыс. native entities, 250 тыс. native objects, 500 тыс. вершин, 300 тыс. раскрытых элементов и 20 тыс. текстовых объектов. Перегрузка показывает фактические количества. Память и время Worker неизменны; сложные файлы требуют проверки на реальном телефоне.

## V0.12.10 — упакованная геометрия
Координаты записываются непосредственно в ограниченные Float64Array-фрагменты, цельные контуры сохраняются, вне экрана фрагменты не рисуются. До 2 млн вершин, 500 тыс. раскрытых элементов, 80 МиБ выделенных буферов координат; предел отдельной полилинии 500 тыс. вершин. Нативные лимиты, память WASM и время Worker прежние.

## V0.12.11 — экземпляры повторяющихся блоков
Для сложных файлов большие листовые блоки с геометрией без текста компилируются один раз на сочетание наследуемого слоя/цвета; остальные экземпляры хранят матрицу и границы. Не более 600 шаблонов, 50 тыс. экземпляров. Мелкие экземпляры используют ограниченный растровый кэш 12 МиБ, крупные — исходные векторные пути. Тексты и другие блоки по-прежнему раскрываются точно; авторамки ищутся по обычным контурам, ручной выбор остаётся доступен.

## V0.12.12 — 200 тыс. исходных элементов DWG
Предел native entities увеличен до 200 тыс., native objects остаётся 250 тыс. Остальные бюджеты и режим повторного использования блоков не изменены.

## V0.12.13 — вкладки модели и листов
Горизонтальный ряд под чертежом доступен на ПК, телефоне и в полноэкранном режиме. Вкладки «Модель» и найденные рамки/ручные области сохраняют прежнюю логику. Сохранённые в DWG листы упорядочены по tabOrder; для простых прямоугольных видовых экранов сверху отображается модель без повторного раскрытия блоков. Поддерживается геометрия бумаги в пределах общего бюджета; сложные, наклонные либо перспективные экраны явно помечаются как неполные. Не является точным предпросмотром печати. Ограничения модели неизменны.

## V0.12.14 — автофокус на плотной части модели
При сильном разбросе объектов первичный масштаб выбирается по доминирующей области (не менее 90% выборки видимых контуров, подписей и экземпляров; полный размах минимум в 10 раз больше). Вкладка модели сохраняет всю геометрию, а «Весь чертёж» переключает полный обзор и основной вид. Расширен диапазон приближения. Исходный DWG и сохранённые листы не изменяются.

## V0.13 — объединение файлов в PDF
Отдельная вкладка «Объединить» после конвертера. Выбирайте PDF, JPEG, PNG, обычный одно­страничный TIFF, HEIC, AVIF или BMP, меняйте порядок и удаляйте лишние файлы. PDF копируются страницами с исходными размерами, ориентацией и ресурсами без растеризации. Для изображений используется прежняя проверка ICC и DPI, сжатие PDF Flate без повторного JPEG-сжатия; при отсутствии плотности используется 96 DPI. Неподдерживаемые активные PDF, формы, подписи и разные документные OutputIntent отклоняются. Пользовательские файлы не отправляются на сервер, обработка в отдельном отменяемом Worker. До 20 файлов и 200 страниц; лимиты суммарного ввода 30/60 МиБ (телефон/ПК), результата 40/80 МиБ.

### V0.13.1 — миниатюры и открытие архивов
Локальные миниатюры фото до 128 пикселей по длинной стороне, последовательно в отдельном Worker; нативный декодер с резервным локальным WASM для HEIC/TIFF. Исходные байты, DPI и ICC при объединении не затрагиваются. Worker освобождается перед формированием PDF. Анимация ZIP начинается после появления иллюстрации; чтение каталога идёт параллельно, список показывается после завершения эффекта. Учитывается системная настройка уменьшенного движения.

### V0.14 — PDF-редактор
Добавление векторного текста с кириллицей и латиницей, цветом и размером, стирание прямоугольника выбранным цветом, перелистывание, масштаб, отмена/повтор. Только страницы со стиранием заменяются RGB-растром выбранного DPI; несовместимые обнаруженные цветовые профили блокируются. Другие страницы сохраняют исходные векторные ресурсы; добавленный текст остаётся текстом, если на странице не было стирания. Ограничения: 20 МиБ, 30 страниц, 200 действий, 60 МиБ результата, сложные интерактивные PDF отклоняются. Не средство полной очистки конфиденциальных данных.

### V0.14.1 — фото и скриншоты в редакторе
Выбор фото через медиатеку или файловый диалог. Единые инструменты текста, стирания, масштаба и отмены. PNG/JPEG/HEIC/AVIF/BMP/TIFF нормализуются локально в PNG; итоговое редактирование выполняется в исходном разрешении без растеризации PDF. Новый прозрачный слой цвета преобразуется в совместимый RGB-профиль исходника, исходные пиксели вне области правок не перекодируются с потерями. PNG сохраняет точный pHYs, ICC, размер; PDF сохраняет физический размер и профиль. Если DPI отсутствовал, PDF по умолчанию 96 DPI. Неподдерживаемые профили и чрезмерные размеры блокируются.

### V0.14.2 — 16-битные PNG и HDR
16-битные нечересстрочные RGB/RGBA PNG, также нетегированные серые PNG, редактируются без преобразования источника в Q8: целочисленные 16-битные отсчёты вне правок сохраняются точно, совместимые ICC/pHYs копируются. Глубокие цветовые пространства с неподдерживаемыми HDR-метаданными и HEIF/AVIF высокой разрядности требуют отдельного явного согласия на SDR-копию (нативное декодирование браузера и sRGB Canvas). Исходный файл не изменяется; HDR/10-битный HEIF на выходе не обещается. В 16-битном режиме PNG и PDF сохраняют 16-битные пиксели (специальный PDF Image XObject, без стандартного 8-битного embedPng). Если браузер не умеет декодировать исходный формат, редактор сообщает об этом.

### V0.14.3 — HEIF HDR codec
Отдельный локальный libheif-js 1.23.7 (HEVC) декодирует primary HEIF с высокой разрядностью в RGB16. Для PQ/HLG с поддерживаемыми primaries сохраняются cICP (с RGB matrix/full range) и исходная яркостная передаточная функция; текст и фон добавляются в линейном свете с эталонным белым BT.2408, без изменения исходных отсчётов вне правок. При наличии однозначного RGB ICC сохраняются его исходные байты. PNG 16-bit с поддерживаемым cICP можно редактировать напрямую; HDR-результат сохраняется как PNG, не как HEIF/PDF. Несовместимые профили, auxiliary gain-map и другие неподтверждённые варианты предлагают явную SDR-копию. AVIF остается на предыдущем пути (этот WASM не содержит AV1).

### V0.15 — перемещение фрагментов в редакторе
- В редакторе фото выберите «Выделить», обведите прямоугольник, нажмите «Копировать слой» или «Вырезать слой», переместите его касанием/перетаскиванием и нажмите «Применить». Для вырезания задайте цвет заполнения; прокрутка доступна без сброса выделения.
- Перенос заменяет целевой прямоугольник исходными пикселями в их текущем разрешении, включая альфа-канал. Операции выполняются в порядке добавления, отмена/повтор сохраняются. PNG 16 бит, ICC, cICP и известный DPI сохраняются; предпросмотр зависит от дисплея. Экспорт сводит правки в изображение.
- До восьми переносов за сеанс; предел фото 4 Мп на мобильных устройствах, 8 Мп на ПК, область 2/4 Мп соответственно. Инструмент предназначен для фото и скриншотов, а не для произвольных объектов в оригинальном PDF. Масштабирование, вращение и самостоятельные сохраняемые слои пока не входят в этот режим.

### V0.15.1 — Заплатка
На фото выберите «Заплатка», выделите область с небольшим запасом вокруг дефекта и перетащите рамку на похожий чистый фон. Нажмите «Применить». Настраиваются мягкость краёв (0–60 исходных пикселей) и подстройка оттенка по периметру. Заплатка использует реальные пиксели образца, не генеративное заполнение; на очень разных текстурах граница может оставаться заметной. Не изменяет донорскую область, HDR и ICC сохраняются, вне выделения исходные пиксели остаются неизменными.


### V0.15.2 — PNG 16 бит → PDF
Конвертер автоматически встраивает точные RGB16 (и при наличии alpha16) отсчёты и исходный совместимый ICC в PDF Image XObject, сохраняя физическую плотность. Для PNG с поддерживаемым cICP и исходным RGB ICC также прикладывается PNG с исходным цветовым кодированием, без EXIF/текстовых метаданных. PDF-страница использует ICC, отображение HDR зависит от программы просмотра; формат PDF не гарантирует универсальное HDR-отображение. Для HDR cICP без совместимого ICC конвертация блокируется, а для обычного PNG без DPI физический размер PDF рассчитывается при 96 DPI. Без ресайза; максимум 4 Мп на мобильных / 8 Мп на ПК для 16-битного PDF; до 60 МиБ результата на файл.

## V0.15.3 — редактируемые надписи
В инструменте «Текст» нажмите на добавленную надпись, перетащите её, измените размер, цвет или содержимое. Кнопка «+ Новый текст» создаёт следующую надпись. Изменения заменяют исходную операцию в том же порядке наложения и поддерживают отмену/повтор. Редактируется текст текущего сеанса, а не исходный текст PDF или изображения.

## V0.15.4 — единые основные кнопки
На пустом экране «Конвертировать», «Объединить» и «Редактировать» открывают выбор файлов; при выбранных файлах конвертация и объединение запускаются той же кнопкой. Анимации, перетаскивание и выбор фото остаются.

## V0.15.5 — единая анимация выбора
Все пять инструментов используют одну стеклянную площадку: до выбора виден плюс, после выбора появляются карточки форматов. ZIP, DWG и редактор показывают заполненную площадку перед автоматическим переходом к содержимому. При закрытии документа, очистке очереди или ошибке площадка возвращается в исходное состояние. Обработка начинается параллельно с короткой анимацией; режим уменьшенного движения пропускает её.

## V0.15.6 — управление текстом на компьютере
Выбранная надпись получает угловые маркеры. Перетаскивание маркера пропорционально меняет размер шрифта в пределах страницы, противоположный угол остаётся на месте. Размер также можно ввести вручную (6–512 пт для PDF, пикселей для фото). На маленьком экране доступен нижний правый маркер. Перетаскивание в режиме «Рука» прокручивает документ мышью, Ctrl/⌘+Z и Ctrl/⌘+Shift+Z отменяют и повторяют правки, Escape снимает выделение. Редактируется только добавленный текст текущего сеанса.

## V0.16 — видеоредактор
Отдельная вкладка «Видео»: локальный предпросмотр MP4/MOV/WebM, монтажная шкала, несколько исходников, выбор фрагмента, обрезка в секундах, разделение по указателю воспроизведения, перестановка, удаление, отключение звука, отмена/повтор. Экспорт локальным FFmpeg WASM в MP4 H.264/AAC, до 720p и 30 FPS, формат кадра первого оставшегося клипа (другие вписываются с полями). Перекодирование с потерями, не обработка HDR. До четырёх исходников суммарно 30 МиБ и 12 фрагментов, до 30 секунд монтажа на телефоне/60 на ПК, видео до 1080p и 60 FPS. Тяжёлый экспорт можно отменить; оригиналы не изменяются и не отправляются. Предпросмотр зависит от поддержки кодека браузером.

## V0.16.1 — Full HD в видеоредакторе
По умолчанию экспорт до 1920×1080 (или 1080×1920 вертикально), 30 FPS, без искусственного увеличения исходника. Доступно более лёгкое качество HD (до 1280×720 / 720×1280). Выбранные фактические размеры показываются до экспорта. Лимиты длительности, размеров файлов, SDR и источник цвета остаются; Full HD может быть медленнее на телефоне.

## V0.16.2 — просмотр полного кадра
Размер видео в предпросмотре рассчитывается по меньшему из доступных масштабирующих коэффициентов ширины и высоты; видео центрируется в фиксированной области с полями. Ориентация или изменение размеров окна больше не должны обрезать кадр из-за внутреннего размера элемента video. Экспорт и разрешение исходника не меняются.

## V0.16.3 — звуковая дорожка и большие видео
Громкость каждого видеофрагмента регулируется от 0 до 100%, отдельно можно отключать звук. Одна дополнительная локальная дорожка MP3/WAV/M4A/OGG до 180 с: границы исходного аудио, смещение на монтажной шкале и громкость. В MP4 звук смешивается с остальными клипами и ограничивается концом видео. Видеофайлы и дорожка суммарно до 60 МиБ; исходные файлы в рабочем потоке читаются последовательно. Продолжительность монтажа остаётся 30 с на телефоне/60 на ПК; Full HD и тяжёлые файлы требуют больше памяти. Предпросмотр звука зависит от браузера, громкость и смещение применяются при экспорте.

## V0.17 — большие файлы в конвертере
PNG/JPEG/TIFF/BMP/WebP/HEIC/AVIF и PDF допускают до 60 МиБ на телефоне и 100 МиБ на ПК; остальные форматы сохраняют прежние ограничения (SVG до 5 МиБ). Отдельно проверяются пиксели, оценка памяти, формат и выходной размер. Декодер получает исходный File и проверяет заголовок в отдельном потоке, не создавая полную копию на основной странице. ImageMagick освобождает исходный декодированный растр перед проверкой выходного ICC, DPI и размеров. PDF.js читает локальный PDF диапазонами, а анализ ICC выполняется отдельно, без полной копии PDF на основной странице. Лимиты страниц, пикселей и совокупных результатов сохраняются.

## V0.17.1 — понятная загрузка видео
После выбора файла редактор немедленно показывает имя, размер и этап проверки, а кнопки отображают индикатор ожидания. Ошибки формата, превышения лимита, недоступных локальных байтов, продолжительности, разрешения и декодирования имеют отдельные сообщения. При загрузке дополнительных клипов и аудио сообщения также видны рядом с соответствующими кнопками. Экспорт отображает статус и причину отказа отдельно. Проверка возможности предпросмотра не означает, что исходный цвет/кодек гарантированно поддерживается при экспорте.

### V0.17.2: Blood Lab
Standalone experimental tab, not used in conversion or file editing. Runs a real CRC32 module compiled in Blood 0.0.30 to import-free WebAssembly, comparing the median of five warm runs against indexed JavaScript and existing ZIP CRC32, including matched slicing-by-8 Blood and JS implementations. Select 1/4/16 MiB deterministic data or a local file up to 16 MiB. Runs in a disposable Worker with 30-second watchdog. Source and pinned build instructions: blood-lab/SOURCE.md.

### V0.17.3: JPEG Lab
Separate experimental JPEG benchmark using the pure Blood 0.0.30 image package,
the existing ImageMagick WASM codec, and browser RGBA decoding where comparable.
Reports warmed medians, input/output copy, cold initialization, and raw RGB
pixel differences. 8 MiB / 4 MP lab cap; no file upload, no changes to the converter.
The built-in test JPEG is synthetic and untagged. Metadata-bearing JPEGs are
compared as raw samples with ImageMagick only; this does not certify ICC or DPI
preservation. See `blood-lab/jpeg/SOURCE.md`.

### V0.17.4: 16-bit PNG to JPEG
The normal converter offers explicit consent only for the 16-bit PNG → JPEG
route. SDR RGB ICC and compatible physical DPI are retained, and input samples
are reduced to 8 bits. Supported cICP encodings take precedence over fallback
ICC; the actual pixel samples are transformed to sRGB, with a luminance shoulder
for PQ/HLG and clipping to the output gamut. HDR reproduction is not preserved.
The source stays unchanged, and the result discloses color and depth changes.
Bounded to 4 MP on mobile / 8 MP desktop (existing 16-bit source limits).

### V0.17.5: JPEG Lab batch
Select up to 8 actual JPEGs (32 MiB combined, still 8 MiB / 4 MP per image), or run five repetitions of the built-in JPEG. Each codec initializes once, decodes each image once, and reports summed decode/output time, initialization, and pixel-weighted comparison. File reads and comparison itself are excluded from codec timings; no metadata preservation claim. The worker keeps both modules for 60 seconds after completing a test, and is destroyed on reset, cancellation, error, timeout or page exit. Batch processing is sequential and does not retain previous RGBA buffers. The production converter is unchanged.

### V0.17.6: end-to-end JPEG to PNG lab
One JPEG (up to 8 MiB / 4 MP) is decoded by Blood and encoded into actual PNG with the existing JS fflate dependency. A separate path uses the unchanged production ImageMagick converter. Both independently verify metadata and the lab then compares decoded PNG pixels (and ICC bytes, DPI, dimensions). The Blood path parses ordered ICC segments, JFIF/EXIF density and all 8 EXIF orientations; rejects malformed or conflicting metadata, strips private EXIF and does not invent a missing ICC or DPI. Rotation swaps density axes when needed. Download both outputs only when checks agree. The measured candidate includes exact pixel roundtrip verification; module initialization, file reads and cross-codec comparison shown/excluded separately. This is not a production codec replacement.

### V0.17.7: staged Blood JPEG → PNG converter pilot
The ordinary converter automatically attempts the verified Blood 0.0.30 WebAssembly JPEG decoder plus the existing lossless JS fflate PNG encoder, only for JPEG → PNG, original dimensions and default quality. The strict input gate accepts single-image 8-bit RGB/gray Huffman baseline or progressive JFIF/EXIF JPEG, known component IDs/subsampling, no unknown APP segments/trailing multi-image data, complete EOI and compatible, structurally bounded ICC; EXIF without ICC falls back. Bounds: source ≤8 MiB / 4 MP, original memory policy plus conservative pilot preflight; output ≤32 MiB and the existing cumulative result budget. The separate disposable worker times out after 15 seconds; on unsupported input, integrity/error/trap, timeout or result budget mismatch it is terminated and the ordinary ImageMagick converter receives the still-intact File. Cancellation stops both paths. No new converter modes, no uploads, no changes to other formats or larger-file limits. The output shows which engine was used. Internal options.disableBlood can turn off only this pilot.

The pilot reopens its actual PNG, verifies CRC, every decoded sample, dimensions, all ICC bytes, physical DPI (within the format's existing tolerance), strips private EXIF and never assigns a new ICC. Orientation is applied without resampling and swaps DPI axes if relevant. Tests verify the candidate against the existing production path, not just against itself. Synthetic comparison corpus: 76 Pillow-generated JPEGs (RGB, gray, gradients, detailed patterns, pseudo-random noise, 4:4:4/4:2:2/4:2:0, baseline/progressive, 65/90 quality, odd dimensions and 3 phone-size 1284×2778 files). All 76 decoded PNG pixel arrays were exact (max Δ 0), DPI and ICC matched. In that single cloud-node run summed verified conversion timings (excluding module load/file reading and final cross-comparison) were 6.03 s Blood+fflate versus 28.80 s ImageMagick (4.77×); combined PNG outputs were 21.39 MB versus 20.04 MB (~6.8% larger). This is not a universal speed or portability guarantee. Six small reproducible fixtures remain in the repo with the regression tests. Physical iPhone performance still needs confirmation. Blood remains pre-release; the pilot is deliberately narrow, not an audit or a replacement for all codecs.


### V0.17.8: PNG 16-bit compatible exports

Explicit contextual consent enables JPEG, TIFF, WebP, AVIF and ICO compatibility copies of supported 16-bit PNG. The original, PDF loss-preserving path, ordinary 8-bit conversion and Blood JPEG-to-PNG path remain unchanged. The existing bounded PNG decoder interprets supported cICP color encodings before quantizing; HDR tone mapping converts actual samples to SDR sRGB. ICC bytes in the prepared compatible image are checked after encoding (except ICO, which may omit only the known standard sRGB profile). JPEG/TIFF preserve physical DPI where representable; JPEG rounds fractional density when necessary. In this implementation WebP/AVIF/ICO have no verified physical-DPI round trip, so explicit consent permits omission. Results report the original DPI, output DPI, changed color/bit depth and omitted metadata. No other input's strict metadata policy is relaxed. Unknown profiles, unsupported PNG structures and resource limits still reject. ICO changes dimensions and JPEG removes alpha.

### V0.17.9: Blood raster kernel

The ordinary JPEG → PNG pilot now uses a real Blood encoder as well as the Blood decoder, including exact EXIF orientation, original grayscale/RGB layout and zlib compression of the original ICC profile. The JS container layer verifies the decoded PNG independently, byte-for-byte DPI/ICC as applicable, and preserves metadata. The previous mixed Blood + fflate route remains for tighter budgets; unsupported inputs or runtime errors still fall back to the existing ImageMagick converter. Sequential conversion queues reuse the verified WASM worker rather than re-initialize it per file. See [migration roadmap](BLOOD_MIGRATION.md), [raster source/build instructions](blood-lab/raster/SOURCE.md).

Local Node/WASM regression benchmark (76 generated JPEGs, 8-bit RGB/gray, baseline/progressive, 4:4:4/4:2:2/4:2:0, including three 1284×2778 cases): all passed per-pixel comparisons with both the previous pipeline and ImageMagick, ICC/DPI verified. Aggregate measured conversion times excluding initialization and external comparison: new Blood 7.42 s, previous Blood + fflate 8.91 s, ImageMagick 44.04 s. Output aggregate: 21,509,198 / 21,394,999 / 20,039,269 bytes respectively. Peak resident WASM heap observed 61,014,016 bytes, not total browser RSS. 224 automated checks passed. These are local synthetic results, not a physical iPhone or universal performance guarantee.

### V0.18.0: Blood PNG → JPEG

Added the reverse conversion to the ordinary converter with the tested default quality (90%, 4:4:4), preserving exact compatible ICC and physical DPI where representable. Existing HDR/16-bit consent and SDR conversion remain, including explicit changed-color notes. The native JPEG codec then reads the prepared PNG; original bytes remain unchanged. Two generated high-noise inputs failed the runtime quality threshold and are deliberately routed back to ImageMagick. Separate WASM modules avoid increasing the existing JPEG→PNG module, and a route change releases the previous worker. Alternative quality settings and resizing remain supported through the existing code path.

Default-quality local Node/WASM benchmark: 13/15 generated files passed native conversion; 2/15 noise files triggered fallback. For 13 accepted files, DPI and ICC matched ImageMagick in every case; minimum comparative PSNR difference −0.14 dB (higher is better), mean PSNR 46.38 vs 45.83 dB. Aggregate measured time (excluding cold load and external comparison): Blood 3.79 s vs ImageMagick 3.44 s; aggregate output 7,561,873 vs 6,603,472 bytes. The 1284×2778 HDR sample had 46.25 vs 46.32 dB and 540,154 vs 524,342 bytes, preserved 96 DPI, actual sRGB after approved HDR→SDR conversion. Browser test: ordinary PNG, HDR PNG, fallback noise PNG and JPEG → PNG completed as one four-file queue with no errors. 231 automatic checks passed; no physical iPhone timing claim. This first step is not a universal speed gain; the smaller lazy WASM is a reason to continue testing on mobile. [Build/source details](blood-lab/pngjpeg/SOURCE.md).

### V0.18.1: download all converted results

When a conversion queue produces two or more successful results, ZeroTrace automatically prepares a single local ZIP and offers «Скачать всё · ZIP (N)» above the individual download links. Only completed output files are included, never the originals or error messages. ZIP uses store mode with incremental CRC32 over 1 MiB Blob slices, avoiding re-encoding or an all-files ArrayBuffer; filenames remain UTF-8, conflicts get numbered suffixes, and unsafe path components are removed. A new run or clear cancels/disposes the prior bundle; a single result is not wrapped. The original source-archive feature remains separate. Tested up to 100 MiB of ready results, and two browser-downloaded converted JPEGs were identical byte-for-byte to the files inside the downloaded ZIP. 237 automated checks passed. Physical iPhone download remains to be confirmed.

### V0.18.2: true 16-bit PNG → TIFF in Blood

Compatible SDR PNG16 is now converted losslessly using Blood PNG16 decoding and TIFF16 encoding, with exact sample verification, original compatible ICC and physical DPI. Unlike the prior 8-bit path, it does not need loss consent. The app first attempts this lossless route; the existing single checkbox authorizes an 8-bit compatible copy only if necessary. HDR/cICP cannot yet be represented faithfully in the tested TIFF path, so use the existing PDF/PNG-preserving route or explicitly authorize SDR conversion. Tested RGB, RGBA, gray and gray+alpha, asymmetric fractional DPI, explicit sRGB declarations and invalid inputs. A generated 1284×2778 source, 1.12 MiB, produced a 20.24 MiB TIFF with all 10,700,856 16-bit samples identical, original ICC 588 bytes, 300×200 DPI. Independent local libtiff verified all samples. Browser mobile-layout test: SDR file succeeded with checkbox unchecked; HDR request was refused until checked, then produced explicitly labelled 8-bit SDR TIFF, and combined ZIP was available. 246 automated tests passed. No physical iPhone performance or HDR TIFF guarantee.

### V0.18.3: true 16-bit TIFF → PNG in Blood

The ordinary converter now packs compatible unsigned single-page TIFF16 (up to 24 MiB / 4 MP, original dimensions, within the existing device/retained-result memory budget) into PNG16 via native Blood decode and encode. Supported baseline TIFF 6.0: little/big endian, contiguous gray/gray+straight alpha/RGB/RGBA, uncompressed or Deflate strips, horizontal predictor or none. DPI converted to PNG pixels/metre (maximum rounding 0.0127 DPI) and compatible RGB ICC retained byte-for-byte; absent metadata stays absent. An independent JS strip decoder verifies every 16-bit sample, ICC and DPI before accepting the result. Unsupported layouts, premultiplied alpha, color semantics, multiple pages, LZW, tiles, orientation changes and malformed/overlapping spans remain on the existing strict fallback path, never silently reduced to 8 bits.

Synthetic 1284×2778 RGB16 20.41 MiB TIFF → 944 KiB PNG: 10,700,856 samples exact, ICC 588 bytes, 300×200 DPI. Local Node WASM end-to-end including independent verification: 1.39s with 100,073,472-byte resident WASM heap (not total browser memory). Actual ordinary converter browser test succeeded on the large file and a second 127×93 RGBA16 file with little-endian Deflate predictor. Both results displayed exact metadata and one ZIP download. The large downloaded PNG matched the local validated result byte-for-byte. 259 automatic checks passed (38 + 14 + 207). No physical iPhone performance guarantee. [Build/source details](blood-lab/png16/SOURCE.md).

### V0.18.4: Blood HDR/cICP preprocessing

After explicit permission for an 8-bit compatibility copy, the ordinary converter now attempts native Blood PNG16 decoding and the existing tone-mapping algorithm (BT.709/sRGB/PQ/HLG transfer and sRGB/BT.2020/P3 primaries, float32 linearization lookup, float64 matrix and highlight shoulder, 8-bit quantization). A coarse 4096-cell sRGB lookup plus exact inverse half-code transitions avoids per-channel power calculations. Straight alpha is preserved; JS still validates PNG/color metadata, packs the SDR PNG and preserves or explicitly adapts DPI/ICC as appropriate for the final format. The existing Blood JPEG encoder or unchanged other target encoders then process that image. No new UI mode. No consent means no lossy conversion; tested unsupported inputs, larger files, incompatible layouts, missing modules, and insufficient device memory use the previous strict path. Original files and HDR-preserving PDF/PNG workflows are unchanged.

All 12 tested primaries/transfer combinations on randomized 16-bit RGBA and all 65,536 neutral PQ codes produced identical 8-bit values to the previous JS reference. Synthetic 1284×2778, 791 KiB P3 PQ screenshot-like image: 10,700,856 RGB output samples exactly matched, max difference 0, actual sRGB ICC. Three alternating local Node runs (complete preparation incl PNG packing, excluding module load and external comparison): optimized Blood median 589 ms, unoptimized Blood 798 ms, previous JS 1030 ms (1.75× for this corpus). Resident WASM heap 55,443,456 bytes (not total browser memory). Actual ordinary converter browser test: unchecked consent correctly rejected; after checking, 209 KiB JPEG and 10.21 MiB TIFF succeeded with Blood color processing, expected DPI and 588-byte sRGB ICC. Independently downloaded TIFF and verified pixel-for-pixel against the reference SDR image; JPEG independently reopened. 275 automated checks passed (38 + 14 + 223). No claim that HDR brightness/precision is preserved in SDR or of physical iPhone timing. [Build/source details](blood-lab/hdr/SOURCE.md).

### V0.18.5: native BMP and TIFF8 → PNG8

The ordinary converter automatically uses Blood for compatible Windows BITMAPINFOHEADER BMP (uncompressed BI_RGB 1/4/8-bit indexed or 24-bit RGB, top-down/bottom-up, normal row padding) and unsigned single-page TIFF8 (uncompressed/Deflate, both endian orders, horizontal predictor or none, chunky RGB, RGBA, gray and gray+straight alpha), with the established 24 MiB / 4 MP route limits plus device and retained-result memory checks. Blood decodes and encodes; independent JS source strip/palette decoding compares every output sample. TIFF compatible RGB ICC bytes retained exactly, BMP with no profile stays untagged; physical density is preserved to PNG pHYs precision. Explicit alpha channels preserve all samples even if opaque. Unverified BMP versions, masks/RLE, TIFF layouts/compression/metadata and multi-page files use the existing strict fallback path. TIFF16, HDR, ordinary JPEG and other features unchanged.

Two Pillow-generated 1284×2778 source files (BMP 10.21 MiB; TIFF 2.11 MiB with ICC588) converted into 29,304 / 29,692 byte PNGs respectively; both matched all 10,700,856 samples against the existing ImageMagick path and independent original. Actual browser converted both files and downloaded a single ZIP with collision-safe filenames; both extracted PNGs were independently opened and confirmed pixel-identical and correctly tagged at 300×200 DPI. Local Node run (excluding initialization): Blood BMP 532 ms vs ImageMagick 578 ms, Blood TIFF 656 ms vs ImageMagick 364 ms. The latter is slower with the full pixel verification; this migration is not a universal speed claim. Resident Blood WASM heap 55,246,848 bytes, not total browser memory. 296 automatic checks passed (38 + 14 + 244). No physical iPhone timing claim. [Build/source details](blood-lab/png8/SOURCE.md).

### V0.18.6: native still GIF and WebP lossless → PNG

Compatible single-frame full-canvas GIF (global/local palette, interlacing, transparent palette index) and static lossless VP8L WebP with optional compatible RGB ICC now decode and encode through Blood. Native WASM builds only the two relevant decoders plus PNG (386,847 bytes): an added narrow linkage shim invokes the unchanged upstream GIF/VP8L functions. The PNG container layer checks exact dimensions, channels, alpha and embedded ICC, and verifies all encoded PNG samples against the decoded raster. GIF additionally checks every source palette index with an independent JS LZW implementation (including interlace ordering). WebP decoder fidelity is independently tested against libwebp/Pillow reference pixels. Absent physical DPI and ICC remain absent. Input ≤8 MiB / 4 MP and existing device/retained-result memory budget. Animated GIF/WebP, lossy VP8, unsupported extensions or private metadata, and errors stay on the unchanged existing conversion routes. If an animated file is converted to the ordinary static PNG output, the result explicitly warns that only its first frame is included. Video/animated conversion routes are untouched.

Six synthetic regression inputs checked all RGBA channels against independent Pillow/libwebp references, including transparent pixels with nonzero hidden RGB. Two larger 1284×2778 synthetic alpha images (GIF and ICC-tagged lossless WebP) produced PNGs with all 28,535,616 RGBA samples exactly matching Pillow, ICC 588 bytes preserved for WebP. Actual browser converted both files and an animated GIF (existing first-frame route with visible warning), downloaded a single three-result ZIP, and external Pillow verified both static outputs including alpha. Local isolated Node run (excluding initialization): Blood GIF 1198 ms vs ImageMagick 1455 ms, Blood WebP 498 ms vs ImageMagick 786 ms; sizes 50,327 vs 18,818 bytes and 36,596 vs 83,771 bytes respectively. Resident Blood heap 68,485,120 bytes, not total browser memory. 306 automatic checks passed (38 + 14 + 254). These are synthetic desktop-cloud observations, not physical iPhone timing. [Build/source details](blood-lab/still/SOURCE.md).

### V0.18.7: native PNG8 → TIFF8

Compatible noninterlaced 8-bit RGB/RGBA/gray/gray+straight-alpha PNG now uses Blood PNG decoding and lossless TIFF8 Deflate strip encoding. The existing independent TIFF verifier checks every 8-bit sample, straight alpha, density and ICC using the same structure as the 16-bit verifier. Compatible RGB ICC preserved exactly, explicit RGB sRGB gets a standard ICC with disclosure, and absent ICC remains absent. Physical DPI retained as rationals, including fractional and asymmetric density; EXIF orientation other than 1, conflicting densities, unknown color encoding, palettes, tRNS and unsupported layouts stay on the existing strict fallback path. Input ≤8 MiB / 4 MP plus existing device and cumulative result budget. No resizing in this route.

Compatible SDR PNG16 continues to prefer native TIFF16 even if the user checks compatibility consent. For unsupported HDR/16-bit sources, explicit 8-bit-copy consent allows the existing HDR preprocessing followed by native TIFF8 encoding when compatible (otherwise existing fallbacks). Browser test of three 1284×2778 inputs: PNG8 → TIFF8 2.18 MiB, SDR PNG16 → TIFF16 20.46 MiB, P3 PQ HDR → actual SDR TIFF8 705 KiB only after permission. Exact ICC/DPI verified in all applicable cases, and all three downloaded ZIP entries independently reopened: Pillow verified both 8-bit outputs, libtiff independently verified all 10,700,856 samples in the 16-bit output. No HDR-preservation claim for the SDR file.

Local three-run Node benchmark, 1284×2778 RGB8 PNG with ICC588: native lossless Deflate result 2,283,082 bytes versus previous uncompressed ImageMagick 10,701,900 bytes (4.69× smaller), median complete conversion including native compression and independent verification 765 ms versus 146 ms. This route trades CPU time for smaller TIFF output; not a universal performance improvement. Resident WASM heap 30,736,384 bytes, not total browser memory. 316 automatic checks passed (38 + 14 + 264). No physical iPhone timing claim. [Build/source details](blood-lab/tiff8/SOURCE.md).
