/// A layer: a picture where it belongs, fading. Only what changed is written.
export function layer(node) {
  const last = {}
  return (styles) => { for (const key in styles) if (last[key] !== styles[key]) node.style[key] = last[key] = styles[key] }
}
export const fade = (x) => (x < 0.002 ? '0' : Math.min(1, x).toFixed(3))

export const el = (className, parent, tag = 'div') => { const node = document.createElement(tag); node.className = className; parent.append(node); return node }
