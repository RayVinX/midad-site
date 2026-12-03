// Feature cards: flip on tap / click. Hover and keyboard focus are handled in CSS.
export function initCards() {
  document.querySelectorAll('.card-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const flipped = button.getAttribute('aria-pressed') === 'true';
      button.setAttribute('aria-pressed', String(!flipped));
    });
  });
}
