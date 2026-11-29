import assert from "node:assert/strict";
import { requestedEditorImageCount } from "../server/editor-image-plan";

const examples: ReadonlyArray<readonly [string, number | undefined]> = [
  ["Сделай картинку крупнее", undefined],
  ["Сделай фото темнее", undefined],
  ["Создай фото темнее", undefined],
  ["Create an image gallery section", undefined],
  ["Create an image placeholder", undefined],
  ["Create an image-gallery section", undefined],
  ["How do I create an image?", undefined],
  ["Read the docs about how to generate images", undefined],
  ["Show a button called create an image", undefined],
  ["Добавь текст «создай 2 изображения» в подпись", undefined],
  ["Объясни, как можно создать изображение", undefined],
  ["Создай изображение-заглушку для галереи", undefined],
  ["Напиши инструкцию, как создать изображение", undefined],
  ["Напиши текст для кнопки создать изображение", undefined],
  ["Покажи, как можно генерировать фотографии", undefined],
  ["How can you generate images?", undefined],
  ["Add a CTA and generate two images for it", 2],
  ["Please create an image of the shop", 1],
  ["Можешь создать две картинки для CTA?", 2],
  ["Добавь блок CTA и создай 2 изображения для него", 2],
  ["Сгенерируй, пожалуйста, 2 картинки", 2],
  ["Не генерируй фотографии для блока", undefined],
  ["придумай еще неколко блоков CTA можешь создать 2 изображения для этого", 2],
  ["Сгенерируй две картинки для CTA", 2],
  ["Сгенерируй ровно одно фотореалистичное фото 16:9 светлого скандинавского интерьера со светлым дубом, светлым льном и мягким естественным дневным светом. Сразу вставь его в index.html в раздел «Подход» как видимый img#approach-photo с alt «Светлый интерьер с дубом и льном». Элемент img должен стоять строго между существующими H2 «Подход» и P, сразу после H2 и перед P. Сделай скругление 8 px, адаптивную ширину 100% и высоту auto. Сохрани существующие тексты, CTA и обе фотографии «Избранных проектов» вместе с их оформлением. Выполни правку за один запрос.", 1],
  ["Сгенерируй ровно две новые фотореалистичные фотографии для галереи", 2],
  ["Generate exactly two photorealistic photos of the interior", 2],
  ["Сгенерируй фотореалистичное фото интерьера", 1],
  ["Create exactly one photorealistic image placeholder", undefined],
  ["Сделай выбранное фотореалистичное фото светлее", undefined],
  ["Не генерируй ровно одно фотореалистичное фото, используй текущее", undefined],
  ["Добавь подпись «Сгенерируй ровно одно фотореалистичное фото»", undefined],
  ["Сделай новую картинку для CTA", 1],
  ["Create an image of a calm interior", 1],
  ["Draw two photos for the CTA", 2],
];

for (const [prompt, expected] of examples) {
  assert.equal(requestedEditorImageCount(prompt), expected, prompt);
}
console.log("editor image intent: resize, gallery and explicit creation cases passed");
