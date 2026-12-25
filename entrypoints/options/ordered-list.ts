// A list whose entries can be added, removed and moved up and down.

interface Options {
  list: HTMLElement;
  select: HTMLSelectElement;
  add: HTMLElement;
  /** Changed in place. */
  values: string[];
  name: (value: string) => string;
  onChange: () => void;
}

/** Returns a function that adds what is chosen in `select`, if anything. */
export function orderedList({
  list,
  select,
  add,
  values,
  name,
  onChange,
}: Options): () => void {
  const button = (text: string, label: string, act: () => void) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.setAttribute('aria-label', label);
    element.addEventListener('click', act);
    return element;
  };

  const changed = () => {
    show();
    onChange();
  };

  const move = (from: number, to: number, which: 'up' | 'down') => {
    values.splice(to, 0, ...values.splice(from, 1));
    changed();
    // The keyboard stays on the entry that moved.
    const row = list.children[to];
    const same = row?.querySelector<HTMLButtonElement>(`.${which}:enabled`);
    (same ?? row?.querySelector<HTMLButtonElement>('button:enabled'))?.focus();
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
        const up = button('↑', `Move ${label} up`, () => move(i, i - 1, 'up'));
        up.className = 'up';
        up.disabled = i === 0;
        const down = button('↓', `Move ${label} down`, () => move(i, i + 1, 'down'));
        down.className = 'down';
        down.disabled = i === values.length - 1;
        const out = button('Remove', `Remove ${label}`, () => remove(i));
        out.className = 'remove';

        const text = document.createElement('span');
        text.textContent = label;
        const buttons = document.createElement('span');
        buttons.append(up, down, out);
        const row = document.createElement('li');
        row.append(text, buttons);
        return row;
      }),
    );
  }

  const addChosen = () => {
    const { value } = select;
    select.value = '';
    if (!value || values.includes(value)) return;
    values.push(value);
    changed();
  };
  add.addEventListener('click', addChosen);
  show();
  return addChosen;
}
