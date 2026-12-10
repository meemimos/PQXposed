// Types out the terminal-style "> label // detail" lines on each page load (about 1 second).
// The full text is in the HTML for search engines and no-JS visitors; reduced motion shows it at once.
const root = document.documentElement;
const lines = [...document.querySelectorAll('.prompt')];
if (matchMedia('(prefers-reduced-motion: reduce)').matches || !lines.length) root.classList.remove('typing');
else {
  for (const p of lines) {
    const nodes = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) nodes.push([w.currentNode, w.currentNode.data, w.currentNode.parentElement.closest('.prompt [id]')]);
    // Parts filled in by other scripts (like the Xposure date) are revealed whole when their turn comes.
    nodes.forEach(([n, , dyn]) => { if (dyn) dyn.style.visibility = 'hidden'; else n.data = ''; });
    const total = nodes.reduce((s, [, t]) => s + t.length, 0), step = Math.max(12, Math.min(45, 900 / total));
    let i = 0, k = 0;
    const tick = () => {
      while (i < nodes.length && k >= nodes[i][1].length) { i++; k = 0; }
      if (i >= nodes.length) return;
      const [n, t, dyn] = nodes[i];
      if (dyn) { dyn.style.visibility = ''; i++; k = 0; setTimeout(tick, step); return; }
      if (n.data === t.slice(0, k)) n.data = t.slice(0, ++k); else { i++; k = 0; } // text replaced by other scripts: leave it
      setTimeout(tick, t[k - 1] === ' ' ? step / 2 : step);
    };
    setTimeout(tick, 150);
  }
  root.classList.remove('typing');
}
