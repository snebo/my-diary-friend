import { mentions, PeopleService } from './people.service';

describe('mentions', () => {
  it('matches whole words only, ignoring case', () => {
    expect(mentions('I saw al today', 'Al')).toBe(true);
    expect(mentions('I also slept', 'Al')).toBe(false);
    expect(mentions("Zoë's birthday", 'Zoë')).toBe(true);
  });

  it('treats the name as plain text', () => {
    expect(mentions('anything at all', '.*')).toBe(false);
  });
});

describe('PeopleService.findMentionedPeople', () => {
  it('only looks at the current user and puts longer names first', async () => {
    const repo = {
      find: jest
        .fn()
        .mockResolvedValue([
          { name: 'Ann' },
          { name: 'Mary Ann' },
          { name: 'Bo' },
        ]),
    };
    const service = new PeopleService(repo as never);

    const found = await service.findMentionedPeople('user-1', 'Mary Ann rang');

    expect(repo.find).toHaveBeenCalledWith({ where: { user_id: 'user-1' } });
    expect(found.map((person) => person.name)).toEqual(['Mary Ann', 'Ann']);
  });
});
