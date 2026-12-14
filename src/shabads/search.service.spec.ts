import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import type { AppConfig } from '../config/config';
import type { DatabaseService } from '../database/database.service';
import { SearchService, SEARCH_TIME_LIMIT_MS } from './search.service';
import type { VersesService } from './verses.service';

const HINT = `/*+ MAX_EXECUTION_TIME(${SEARCH_TIME_LIMIT_MS}) */`;

function setup(answers: Array<unknown[] | Error>) {
  const query = jest.fn((): Promise<unknown[]> => {
    const next = answers.shift() ?? [];
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const db = { query } as unknown as DatabaseService;
  const service = new SearchService(
    db,
    {} as VersesService,
    { meili: null } as unknown as AppConfig,
  );
  const search = (text: string, params: Record<string, string> = {}) =>
    service.search({ query: params } as unknown as Request, text);
  return { query, search };
}

const failure = (status: number) => expect.objectContaining({ status }) as unknown as ApiError;

describe('SearchService', () => {
  it.each([' ', '  ', '\t', ' \n '])(
    'answers 400 for a search of only spaces (%j), without asking the database',
    async (text) => {
      for (const searchtype of ['0', '1', '2', '3', '4', '5', '6', '7', '8']) {
        const { query, search } = setup([]);
        await expect(search(text, { searchtype })).rejects.toEqual(failure(400));
        expect(query).not.toHaveBeenCalled();
      }
    },
  );

  it('caps both search queries with the time limit', async () => {
    const { query, search } = setup([[{ total: 1 }], []]);
    await search('jmTAq');
    expect(query).toHaveBeenCalledTimes(2);
    const [[count], [page]] = query.mock.calls as unknown as [[string], [string]];
    expect(count.startsWith(`SELECT ${HINT} COUNT(*)`)).toBe(true);
    expect(page.startsWith(`SELECT ${HINT} `)).toBe(true);
    // Only the outer statement carries it; MySQL ignores it anywhere else.
    expect(count.split(HINT)).toHaveLength(2);
  });

  it('answers 503 when the database stops a search for running too long', async () => {
    const timedOut = Object.assign(new Error('maximum statement execution time exceeded'), {
      errno: 3024,
    });
    const { search } = setup([timedOut]);
    await expect(search('a', { searchtype: '7' })).rejects.toEqual(failure(503));
  });

  it('still fails other database errors as server errors', async () => {
    const broken = Object.assign(new Error('gone'), { errno: 2013 });
    const { search } = setup([broken]);
    await expect(search('a', { searchtype: '7' })).rejects.toBe(broken);
  });
});
