// Carrying an app's icon between the bar, the desktop and the list.

let carrying = false;
export const isCarrying = () => carrying;

// hooks: ghost() gives what to carry, over(e) runs on every move, and
// drop(e) at the end, with null if the drag was called off. It starts once the
// pointer has gone slop pixels.
export function carry(handle, start, { ghost, over, drop, slop = 6 }) {
  let held = null;
  const move = (e) => {
    if (e.pointerId !== start.pointerId) return;
    if (!held) {
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < slop) return;
      held = document.createElement('div');
      held.className = 'carried';
      held.append(ghost());
      document.body.append(held);
      document.body.classList.add('moving'); // app windows would swallow the pointer
      handle.setPointerCapture(start.pointerId);
      carrying = true;
    }
    const half = held.offsetWidth / 2; // just above the pointer, or the finger
    held.style.transform = `translate(${e.clientX - half}px, ${e.clientY - half - 4}px)`;
    held.dataset.label = over(e) ?? '';
  };
  const end = (e) => {
    if (e.type === 'keydown' ? e.key !== 'Escape' : e.pointerId !== start.pointerId) return;
    for (const [type, hear] of hooks) removeEventListener(type, hear, true);
    if (!held) return;
    if (e.type === 'keydown') e.stopPropagation(); // only the drag, not the open panel
    held.remove();
    document.body.classList.remove('moving');
    carrying = false;
    // Letting go of the mouse would otherwise count as a click on the icon. After
    // Escape that is still to come.
    const swallow = (click) => click.stopPropagation();
    const done = () => setTimeout(() => removeEventListener('click', swallow, true));
    addEventListener('click', swallow, true);
    if (e.type === 'keydown') addEventListener('pointerup', done, { capture: true, once: true });
    else done();
    drop(e.type === 'pointerup' ? e : null);
  };
  const hooks = [['pointermove', move], ['pointerup', end], ['pointercancel', end], ['keydown', end]];
  for (const [type, hear] of hooks) addEventListener(type, hear, true);
}

// A row that scrolls sideways: a mouse wheel moves it, and faded edges show
// there is more. Returns a function to call when its contents change.
export function sideways(row) {
  const edges = () => {
    row.classList.toggle('more-before', row.scrollLeft > 2);
    row.classList.toggle('more-after', row.scrollLeft + row.clientWidth < row.scrollWidth - 2);
  };
  row.addEventListener('wheel', (e) => {
    if (row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    row.scrollLeft += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  }, { passive: false });
  row.addEventListener('scroll', edges, { passive: true });
  addEventListener('resize', edges);
  return edges;
}
