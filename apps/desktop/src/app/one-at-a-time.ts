export function oneAtATime<Key>(
  action: (key: Key) => Promise<unknown>,
): (key: Key) => Promise<void> {
  const running = new Set<Key>();
  const askedAgain = new Set<Key>();
  return async (key) => {
    if (running.has(key)) {
      askedAgain.add(key);
      return;
    }
    running.add(key);
    try {
      do {
        askedAgain.delete(key);
        await action(key);
      } while (askedAgain.has(key));
    } finally {
      running.delete(key);
      askedAgain.delete(key);
    }
  };
}
