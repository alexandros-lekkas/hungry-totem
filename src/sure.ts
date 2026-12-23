/** A button that asks once before it does what cannot be undone. The question is forgotten again by itself. */
const ASKS = 3500;
/** The second half of a double click is no answer. */
const HASTE = 350;

export function sure(button: HTMLButtonElement, act: () => void): { calm: () => void } {
  let words = '';
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const calm = () => {
    clearTimeout(timer);
    if (button.classList.contains('sure')) button.textContent = words;
    button.classList.remove('sure');
  };
  button.onclick = () => {
    if (!button.classList.contains('sure')) {
      words = button.textContent ?? '';
      button.classList.add('sure');
      button.textContent = 'Sure?';
      since = performance.now();
      timer = setTimeout(calm, ASKS);
    } else if (performance.now() - since > HASTE) {
      calm();
      act();
    }
  };
  button.onblur = calm;
  return { calm };
}
