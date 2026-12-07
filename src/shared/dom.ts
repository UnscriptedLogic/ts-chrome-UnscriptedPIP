export function getElement<T extends Element>(selector: string, elementType: { new (): T }): T {
  const element = document.querySelector(selector);
  if (!(element instanceof elementType)) throw new Error(`Missing or invalid element: ${selector}`);
  return element;
}
