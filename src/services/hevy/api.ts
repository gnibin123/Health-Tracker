import type { HevyBodyMeasurement, HevyEvent, HevyExerciseTemplate, HevyUserInfo } from './types';

export const HEVY_BASE = 'https://api.hevyapp.com';

export class HevyError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'HevyError';
  }
}

type Fetch = typeof fetch;

/** Minimal Hevy API client. Every request goes only to api.hevyapp.com with the user's own key. */
export class HevyClient {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: Fetch = (...a) => fetch(...a),
  ) {}

  private async get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(path, HEVY_BASE);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
    let res: Response;
    try {
      res = await this.fetchImpl(url.toString(), { headers: { 'api-key': this.apiKey, accept: 'application/json' } });
    } catch {
      throw new HevyError("Couldn't reach Hevy. Check your internet connection and try again.");
    }
    if (res.status === 401 || res.status === 403) throw new HevyError('Hevy rejected the API key. Copy a fresh key from Hevy (Settings → Developer) and reconnect.', res.status);
    if (res.status === 429) throw new HevyError('Hevy is limiting requests right now. Try again in a few minutes.', 429);
    if (res.status === 404) throw new HevyError('Not found on Hevy.', 404);
    if (!res.ok) throw new HevyError(`Hevy returned an error (${res.status}). Try again later.`, res.status);
    return (await res.json()) as T;
  }

  async userInfo(): Promise<HevyUserInfo> {
    const r = await this.get<{ data: HevyUserInfo }>('/v1/user/info');
    return r.data;
  }

  /** All workout events (updates and deletions) since `since`, newest first. */
  async workoutEvents(since: string, onPage?: (page: number, pages: number) => void): Promise<HevyEvent[]> {
    const out: HevyEvent[] = [];
    let page = 1;
    let pages = 1;
    do {
      const r = await this.get<{ page: number; page_count: number; events: HevyEvent[] }>('/v1/workouts/events', { page, pageSize: 10, since });
      out.push(...(r.events ?? []));
      pages = r.page_count ?? 1;
      onPage?.(page, pages);
      page++;
    } while (page <= pages);
    return out;
  }

  async exerciseTemplate(id: string): Promise<HevyExerciseTemplate | undefined> {
    try {
      return await this.get<HevyExerciseTemplate>(`/v1/exercise_templates/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof HevyError && e.status === 404) return undefined;
      throw e;
    }
  }

  /**
   * Body measurements. The API has no `since` filter, so when `stopBefore` is given we stop
   * paging once a whole page is older than it (only if pages come newest-first).
   */
  async bodyMeasurements(stopBefore?: string): Promise<HevyBodyMeasurement[]> {
    const out: HevyBodyMeasurement[] = [];
    let page = 1;
    let pages = 1;
    do {
      const r = await this.get<{ page: number; page_count: number; body_measurements: HevyBodyMeasurement[] }>('/v1/body_measurements', { page, pageSize: 10 });
      const items = r.body_measurements ?? [];
      out.push(...items);
      pages = r.page_count ?? 1;
      const dates = items.map((m) => m.date);
      const descending = dates.every((d, i) => i === 0 || d <= dates[i - 1]);
      if (stopBefore && descending && dates.length && dates[0] < stopBefore) break;
      page++;
    } while (page <= pages);
    return out;
  }
}
