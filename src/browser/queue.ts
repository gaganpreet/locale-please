/** Runs tasks one after the other, also when they are asked for at the same time. */
export function queue() {
  let last: Promise<unknown> = Promise.resolve();
  return (task: () => Promise<unknown>) => {
    last = last.then(task).catch(console.error);
    return last;
  };
}
