export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const formatDate = (date, long = false) => new Intl.DateTimeFormat('ru-RU', long
  ? { weekday: 'long', day: 'numeric', month: 'long' }
  : { day: '2-digit', month: '2-digit', year: 'numeric' }
).format(new Date(`${date}T12:00:00`));

export const round = (value) => Math.round(Number(value) || 0);
export const clamp = (value) => Math.min(100, Math.max(0, value));
export const mealLabels = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' };

export const currentMealType = () => {
  const hour = new Date().getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
};

export async function resizeImage(file) {
  if (!file) return null;
  let image;
  let objectUrl = null;
  if ('createImageBitmap' in window) image = await createImageBitmap(file);
  else {
    objectUrl = URL.createObjectURL(file);
    image = await new Promise((resolve, reject) => { const element = new Image(); element.onload = () => resolve(element); element.onerror = reject; element.src = objectUrl; });
  }
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
  const supportedOriginal = /^image\/(?:jpeg|png|webp)$/i.test(file.type);
  const cleanup = () => {
    if (typeof image.close === 'function') image.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
  if (scale === 1 && file.size <= 4 * 1024 * 1024 && supportedOriginal) {
    cleanup();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  cleanup();
  const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return outputType === 'image/png' ? canvas.toDataURL(outputType) : canvas.toDataURL(outputType, 0.9);
}
