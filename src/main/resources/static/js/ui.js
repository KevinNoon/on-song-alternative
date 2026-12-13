// Small DOM helpers shared by every screen.
import { ApiError } from './api.js';

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

export function toast(message, isError = false) {
  let stack = document.querySelector('.toasts');
  if (!stack) {
    stack = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.append(stack);
  }
  const t = h('div', { class: `toast${isError ? ' error' : ''}`, role: 'status' }, message);
  stack.append(t);
  setTimeout(() => t.remove(), 3500);
}

export function errorText(e) {
  return e instanceof ApiError ? e.message : 'Network problem. Check your connection.';
}

export const debounce = (fn, ms) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

export const formatDate = (iso) => (iso
  ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  : 'No date');
