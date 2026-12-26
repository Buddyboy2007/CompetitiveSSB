import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from './fixture.tsx';

const rowsOf = (name: string | RegExp) => within(screen.getByRole('table', { name })).getAllByRole('row').slice(1);

describe('player page', () => {
  it('is reached from the rankings and shows standing, record, history and best wins', async () => {
    const { user, address } = openApp('/ultimate');
    await user.click(await screen.findByRole('link', { name: 'Ace' }));
    expect(address()).toBe('/ultimate/player/1');
    expect(screen.getByRole('heading', { level: 1, name: 'Ace' })).toBeInTheDocument();
    expect(screen.getByText('likely between 2600 and 2800')).toBeInTheDocument();
    expect(screen.getByText(/Washington, United States/)).toBeInTheDocument();
    for (const place of ['World', 'North America', 'United States', 'Washington', 'Fox mains']) expect(screen.getByText(place, { selector: 'dt' })).toBeInTheDocument();
    expect(await screen.findByRole('slider', { name: 'Rating history of Ace' })).toBeInTheDocument();
    expect(rowsOf('Best wins').map((r) => within(r).getAllByRole('cell')[1]!.textContent)).toEqual(['Brisa']);
    expect(rowsOf('Latest tournaments')[0]).toHaveTextContent('Weekly 60');
    expect(rowsOf('Latest tournaments')[0]).toHaveTextContent('1stof 64');
  });

  it('links a standing to the matching filtered rankings', async () => {
    const { user, address } = openApp('/ultimate/player/2');
    const chile = (await screen.findByText('Chile', { selector: 'dt' })).parentElement!;
    await user.click(within(chile).getByRole('link', { name: '#1' }));
    expect(address()).toBe('/ultimate?country=CL');
  });

  it('ranks a character among the players who main it', async () => {
    const { user, address } = openApp('/ultimate/player/2');
    const steve = (await screen.findByText('Steve mains', { selector: 'dt' })).parentElement!;
    await user.click(within(steve).getByRole('link', { name: '#1' })); // Ace is rated higher but only plays Steve second
    expect(address()).toBe('/ultimate?character=Steve&role=main');
  });

  it('shows the history given with an entry, without sets or a range', async () => {
    const { fetch } = openApp('/ultimate/player/lancero');
    expect(await screen.findByRole('heading', { level: 1, name: 'Lancero' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Characters' })).getAllByRole('listitem').map((i) => i.textContent)).toEqual(['MainGanondorf', 'SecondaryRoy', 'TertiaryKazuya']);
    expect(screen.getByText('518–28')).toBeInTheDocument();
    expect(screen.getByText('94.9%')).toBeInTheDocument();
    expect(screen.getByText('Started getting good after 2021.')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Rating history of Lancero' })).toBeInTheDocument();
    expect(rowsOf('Latest tournaments').map((r) => r.textContent)).toEqual(['Made-up Open 21 Jan 20263rdof 80––2500up 1600', 'Made-up Open 127 Nov 202449thof 72––900–']);
    expect(screen.queryByRole('heading', { name: 'Best wins' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Lancero sections' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Overview', 'Tournaments', 'Compare']);
    expect(screen.queryByText(/by hand/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/likely between/)).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => url.includes('/players/'))).toBe(false);
  });

  it('shows an upper limit and no record when that is all that is known', async () => {
    openApp('/ultimate/player/by-hand');
    expect(await screen.findByText('<1000')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
    expect(screen.getByText('Stopped playing in 2022.')).toBeInTheDocument();
    expect(screen.getByText('No tournament results for Low/Tier on this site yet.')).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByText('Win rate')).not.toBeInTheDocument();
  });

  it('gives an inactive player no current standing', async () => {
    openApp('/ultimate/player/4');
    expect(await screen.findByText('Inactive')).toBeInTheDocument();
    expect(screen.queryByText('World', { selector: 'dt' })).not.toBeInTheDocument();
    expect(await screen.findByText('No results on record.')).toBeInTheDocument();
  });

  it('says when nobody has that address', async () => {
    openApp('/ultimate/player/nobody');
    expect(await screen.findByRole('heading', { name: 'No such player' })).toBeInTheDocument();
  });

  it('reads the chart out with the arrow keys and on hover', async () => {
    const { user, container } = openApp('/ultimate/player/1');
    const chart = await screen.findByRole('slider');
    chart.focus();
    expect(chart).toHaveAttribute('aria-valuetext', '1 Mar 2026, Weekly 60: Main bracket: Ace 2690');
    await user.keyboard('{ArrowLeft}');
    expect(chart).toHaveAttribute('aria-valuetext', '28 Feb 2026, Weekly 59: Ace 2680');
    await user.keyboard('{Home}{ArrowLeft}');
    expect(chart).toHaveAttribute('aria-valuenow', '0');
    expect(chart).toHaveTextContent('2 Jan 2026'); // the first event came before the rating settled
    await user.keyboard('{End}{ArrowRight}');
    expect(chart).toHaveAttribute('aria-valuenow', '58');
    fireEvent.pointerMove(container.querySelector('.chart svg')!, { clientX: 0 });
    expect(chart).toHaveAttribute('aria-valuenow', '0');
    fireEvent.pointerLeave(container.querySelector('.chart svg')!);
    expect(container.querySelector('.tooltip')).toBeNull();
  });

  it('shows a dash for ratings that had not settled', async () => {
    const { user } = openApp('/ultimate/player/1?tab=sets');
    await user.type(await screen.findByRole('searchbox', { name: 'Opponent' }), 'stranger');
    expect(within(rowsOf('Sets Ace played')[0]!).getAllByRole('cell')[2]).toHaveTextContent(/^–$/);
  });

  it('pages through every tournament', async () => {
    const { user } = openApp('/ultimate/player/1');
    await user.click(await screen.findByRole('link', { name: 'All 60 tournaments' }));
    expect(rowsOf('Tournaments Ace played')).toHaveLength(50);
    await user.click(screen.getByRole('button', { name: 'Show 10 more' }));
    expect(rowsOf('Tournaments Ace played')).toHaveLength(60);
    expect(screen.getByRole('link', { name: 'Tournaments' })).toHaveAttribute('aria-current', 'page');
  });

  it('filters sets by opponent and result, and shows a loss from the player’s side', async () => {
    const { user } = openApp('/ultimate/player/1?tab=sets');
    expect(await screen.findByText('Showing 50 of 120')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Result' }), 'Losses');
    expect(rowsOf('Sets Ace played')).toHaveLength(20);
    expect(rowsOf('Sets Ace played')[0]).toHaveTextContent('Lost 1–3');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Result' }), 'Wins');
    await user.type(screen.getByRole('searchbox', { name: 'Opponent' }), 'STRANGER');
    expect(screen.getByText('Showing 50 of 60')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Opponent' }), 'x');
    expect(screen.getByText('No sets match.')).toBeInTheDocument();
  });

  it('compares two players', async () => {
    const { user, address } = openApp('/ultimate/player/1?tab=compare');
    const search = await screen.findByRole('searchbox', { name: 'Compare Ace with' });
    await user.type(search, 'zzz');
    expect(screen.getByText('No rated player has that tag.')).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'bri');
    await user.click(within(screen.getByRole('list', { name: 'Matching players' })).getByRole('link'));
    expect(address()).toBe('/ultimate/player/1?tab=compare&with=2');
    expect(screen.getByText(/^Ace/, { selector: '.versus' })).toHaveTextContent('Ace 40 – 20 Brisa');
    expect(await screen.findByRole('slider', { name: 'Rating history of Ace and Brisa' })).toBeInTheDocument();
    expect(rowsOf('Sets between them')).toHaveLength(60);
  });

  it('draws both histories when one was given with the entry', async () => {
    const { unmount } = openApp('/ultimate/player/1?tab=compare&with=lancero');
    expect(await screen.findByRole('slider', { name: 'Rating history of Ace and Lancero' })).toBeInTheDocument();
    unmount();
    openApp('/ultimate/player/lancero?tab=compare&with=1');
    expect(await screen.findByRole('slider', { name: 'Rating history of Lancero and Ace' })).toBeInTheDocument();
  });

  it('compares with a player without results here, without a chart', async () => {
    openApp('/ultimate/player/1?tab=compare&with=by-hand');
    expect(await screen.findByText(/has no tournament results here, so there is no history/)).toBeInTheDocument();
    expect(screen.getByText(/haven’t met/)).toBeInTheDocument();
  });

  it('lets you retry when results fail to load', async () => {
    const broken = new Set(['players/']);
    const { user } = openApp('/ultimate/player/1', broken);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load this player’s results');
    broken.clear();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('slider')).toBeInTheDocument();
  });
});

describe('method page', () => {
  it('explains set ratings, and opens at that part when linked from a player', async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function () { seen.push(this.id); };
    const { user, address } = openApp('/ultimate/player/lancero');
    await user.click(await screen.findByRole('link', { name: 'How this rating works' }));
    expect(address()).toBe('/method');
    expect(screen.getByRole('heading', { name: 'Ratings set by this site' })).toBeInTheDocument();
    expect(screen.getByText(/tournaments and rating histories are made up by this site/)).toBeInTheDocument();
    expect(seen).toEqual(['set-ratings']);
  });

  it('explains the ratings with the current figures', async () => {
    const { user } = openApp('/melee');
    await user.click(screen.getByRole('link', { name: 'How it works' }));
    expect(screen.getByRole('heading', { level: 1, name: 'How it works' })).toBeInTheDocument();
    expect(await screen.findByText(/79% of Ultimate sets/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Melee: newest results/ })).toHaveTextContent('22 Jun 2024');
  });
});
