# Задача imp-03: дорогой вид остальных экранов по готовому набору

Владелец: «Приложение должно быть супер современным, элитным, выглядеть дорого и богато… как
можно больше визуальных эффектов, местами текст очень плоский». Это главный приоритет.

Набор уже есть — `src/components/lux/` (`GoldText`, `NightSurface`, `LuxCard`, `Ornament`,
`TarotCard`, `DeckFan`, `LuxButton`, `Shimmer`, `LuxSkeleton`, `Reveal`, `LuxPage`, `GoldBurst`,
палитра `lux`). Образцы готовых экранов (смотри код и снимки):

- «Сегодня» — `src/app/(tabs)/index.tsx`, `src/components/MyDay.tsx`, снимок `out/mobile-redesign/imp-02/today.jpg`;
- глава и закрытая глава — `src/components/ChapterReader.tsx`, `imp-02/chapter.jpg`;
- покупка — `src/components/PurchaseOffer.tsx`, `PurchaseFeedback.tsx`, `imp-02/purchase.jpg`;
- «Знания», «Кабинет», ввод дат пары — `LibraryTopics.tsx`, `(tabs)/account.tsx`, `(tabs)/compatibility.tsx`.

Общие `Action`, `Card`, `Field`, `Segments`, фон `Page` в `src/components/ui.tsx` уже обновлены.

## Что сделать

Перенести тот же уровень на экраны, которые остались простыми. На каждом — заголовок и акценты
золотом, орнаментальный разделитель, карты со свечением, главный блок экрана богаче остального
(ночная поверхность или карточка с двойной рамкой), появление блоков через `Reveal` там, где
страница длинная:

1. **Тема дня** — `src/app/encyclopedia/today.tsx` (экран после «Прочитать тему»).
2. **Статья энциклопедии** — `src/components/Article.tsx`: шапка статьи аркана (карта крупно со
   свечением, номер и название золотом), списки ссылок, таблицы. Тексты статей не менять.
3. **Год** — `src/app/year.tsx`: форма и результат (карточки E/P1/P2/P3 и связи).
4. **Пример разбора** — `src/components/DemoReading.tsx` и `src/app/encyclopedia/demo.tsx`.
5. **Вход, регистрация, восстановление** — `src/components/AuthForm.tsx`.
6. **Настройки** — `src/app/settings.tsx`; **«Моя дата»** и **расчёт** — `my-date.tsx`,
   `calculate.tsx`, `MyDateForm.tsx`.
7. **Покупка, верх экрана** — `src/components/PurchaseContents.tsx` («Ваш полный разбор» и
   список закрытых глав).
8. **Разбор пары, результат** — `src/components/PairReading.tsx` (сами главы пары и их порядок
   не менять, только оформление).

## Не трогать

- `src/components/lux/GoldText.tsx` — он нарочно на SVG: `@react-native-masked-view` на Android
  перерисовывает экран каждый кадр (вызывает `setLayerType` в `dispatchDraw`). MaskedView не
  использовать нигде.
- Бесконечные анимации (`withRepeat(-1)`, `Animated.loop`) не добавлять: экран в покое не должен
  рисовать кадры. Проверка: `adb shell dumpsys gfxinfo com.arcanasense.app reset`, 5 секунд
  покоя, `Total frames rendered` — не больше ~80 (это периодический блик).
- Структуру навигации, состав экранов, тексты толкований, `ReadingNavigation.tsx`,
  `ChapterReader.tsx`, `MyDay.tsx`, `src/daily/`.
- Тексты, по которым ищут тесты и Maestro (`flows/`): меняй стиль, а не строки. Заглавные —
  через `textTransform`, а не `toUpperCase()` в строке.

## Сдача

1. `npm run typecheck`, `npm run lint`, `npm test` проходят.
2. Снимки «после» в `out/mobile-redesign/imp-03/after/` (RU, шрифт 100%) по каждому экрану из
   списка; для статьи — аркан (`/encyclopedia/arcanum/8`) и раздел-каталог.
3. Замер кадров в покое на теме дня, статье и годе — в последнем сообщении.
4. Последнее сообщение — коротко: что сделано по каждому пункту, что нет и почему.
