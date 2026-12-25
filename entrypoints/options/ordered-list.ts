// A list whose entries can be added, removed and moved up.

interface Options {
  list: HTMLElement;
  select: HTMLSelectElement;
  add: HTMLElement;
  /** Changed in place. */
  values: string[];
  name: (value: string) => string;
  icon?: (value: string) => Node;
  /** The smallest number of entries, below which none can be removed. */
  keep?: number;
  onChange: () => void;
}

/** The button `add` adds what is chosen in `select`. */
export function orderedList({
  list,
  select,
  add,
  values,
  name,
  icon,
  keep = 0,
  onChange,
}: Options): { show: () => void } {
  const button = (className: string, text: string, label: string, act: () => void) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `plain ${className}`;
    element.textContent = text;
    element.setAttribute('aria-label', label);
    element.addEventListener('click', act);
    return element;
  };

  const changed = () => {
    show();
    onChange();
  };

  const move = (from: number) => {
    values.splice(from - 1, 0, ...values.splice(from, 1));
    changed();
    // The keyboard stays on the entry that moved.
    const row = list.children[from - 1];
    const same = row?.querySelector<HTMLButtonElement>('.up');
    (same ?? row?.querySelector<HTMLButtonElement>('button'))?.focus();
  };

  const remove = (at: number) => {
    values.splice(at, 1);
    changed();
    const next = list.children[Math.min(at, values.length - 1)];
    (next?.querySelector<HTMLButtonElement>('.remove') ?? select).focus();
  };

  function show() {
    list.replaceChildren(
      ...values.map((value, i) => {
        const label = name(value);
        const text = document.createElement('span');
        text.textContent = label;
        if (icon) text.prepend(icon(value));
        const row = document.createElement('li');
        row.append(text);
        if (i > 0) {
          row.append(button('up', 'Move up', `Move ${label} up`, () => move(i)));
        }
        if (values.length > keep) {
          row.append(button('remove', '×', `Remove ${label}`, () => remove(i)));
        }
        return row;
      }),
    );
  }

  // Not on "change": the arrow keys cause that for every entry they pass.
  add.addEventListener('click', () => {
    const { value } = select;
    select.value = '';
    if (!value || values.includes(value)) return;
    values.push(value);
    changed();
  });
  show();
  return { show };
}
