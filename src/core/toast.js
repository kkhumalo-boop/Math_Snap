/**
 * Ephemeral top-center precision toast notification helper.
 */

/**
 * Display a sharp-edged Bauhaus toast banner inside #toastContainer.
 * @param {string} msg
 * @param {'info' | 'success' | 'error'} [type='info']
 */
export function showToast(msg, type = 'info') {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('toastContainer');
  if (!box) return;

  const el = document.createElement('div');
  const dotColor =
    type === 'error' ? '#E05A4F' : type === 'success' ? '#22B592' : '#ECC04C';

  el.className =
    'flex items-center gap-2 bg-[#141817]/95 text-[#F4F0E6] border border-[#DFA72A]/45 font-mono text-[11px] font-bold tracking-wider px-4 py-1.5 transition-all duration-200 opacity-0 -translate-y-2 backdrop-blur-md';
  el.style.boxShadow = '0 10px 28px rgba(0, 0, 0, 0.28)';
  el.innerHTML = `<span style="color:${dotColor};font-size:9px;">◆</span><span>${msg}</span>`;
  box.appendChild(el);

  requestAnimationFrame(() => el.classList.remove('opacity-0', '-translate-y-2'));
  setTimeout(() => {
    el.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => el.remove(), 220);
  }, 2200);
}
