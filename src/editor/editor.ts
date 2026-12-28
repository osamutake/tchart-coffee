import TimingChart from '../tchart.ts';

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is not found`);
  return found;
}

const source = element('source', HTMLTextAreaElement);
const grid = element('grid', HTMLInputElement);
const background = element('background', HTMLInputElement);
const result = element('result', HTMLDivElement);
const message = element('message', HTMLParagraphElement);

let chart = new TimingChart();

function showMessage(text: string, state: 'info' | 'error' = 'info'): void {
  message.textContent = text;
  message.dataset.state = state;
}

function showError(error: unknown): void {
  console.error(error);
  showMessage(error instanceof Error ? error.message : String(error), 'error');
}

/** 入力の途中で文法エラーになったときは、直前の図を残してメッセージだけを出す */
function update(): void {
  const next = new TimingChart();
  try {
    next.parse(source.value.trimEnd() + (grid.checked ? '\n@grid on\n' : ''));
  } catch (error) {
    showError(error);
    return;
  }
  chart = next;
  result.innerHTML = chart.svg;
  showMessage('');
}

async function toPng(): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(chart.svg)}`;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = chart.width;
  canvas.height = chart.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.fillStyle = background.value;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate a PNG image'));
    }, 'image/png');
  });
}

function save(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function onClick(id: string, action: () => void | Promise<void>): void {
  element(id, HTMLButtonElement).addEventListener('click', async () => {
    try {
      await action();
    } catch (error) {
      showError(error);
    }
  });
}

source.addEventListener('input', update);
grid.addEventListener('change', update);

onClick('save-svg', () =>
  save(new Blob([chart.svg], { type: 'image/svg+xml' }), 'timing-chart.svg')
);
onClick('save-png', async () => save(await toPng(), 'timing-chart.png'));
onClick('copy-svg', async () => {
  await navigator.clipboard.writeText(chart.svg);
  showMessage('SVG source has been copied.');
});
onClick('copy-png', async () => {
  // Safari は、クリックの処理の中で直ちに write を呼ばないと拒否するので、Promise のまま渡す
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng() })]);
  showMessage('PNG image has been copied.');
});

update();
