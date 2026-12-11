/** Read an API response without throwing when a host or proxy answers with a plain error page instead of JSON. */
export async function readJson(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: `The server did not answer in time (HTTP ${res.status}). The chain can be slow. Wait a few seconds and try again.` };
  }
}
