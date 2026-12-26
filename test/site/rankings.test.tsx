import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from './fixture.tsx';

const table = () => screen.findByRole('table');
const tags = async () => within(await table()).getAllByRole('row').slice(1).map((row) => within(row).getByRole('link').textContent);
const row = async (tag: string) => (await screen.findByRole('link', { name: tag })).closest('tr')!;

describe('rankings', () => {
  it('shows active players by rating, with record, change and characters', async () => {
    openApp('/ultimate');
    expect(screen.getByText('Loading rankings…')).toBeInTheDocument();
    expect((await tags()).slice(0, 4)).toEqual(['Ace', 'Brisa', 'Lancero', 'Ácola']);
    const ace = await row('Ace');
    expect(ace).toHaveTextContent('90W 10L 90%');
    expect(ace).toHaveTextContent('2700±100');
    expect(ace).toHaveTextContent('up 25');
    expect(within(ace).getByText('Fox')).toBeInTheDocument();
    expect(within(ace).getByAltText('United States')).toBeInTheDocument();
    expect(await row('Brisa')).toHaveTextContent('down 12');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ultimate rankings');
    expect(screen.getByText('1 Jun 2026')).toBeInTheDocument();
  });

  it('shows a player with a set rating without a label or a range, with main, secondary and tertiary in order', async () => {
    openApp('/ultimate');
    const lancero = await row('Lancero');
    expect(lancero).toHaveTextContent('518W 28L 95%');
    expect(screen.queryByText(/by hand/i)).not.toBeInTheDocument();
    expect(lancero).not.toHaveTextContent('±');
    expect(within(lancero).getByText('Ganondorf')).toBeInTheDocument();
    expect(within(lancero).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['Chile', 'Roy', 'Kazuya']);
  });

  it('lists a player with only an upper limit below everyone at that rating', async () => {
    openApp('/ultimate?status=inactive');
    expect(await tags()).toEqual(['Dormant', 'Low/Tier']);
    const low = await row('Low/Tier');
    expect(low).toHaveTextContent('<1000');
    expect(within(low).getAllByRole('cell')[3]).toHaveTextContent(/^–$/);
  });

  it('switches game', async () => {
    const { user, address } = openApp('/ultimate?country=CL');
    await table();
    await user.click(screen.getByRole('link', { name: 'Melee' }));
    expect(address()).toBe('/melee');
    expect(await tags()).toEqual(['Meleer']);
    expect(screen.getByRole('link', { name: 'Melee' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(/archive stops in June 2024/)).toBeInTheDocument();
  });

  it('opens on Ultimate, and says when a page does not exist', async () => {
    const { address, unmount } = openApp('/');
    await table();
    expect(address()).toBe('/ultimate');
    unmount();
    openApp('/brawl');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('searches without minding case or accents, and keeps ranks', async () => {
    const { user, address } = openApp('/ultimate');
    await table();
    await user.type(screen.getByRole('searchbox', { name: 'Player' }), 'acola');
    expect(await tags()).toEqual(['Ácola']);
    expect(within(await row('Ácola')).getAllByRole('cell')[0]).toHaveTextContent('4');
    expect(address()).toBe('/ultimate?q=acola');
  });

  it('offers to look outside the filters when a search finds nobody', async () => {
    const { user } = openApp('/ultimate');
    await table();
    await user.type(screen.getByRole('searchbox', { name: 'Player' }), 'dormant');
    expect(screen.getByText(/1 player outside them matches “dormant”/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search everyone' }));
    expect(await tags()).toEqual(['Dormant']);
    expect(await row('Dormant')).toHaveTextContent('Inactive');
    await user.clear(screen.getByRole('searchbox', { name: 'Player' }));
    await user.type(screen.getByRole('searchbox', { name: 'Player' }), 'zzz');
    expect(screen.getByText('No players match these filters.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search everyone' })).not.toBeInTheDocument();
  });

  it('narrows a character to the players who main it', async () => {
    const { user, address } = openApp('/ultimate');
    await table();
    const box = (name: string) => screen.queryByRole('combobox', { name });
    expect(box('Played as')).not.toBeInTheDocument();
    await user.selectOptions(box('Character')!, 'Steve');
    expect(await tags()).toEqual(['Ace', 'Brisa']);
    await user.selectOptions(box('Played as')!, 'Main');
    expect(await tags()).toEqual(['Brisa']);
    await user.selectOptions(box('Character')!, 'All characters');
    expect(address()).toBe('/ultimate');
  });

  it('filters by region, country, state, character and status, ranking within the choice', async () => {
    const { user, address } = openApp('/ultimate');
    await table();
    const pick = (label: string, option: string) => user.selectOptions(screen.getByRole('combobox', { name: label }), option);
    await pick('Region', 'South America');
    expect(await tags()).toEqual(['Brisa', 'Lancero']);
    expect(within(screen.getByRole('combobox', { name: 'Country' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['All countries', 'Chile']);
    await pick('Character', 'Ganondorf');
    expect(await tags()).toEqual(['Lancero']);
    expect(within(await row('Lancero')).getAllByRole('cell')[0]).toHaveTextContent('1');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(address()).toBe('/ultimate');
    expect(screen.queryByRole('combobox', { name: 'State' })).not.toBeInTheDocument();
    await pick('Country', 'United States');
    await pick('Status', 'Everyone');
    expect(await tags()).toEqual(['Ace', 'Dormant']);
    await pick('State', 'Texas');
    expect(await tags()).toEqual(['Dormant']);
    await pick('Country', 'Japan');
    expect(address()).toBe('/ultimate?country=JP&status=all');
    await pick('Status', 'Inactive');
    expect(screen.getByText('No players match these filters.')).toBeInTheDocument();
  });

  it('finds a player by a secondary character too', async () => {
    openApp('/ultimate?character=Kazuya');
    expect(await tags()).toEqual(['Lancero']);
  });

  it('shows 100 at a time and starts over when the filters change', async () => {
    const { user } = openApp('/ultimate');
    expect(await tags()).toHaveLength(100);
    expect(screen.getByText('Showing 100 of 244')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show 100 more' }));
    expect(await tags()).toHaveLength(200);
    await user.click(screen.getByRole('button', { name: 'Show 44 more' }));
    expect(await tags()).toHaveLength(244);
    expect(screen.queryByRole('button', { name: /more$/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Country' }), 'Germany');
    expect(await tags()).toHaveLength(100);
  });

  it('shows a past half-year with the ratings and records of the time', async () => {
    const { user } = openApp('/ultimate');
    await table();
    await user.selectOptions(screen.getByRole('combobox', { name: 'When' }), '2025 Jul–Dec');
    await waitFor(async () => expect(await tags()).toEqual(['Brisa', 'Dormant']));
    expect(await row('Brisa')).toHaveTextContent('2555');
    expect(await row('Brisa')).toHaveTextContent('30W 4L 88%');
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeDisabled();
    expect(screen.queryByRole('columnheader', { name: '3 months' })).not.toBeInTheDocument();
  });

  it('keeps the menus disabled while loading, then says so and retries when loading fails', async () => {
    const broken = new Set(['rankings']);
    const { user } = openApp('/ultimate', broken);
    expect(screen.getByRole('combobox', { name: 'Region' })).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the rankings');
    broken.clear();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await tags())[0]).toBe('Ace');
    expect(screen.getByRole('combobox', { name: 'Region' })).toBeEnabled();
  });

  it('ignores filters in the address that make no sense', async () => {
    openApp('/ultimate?status=banana');
    expect((await tags())[0]).toBe('Ace');
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('active');
  });

  it('gives every control a name', async () => {
    openApp('/ultimate?country=US');
    await table();
    for (const control of [...screen.getAllByRole('combobox'), screen.getByRole('searchbox'), ...screen.getAllByRole('button')]) expect(control).toHaveAccessibleName();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['#', 'Player', 'Characters', 'Record', 'Rating', '3 months']);
  });
});
