export type ApiJsonOptions = {
  signal?: AbortSignal;
};

export async function fetchApiJson<T>(
  parse: (value: unknown) => T,
  url: string,
  options: ApiJsonOptions = {},
): Promise<T> {
  const response = await fetch(url, { signal: options.signal });
  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  return parse(await response.json());
}
