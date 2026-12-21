/* Manual mock — in-memory keystore for tests (auto-applied for node modules).
   `__store` is exposed so test helpers can seed + reset it. */

export const __store = new Map<string, string>();

export const setItemAsync = jest.fn(async (key: string, value: string): Promise<void> => {
  __store.set(key, value);
});

export const getItemAsync = jest.fn(async (key: string): Promise<string | null> =>
  __store.has(key) ? __store.get(key)! : null
);

export const deleteItemAsync = jest.fn(async (key: string): Promise<void> => {
  __store.delete(key);
});
